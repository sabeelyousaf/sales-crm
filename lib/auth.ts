import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { prisma } from './db'

/**
 * The key that signs logins. Production has no fallback: a value written in the
 * code would let anyone sign in as an admin. Read when used, so builds work without it.
 */
function jwtSecret() {
  const secret = process.env.JWT_SECRET
  if (secret) return secret
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET is not set')
  return 'dev-secret-change-me'
}

import type { AppRole } from './crm'

export type { AppRole }

export interface SessionUser {
  id: number
  email: string
  role: AppRole
}

interface JwtPayload {
  uid: number
  email: string
  role: AppRole
}

export async function hashPassword(plain: string) {
  const salt = await bcrypt.genSalt(10)
  return bcrypt.hash(plain, salt)
}

export async function verifyPassword(plain: string, hash: string) {
  return bcrypt.compare(plain, hash)
}

export function createSessionToken(user: SessionUser) {
  const payload: JwtPayload = {
    uid: user.id,
    email: user.email,
    role: user.role,
  }
  return jwt.sign(payload, jwtSecret(), { expiresIn: '7d' })
}

export function verifySessionToken(token: string): JwtPayload | null {
  try {
    const p = jwt.verify(token, jwtSecret()) as Record<string, unknown>
    if (p.typ != null) return null
    if (
      typeof p.uid !== 'number' ||
      typeof p.email !== 'string' ||
      typeof p.role !== 'string'
    ) {
      return null
    }
    return p as unknown as JwtPayload
  } catch {
    return null
  }
}

type ZoomState = { uid: number; number: string; nonce: string; page: string }

/** Carried through Zoom's sign-in, so the answer is known to belong to our own request. */
export function createZoomState(state: ZoomState) {
  return jwt.sign({ ...state, typ: 'zoom_oauth' }, jwtSecret(), { expiresIn: '10m' })
}

export function verifyZoomState(token: string): ZoomState | null {
  try {
    const p = jwt.verify(token, jwtSecret()) as ZoomState & { typ?: string }
    return p.typ === 'zoom_oauth' && typeof p.uid === 'number' ? p : null
  } catch {
    return null
  }
}

const TWO_FA_PENDING_TYP = '2fa_pending' as const
const TWO_FA_SETUP_TYP = '2fa_setup' as const

type TwoFaPendingJwt = { typ: typeof TWO_FA_PENDING_TYP; uid: number }
type TwoFaSetupJwt = { typ: typeof TWO_FA_SETUP_TYP; uid: number; secret: string }

export function create2faPendingToken(userId: number) {
  const payload: TwoFaPendingJwt = { typ: TWO_FA_PENDING_TYP, uid: userId }
  return jwt.sign(payload, jwtSecret(), { expiresIn: '5m' })
}

export function verify2faPendingToken(token: string): TwoFaPendingJwt | null {
  try {
    const p = jwt.verify(token, jwtSecret()) as TwoFaPendingJwt
    if (p.typ !== TWO_FA_PENDING_TYP || typeof p.uid !== 'number') return null
    return p
  } catch {
    return null
  }
}

export function create2faSetupToken(userId: number, secret: string) {
  const payload: TwoFaSetupJwt = { typ: TWO_FA_SETUP_TYP, uid: userId, secret }
  return jwt.sign(payload, jwtSecret(), { expiresIn: '15m' })
}

export function verify2faSetupToken(token: string): TwoFaSetupJwt | null {
  try {
    const p = jwt.verify(token, jwtSecret()) as TwoFaSetupJwt
    if (p.typ !== TWO_FA_SETUP_TYP || typeof p.uid !== 'number' || typeof p.secret !== 'string') return null
    return p
  } catch {
    return null
  }
}

export async function getCurrentUserFromToken(
  token: string | null,
): Promise<SessionUser | null> {
  if (!token) return null
  const payload = verifySessionToken(token)
  if (!payload) return null

  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
  })

  // Deactivated users lose access immediately, even with a valid token
  if (!user || !user.isActive) return null

  return {
    id: user.id,
    email: user.email,
    role: user.role as AppRole,
  }
}

export async function requireUserFromRequest(
  request: Request,
): Promise<SessionUser> {
  const auth = request.headers.get('authorization') || request.headers.get('Authorization')
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null
  const user = await getCurrentUserFromToken(token)
  if (!user) {
    throw new Error('UNAUTHENTICATED')
  }
  return user
}

export async function requireRole(
  request: Request,
  allowed: AppRole[],
): Promise<SessionUser> {
  const user = await requireUserFromRequest(request)
  if (!allowed.includes(user.role)) {
    throw new Error('FORBIDDEN')
  }
  return user
}

