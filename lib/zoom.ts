/**
 * Zoom Server-to-Server OAuth client (ZOOM_ACCOUNT_ID / ZOOM_CLIENT_ID /
 * ZOOM_CLIENT_SECRET). The access token is cached until shortly before expiry.
 */
import { HttpError } from './access'

const API = 'https://api.zoom.us/v2'
let cached: { token: string; expiresAt: number } | null = null

export function isZoomConfigured() {
  return Boolean(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET)
}

async function getToken(): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token
  if (!isZoomConfigured()) throw new HttpError(503, 'Zoom is not configured', 'ZOOM_NOT_CONFIGURED')
  const basic = Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString('base64')
  const res = await fetch(
    `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(process.env.ZOOM_ACCOUNT_ID!)}`,
    { method: 'POST', headers: { Authorization: `Basic ${basic}` }, cache: 'no-store' },
  )
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.access_token) throw new HttpError(502, `Zoom sign-in failed: ${body.reason || body.error || res.status}`, 'ZOOM_AUTH_FAILED')
  cached = { token: body.access_token, expiresAt: Date.now() + Number(body.expires_in ?? 3600) * 1000 }
  return cached.token
}

export async function zoomGet<T = any>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
  const url = new URL(API + path)
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
  let res = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}` }, cache: 'no-store' })
  // Rate limited: wait (Retry-After, else 1s, 2s, 4s) and try again
  for (let attempt = 0; res.status === 429 && attempt < 3; attempt++) {
    const wait = Number(res.headers.get('retry-after')) * 1000 || 1000 * 2 ** attempt
    await new Promise((r) => setTimeout(r, Math.min(wait, 8000)))
    res = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}` }, cache: 'no-store' })
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new HttpError(502, `Zoom ${path}: ${body.message || res.status}`, 'ZOOM_API_ERROR')
  return body as T
}

/** Follows next_page_token until done (or `max` items). */
export async function zoomList<T = any>(path: string, key: string, query: Record<string, string | number | undefined> = {}, max = 5000): Promise<T[]> {
  const out: T[] = []
  let next: string | undefined
  // Most lists allow 300 a page; SMS lists allow at most 100
  const pageSize = path.includes('/sms/') ? 100 : 300
  do {
    const page = await zoomGet<any>(path, { page_size: pageSize, ...query, next_page_token: next })
    out.push(...((page[key] as T[]) ?? []))
    next = page.next_page_token || undefined
  } while (next && out.length < max)
  return out
}

/** Downloads a Zoom file URL (recording) with the account token. */
export async function zoomDownload(url: string): Promise<Response> {
  if (!/^https:\/\/([a-z0-9-]+\.)*zoom\.us\//i.test(url)) throw new HttpError(400, 'Not a Zoom URL', 'VALIDATION_ERROR')
  return fetch(url, { headers: { Authorization: `Bearer ${await getToken()}` }, cache: 'no-store', redirect: 'follow' })
}

/** `token` acts as one connected login (lib/zoom-oauth.ts) instead of the account. */
export async function zoomPost<T = any>(path: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token ?? (await getToken())}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new HttpError(502, `Zoom: ${data.message || res.status}`, 'ZOOM_API_ERROR')
  return data as T
}

/** Runs async jobs with at most `limit` in flight (to stay under Zoom's per-second limits). */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  })
  await Promise.all(workers)
  return out
}
