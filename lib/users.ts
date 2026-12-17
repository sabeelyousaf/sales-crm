import { prisma } from './db'
import { HttpError } from './access'

export const userSelect = {
  id: true,
  email: true,
  role: true,
  isActive: true,
  displayName: true,
  phone: true,
  jobTitle: true,
  managerId: true,
  manager: { select: { id: true, displayName: true, email: true } },
  createdAt: true,
}

/** Managers a user may report to must be an active admin or sales manager. */
export async function assertValidManager(managerId: number | null, selfId?: number) {
  if (managerId === null) return
  if (managerId === selfId) throw new HttpError(400, 'A user cannot be their own manager', 'VALIDATION_ERROR')
  const m = await prisma.user.findUnique({ where: { id: managerId }, select: { role: true, isActive: true } })
  if (!m || !m.isActive || m.role === 'SALES_REP') {
    throw new HttpError(400, 'Manager must be an active Admin or Sales Manager', 'VALIDATION_ERROR')
  }
}
