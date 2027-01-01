/**
 * Zoom logins connected to the CRM. Zoom only sends a text with a token from
 * the login that owns the number, so each login approves the CRM's user-managed
 * Zoom app once and its tokens are kept here, encrypted.
 * App scopes: user:read:user, phone:write:sms_message.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { HttpError } from './access'
import { prisma } from './db'

const clientId = () => process.env.ZOOM_OAUTH_CLIENT_ID ?? ''
const clientSecret = () => process.env.ZOOM_OAUTH_CLIENT_SECRET ?? ''
export const isZoomOauthConfigured = () => Boolean(clientId() && clientSecret() && process.env.ZOOM_ACCOUNT_ID)

// Tokens are useless without the app's secret, so that secret also locks them
const key = () => createHash('sha256').update(`zoom-tokens:${clientSecret()}`).digest()
function lock(text: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
function unlock(value: string) {
  const b = Buffer.from(value, 'base64')
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}

type Tokens = { access_token: string; refresh_token: string; expires_in: number }

async function oauthPost(path: 'token' | 'revoke', form: Record<string, string>) {
  const res = await fetch(`https://zoom.us/oauth/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId()}:${clientSecret()}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(form).toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

const saved = (t: Tokens) => ({
  accessToken: lock(t.access_token),
  refreshToken: lock(t.refresh_token),
  expiresAt: new Date(Date.now() + Number(t.expires_in ?? 3600) * 1000),
  broken: false,
})

export function authorizeUrl(state: string, redirectUri: string) {
  const url = new URL('https://zoom.us/oauth/authorize')
  url.search = new URLSearchParams({ response_type: 'code', client_id: clientId(), redirect_uri: redirectUri, state }).toString()
  return url.toString()
}

/** Finishes a sign-in: swaps the code for tokens and saves the login they belong to. */
export async function connectLogin(code: string, redirectUri: string, connectedById: number) {
  const { status, body } = await oauthPost('token', { grant_type: 'authorization_code', code, redirect_uri: redirectUri })
  if (status !== 200 || !body.access_token || !body.refresh_token) {
    throw new HttpError(502, `Zoom sign-in failed: ${body.reason || body.error || status}`, 'ZOOM_AUTH_FAILED')
  }
  const res = await fetch('https://api.zoom.us/v2/users/me', { headers: { Authorization: `Bearer ${body.access_token}` }, cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  const me = await res.json().catch(() => ({}))
  if (!res.ok || !me.id) throw new HttpError(502, `Zoom did not say who signed in: ${me.message || res.status}`, 'ZOOM_AUTH_FAILED')
  if (me.account_id !== process.env.ZOOM_ACCOUNT_ID) {
    await oauthPost('revoke', { token: body.access_token }).catch(() => null)
    throw new HttpError(400, 'That login is not in your company Zoom account', 'ZOOM_OTHER_ACCOUNT')
  }
  const zoomUserId = String(me.id)
  const data = { ...saved(body), email: String(me.email ?? ''), connectedById }
  await prisma.zoomConnection.upsert({ where: { zoomUserId }, create: { zoomUserId, ...data }, update: data })
  return { zoomUserId, email: data.email }
}

export async function disconnectLogin(zoomUserId: string) {
  const row = await prisma.zoomConnection.findUnique({ where: { zoomUserId } })
  if (!row) return
  await prisma.zoomConnection.delete({ where: { zoomUserId } })
  try {
    await oauthPost('revoke', { token: unlock(row.accessToken) })
  } catch (err) {
    console.error('[zoom oauth] token not revoked', err)
  }
}

export const markBroken = (zoomUserId: string) => prisma.zoomConnection.updateMany({ where: { zoomUserId }, data: { broken: true } })

/** Zoom ids of the logins that can send right now. */
export async function connectedLogins() {
  if (!isZoomOauthConfigured()) return new Set<string>()
  const rows = await prisma.zoomConnection.findMany({ where: { broken: false }, select: { zoomUserId: true } })
  return new Set(rows.map((r) => r.zoomUserId))
}

const reconnect = () => new HttpError(400, 'This number has to be connected to Zoom again', 'ZOOM_RECONNECT')

/** A valid token for a connected login, renewed when it is about to run out (or `renew`). */
export async function loginToken(zoomUserId: string, { renew = false } = {}) {
  const token = await prisma.$transaction(
    async (tx) => {
      // Zoom replaces the refresh token on every use, so only one renewal at a time
      await tx.$queryRaw`SELECT 1 FROM "ZoomConnection" WHERE "zoomUserId" = ${zoomUserId} FOR UPDATE`
      const row = await tx.zoomConnection.findUnique({ where: { zoomUserId } })
      if (!row || row.broken) return null
      let refresh: string
      try {
        if (!renew && row.expiresAt.getTime() > Date.now() + 60_000) return unlock(row.accessToken)
        refresh = unlock(row.refreshToken)
      } catch {
        // Saved with an app secret that has since changed
        await tx.zoomConnection.update({ where: { zoomUserId }, data: { broken: true } })
        return null
      }
      const { status, body } = await oauthPost('token', { grant_type: 'refresh_token', refresh_token: refresh })
      if (status === 200 && body.access_token && body.refresh_token) {
        await tx.zoomConnection.update({ where: { zoomUserId }, data: saved(body) })
        return String(body.access_token)
      }
      // Access removed or too old; anything else may pass, so the connection is kept
      if (body.error !== 'invalid_grant' && !/invalid token/i.test(body.reason ?? '')) {
        throw new HttpError(502, `Zoom sign-in failed: ${body.reason || body.error || status}`, 'ZOOM_AUTH_FAILED')
      }
      await tx.zoomConnection.update({ where: { zoomUserId }, data: { broken: true } })
      return null
    },
    { timeout: 20_000, maxWait: 10_000 },
  )
  if (!token) throw reconnect()
  return token
}

/** Daily: Zoom forgets a login whose token is not renewed for 90 days. */
export async function keepLoginsAlive() {
  if (!isZoomOauthConfigured()) return
  const old = await prisma.zoomConnection.findMany({ where: { broken: false, updatedAt: { lt: new Date(Date.now() - 7 * 86_400_000) } }, select: { zoomUserId: true } })
  for (const { zoomUserId } of old) {
    await loginToken(zoomUserId, { renew: true }).catch((err) => console.error('[zoom oauth] not renewed', err instanceof Error ? err.message : err))
  }
}
