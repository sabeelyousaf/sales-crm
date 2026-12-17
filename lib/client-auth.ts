const AUTH_TOKEN_KEY = 'crm_auth_token'

export function setAuthToken(token: string) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token)
  } catch {
    // ignore
  }
}

export function clearAuthToken() {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY)
  } catch {
    // ignore
  }
}

function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null
  try {
    // Prefer dedicated key (set on login so it works even when redux-persist uses noop storage)
    const direct = localStorage.getItem(AUTH_TOKEN_KEY)
    if (direct) return direct
    // Fallback: read from redux-persist state
    const raw = localStorage.getItem('persist:root')
    if (!raw) return null
    const root = JSON.parse(raw) as { auth?: string }
    const authStr = root.auth
    if (!authStr || typeof authStr !== 'string') return null
    const auth = JSON.parse(authStr) as { token?: string | null }
    return auth.token ?? null
  } catch {
    return null
  }
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  if (typeof window === 'undefined') {
    return fetch(input, init)
  }
  const token = getStoredToken()
  const headers = new Headers(init.headers || {})
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  return fetch(input, { ...init, headers })
}

