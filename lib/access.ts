import { prisma } from './db'
import type { SessionUser } from './auth'

/**
 * Ids of the users whose records `user` may see.
 *  - ADMIN: null (no restriction)
 *  - SALES_MANAGER: themselves + their direct reports
 *  - SALES_REP: only themselves
 */
export async function visibleUserIds(user: SessionUser): Promise<number[] | null> {
  if (user.role === 'ADMIN') return null
  if (user.role === 'SALES_MANAGER') {
    const reports = await prisma.user.findMany({ where: { managerId: user.id }, select: { id: true } })
    return [user.id, ...reports.map((r) => r.id)]
  }
  return [user.id]
}

/** Prisma `where` fragment restricting a model by an owner-style column. */
export async function ownerScope(user: SessionUser, field = 'ownerId'): Promise<Record<string, unknown>> {
  const ids = await visibleUserIds(user)
  return ids ? { [field]: { in: ids } } : {}
}

/** True when `user` may read/write a record owned by `ownerId`. */
export async function canAccessOwner(user: SessionUser, ownerId: number): Promise<boolean> {
  const ids = await visibleUserIds(user)
  return ids === null || ids.includes(ownerId)
}

/**
 * Resolve which owner a new/updated record should get. Reps can only own their
 * own records; managers can assign inside their team; admins to anyone active.
 */
export async function resolveOwnerId(user: SessionUser, requested: unknown): Promise<number> {
  const id = Number(requested)
  if (!requested || !Number.isInteger(id) || id === user.id) return user.id
  if (!(await canAccessOwner(user, id))) throw new HttpError(403, 'You cannot assign records to this user', 'FORBIDDEN')
  const target = await prisma.user.findFirst({ where: { id, isActive: true }, select: { id: true } })
  if (!target) throw new HttpError(400, 'Assigned user not found or inactive', 'VALIDATION_ERROR')
  return id
}

export class HttpError extends Error {
  status: number
  code: string
  constructor(status: number, message: string, code = 'ERROR') {
    super(message)
    this.status = status
    this.code = code
  }
}
