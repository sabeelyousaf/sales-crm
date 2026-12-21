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
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}` }, cache: 'no-store' })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new HttpError(502, `Zoom ${path}: ${body.message || res.status}`, 'ZOOM_API_ERROR')
  return body as T
}

/** Follows next_page_token until done (or `max` items). */
export async function zoomList<T = any>(path: string, key: string, query: Record<string, string | number | undefined> = {}, max = 5000): Promise<T[]> {
  const out: T[] = []
  let next: string | undefined
  do {
    const page = await zoomGet<any>(path, { page_size: 300, ...query, next_page_token: next })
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
