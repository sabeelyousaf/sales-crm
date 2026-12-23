/**
 * Company phone numbers and who holds them.
 *
 * Admin gives a number to a sales manager; the manager may hand it to one of
 * their reps. The "holder" is the rep, else the manager, else the first admin,
 * and owns every unconverted lead whose conversation started on that number, so
 * the normal owner-based visibility (lib/access.ts) does the rest.
 */
import { prisma } from './db'
import type { SessionUser } from './auth'
import { HttpError } from './access'
import { zoomList } from './zoom'

export const digitsOf = (v: unknown) => String(v ?? '').replace(/\D/g, '')

/** Upserts the Zoom account's assigned numbers into PhoneNumber. */
export async function syncZoomNumbers() {
  const nums = await zoomList<any>('/phone/numbers', 'phone_numbers', { type: 'assigned' })
  const existing = new Map((await prisma.phoneNumber.findMany({ select: { number: true, label: true } })).map((n) => [n.number, n.label]))
  for (const n of nums) {
    const number = digitsOf(n.number)
    const label = n.assignee?.name || null
    if (!number) continue
    if (!existing.has(number)) await prisma.phoneNumber.create({ data: { number, label } })
    else if (existing.get(number) !== label) await prisma.phoneNumber.update({ where: { number }, data: { label } })
  }
  return nums.length
}

async function fallbackAdminId() {
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', isActive: true }, orderBy: { id: 'asc' }, select: { id: true } })
  if (!admin) throw new HttpError(500, 'No active admin found')
  return admin.id
}

/** number (digits) → user who currently holds it; unassigned numbers are absent. */
export async function numberHolders(): Promise<Map<string, number>> {
  const rows = await prisma.phoneNumber.findMany({
    select: { number: true, user: { select: { id: true, isActive: true } }, manager: { select: { id: true, isActive: true } } },
  })
  const map = new Map<string, number>()
  for (const r of rows) {
    const holder = r.user?.isActive ? r.user.id : r.manager?.isActive ? r.manager.id : null
    if (holder) map.set(r.number, holder)
  }
  return map
}

/** Moves a number's unconverted leads to its holder. Returns how many moved. */
export async function applyNumberOwnership(number: string) {
  const ownerId = (await numberHolders()).get(number) ?? (await fallbackAdminId())
  const { count } = await prisma.lead.updateMany({
    where: { companyNumber: number, status: { not: 'Converted' }, ownerId: { not: ownerId } },
    data: { ownerId },
  })
  return { ownerId, moved: count }
}

/** Assigns (or releases, targetId = null) a number on behalf of an admin or sales manager. */
export async function assignNumber(actor: SessionUser, id: number, targetId: number | null) {
  const row = await prisma.phoneNumber.findUnique({ where: { id } })
  if (!row) throw new HttpError(404, 'Number not found', 'NOT_FOUND')
  const target = targetId
    ? await prisma.user.findFirst({ where: { id: targetId, isActive: true }, select: { id: true, role: true, managerId: true } })
    : null
  if (targetId && !target) throw new HttpError(400, 'User not found or inactive', 'VALIDATION_ERROR')

  let data: { managerId: number | null; userId: number | null }
  if (actor.role === 'ADMIN') {
    if (!target || target.role === 'ADMIN') data = { managerId: null, userId: null }
    else if (target.role === 'SALES_MANAGER') data = { managerId: target.id, userId: null }
    else data = { managerId: target.managerId, userId: target.id }
  } else {
    if (row.managerId !== actor.id) throw new HttpError(403, 'This number is not assigned to you', 'FORBIDDEN')
    if (target && target.id !== actor.id && target.managerId !== actor.id) {
      throw new HttpError(403, 'You can only give numbers to your own team members', 'FORBIDDEN')
    }
    data = { managerId: actor.id, userId: target && target.id !== actor.id ? target.id : null }
  }

  await prisma.phoneNumber.update({ where: { id }, data })
  return { number: row.number, ...(await applyNumberOwnership(row.number)) }
}

/**
 * Takes numbers back from a user whose role, manager or active state changed:
 * a rep's numbers return to the manager who gave them, a manager's to the admin.
 */
export async function releaseNumbers(userId: number, { keepAsManager }: { keepAsManager: boolean }) {
  const rows = await prisma.phoneNumber.findMany({
    where: { OR: [{ userId }, ...(keepAsManager ? [] : [{ managerId: userId }])] },
    select: { id: true, number: true, userId: true, managerId: true },
  })
  for (const r of rows) {
    await prisma.phoneNumber.update({
      where: { id: r.id },
      data: !keepAsManager && r.managerId === userId ? { managerId: null, userId: null } : { userId: null },
    })
    await applyNumberOwnership(r.number)
  }
  return rows.length
}

/**
 * Records the company number on leads that don't have one yet, from the earliest
 * synced call with that person. Leads still held by the admin then move to the
 * number's holder.
 */
export async function tagLeadsFromCalls() {
  const tagged = await prisma.$executeRaw`
    UPDATE "Lead" AS l SET "companyNumber" = c.company
    FROM (
      SELECT DISTINCT ON (x.ext) x.ext, x.company FROM (
        SELECT "externalNumber" AS ext, "startedAt",
          regexp_replace(COALESCE(CASE WHEN direction = 'outbound' THEN "fromNumber" ELSE "toNumber" END, ''), '[^0-9]', '', 'g') AS company
        FROM "Call" WHERE "externalNumber" IS NOT NULL
      ) x
      JOIN "PhoneNumber" p ON p.number = x.company
      ORDER BY x.ext, x."startedAt" ASC
    ) c
    WHERE l."companyNumber" IS NULL AND l.phone IS NOT NULL
      AND right(regexp_replace(l.phone, '[^0-9]', '', 'g'), 10) = c.ext`
  await moveAdminLeadsToHolders()
  return tagged
}

/** Leads tagged after their number was assigned are still with the admin: hand them over. */
export async function moveAdminLeadsToHolders() {
  const adminId = await fallbackAdminId()
  for (const [number, holder] of await numberHolders()) {
    await prisma.lead.updateMany({ where: { companyNumber: number, ownerId: adminId, status: { not: 'Converted' } }, data: { ownerId: holder } })
  }
}
