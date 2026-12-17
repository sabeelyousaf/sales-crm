import { authFetch } from './client-auth'
import { readJsonEnvelope } from './api-envelope'

type Options = { method?: string; body?: unknown; query?: Record<string, unknown> }

function buildUrl(path: string, query?: Record<string, unknown>) {
  if (!query) return path
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '' && v !== 'all') sp.set(k, String(v))
  }
  const qs = sp.toString()
  return qs ? `${path}?${qs}` : path
}

/** JSON API call with the session token. Returns `{ data, meta }`; throws ApiClientError on failure. */
export async function apiCall<T = any>(path: string, { method = 'GET', body, query }: Options = {}) {
  const res = await authFetch(buildUrl(path, query), {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  return readJsonEnvelope<T>(res)
}

/** Same as apiCall but returns only `data`. */
export async function api<T = any>(path: string, options: Options = {}) {
  return (await apiCall<T>(path, options)).data
}
