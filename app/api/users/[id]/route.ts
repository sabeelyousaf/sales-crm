import { prisma } from '@/lib/db'
import { hashPassword } from '@/lib/auth'
import { okJson } from '@/lib/api-response'
import { route, readBody, parseId, str, oneOf } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { ROLES } from '@/lib/crm'
import { audit } from '@/lib/audit'
import { userSelect, assertValidManager } from '@/lib/users'
import { releaseNumbers } from '@/lib/numbers'

/** Admins edit anyone; managers only the reps who report to them, and never their role or manager. */
export const PATCH = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  const body = await readBody(request)
  const target = await prisma.user.findUnique({ where: { id } })
  if (!target) throw new HttpError(404, 'User not found', 'NOT_FOUND')

  if (user.role === 'SALES_MANAGER') {
    if (target.managerId !== user.id || target.role !== 'SALES_REP') {
      throw new HttpError(403, 'You can only edit your own team members', 'FORBIDDEN')
    }
    const moves = ('role' in body && body.role !== target.role) || ('managerId' in body && Number(body.managerId) !== user.id)
    if (moves) throw new HttpError(403, 'Only an admin can change a role or manager', 'FORBIDDEN')
  }

  const data: Record<string, unknown> = {}
  const changes: string[] = []

  if ('role' in body && body.role !== target.role) {
    const role = oneOf(body.role, ROLES, 'Role')
    if (id === user.id) throw new HttpError(400, 'You cannot change your own role', 'VALIDATION_ERROR')
    if (role === 'SALES_REP') {
      const reports = await prisma.user.count({ where: { managerId: id } })
      if (reports > 0) throw new HttpError(400, `Reassign this user's ${reports} team member(s) before making them a Sales Rep`, 'HAS_REPORTS')
    }
    data.role = role
    if (role === 'ADMIN') data.managerId = null
    changes.push(`role ${target.role} → ${role}`)
  }
  if ('isActive' in body && Boolean(body.isActive) !== target.isActive) {
    if (id === user.id) throw new HttpError(400, 'You cannot deactivate your own account', 'VALIDATION_ERROR')
    data.isActive = Boolean(body.isActive)
    changes.push(data.isActive ? 'reactivated' : 'deactivated')
  }
  if ('managerId' in body && (data.role ?? target.role) !== 'ADMIN') {
    const managerId = body.managerId ? Number(body.managerId) : null
    await assertValidManager(managerId, id)
    if (managerId !== target.managerId) {
      data.managerId = managerId
      changes.push('manager changed')
    }
  }
  for (const key of ['displayName', 'phone', 'jobTitle'] as const) {
    if (key in body) data[key] = str(body[key])
  }
  if (body.password) {
    if (String(body.password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters', 'VALIDATION_ERROR')
    data.passwordHash = await hashPassword(String(body.password))
    changes.push('password reset')
  }

  const updated = await prisma.user.update({ where: { id }, data, select: userSelect })
  // Company numbers (and their leads) don't stay with someone who moved, changed role or left
  if ('role' in data || 'managerId' in data || data.isActive === false) {
    await releaseNumbers(id, { keepAsManager: updated.isActive && updated.role === 'SALES_MANAGER' })
  }
  await audit(user, 'update', 'User', id, `Updated ${target.email}${changes.length ? `: ${changes.join(', ')}` : ''}`)
  return okJson(request, updated, { message: 'User updated' })
}, ['ADMIN', 'SALES_MANAGER'])
