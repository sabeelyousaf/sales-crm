import { requireUserFromRequest, type SessionUser } from './auth'
import { failJson } from './api-response'
import { HttpError } from './access'
import type { AppRole } from './crm'

type Ctx<P> = { params: Promise<P> }
type Handler<P> = (args: { request: Request; user: SessionUser; params: P }) => Promise<Response>

/**
 * Wraps a route handler with authentication, optional role check and uniform
 * error handling. Throw `HttpError` inside the handler for expected failures.
 */
export function route<P = Record<string, string>>(handler: Handler<P>, roles?: AppRole[]) {
  return async (request: Request, ctx: Ctx<P>) => {
    let user: SessionUser
    try {
      user = await requireUserFromRequest(request)
    } catch {
      return failJson(request, 401, 'Unauthorized', { code: 'UNAUTHENTICATED' })
    }
    if (roles && !roles.includes(user.role)) {
      return failJson(request, 403, 'You do not have permission to do this', { code: 'FORBIDDEN' })
    }
    try {
      const params = (ctx?.params ? await ctx.params : {}) as P
      return await handler({ request, user, params })
    } catch (err) {
      if (err instanceof HttpError) return failJson(request, err.status, err.message, { code: err.code })
      const code = (err as { code?: string })?.code
      if (code === 'P2002') return failJson(request, 409, 'A record with these details already exists', { code: 'DUPLICATE' })
      if (code === 'P2025') return failJson(request, 404, 'Record not found', { code: 'NOT_FOUND' })
      if (code === 'P2003') return failJson(request, 409, 'This record is still referenced by other records', { code: 'IN_USE' })
      console.error(`[api] ${request.method} ${new URL(request.url).pathname}`, err)
      return failJson(request, 500, 'Something went wrong', { code: 'INTERNAL_ERROR' })
    }
  }
}

export async function readBody(request: Request): Promise<Record<string, any>> {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid request body', 'VALIDATION_ERROR')
  return body
}

export function parseId(value: string): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid id', 'VALIDATION_ERROR')
  return id
}

export function pagination(request: Request) {
  const sp = new URL(request.url).searchParams
  const page = Math.max(1, Number(sp.get('page')) || 1)
  const limit = Math.min(200, Math.max(1, Number(sp.get('pageSize')) || 20))
  return { sp, page, limit, skip: (page - 1) * limit }
}

/** Trimmed string or null (for optional text columns). */
export function str(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t ? t : null
}

export function requiredStr(v: unknown, label: string): string {
  const t = str(v)
  if (!t) throw new HttpError(400, `${label} is required`, 'VALIDATION_ERROR')
  return t
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], label: string): T {
  if (typeof v !== 'string' || !allowed.includes(v as T)) {
    throw new HttpError(400, `${label} must be one of: ${allowed.join(', ')}`, 'VALIDATION_ERROR')
  }
  return v as T
}

export function optDate(v: unknown, label: string): Date | null {
  if (v === null || v === undefined || v === '') return null
  const d = new Date(String(v))
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} is not a valid date`, 'VALIDATION_ERROR')
  return d
}

export function optNumber(v: unknown, label: string): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, `${label} must be a positive number`, 'VALIDATION_ERROR')
  return n
}
