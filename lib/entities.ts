import { prisma } from './db'
import type { SessionUser } from './auth'
import { canAccessOwner, HttpError } from './access'

export const ownerSelect = { select: { id: true, displayName: true, email: true } }

export type EntityKind = 'lead' | 'contact' | 'deal'

/** Throws 404 / 403 unless the record exists and is inside the user's scope. */
export async function assertEntityAccess(user: SessionUser, kind: EntityKind, id: number) {
  const record =
    kind === 'lead'
      ? await prisma.lead.findUnique({ where: { id }, select: { id: true, ownerId: true } })
      : kind === 'contact'
        ? await prisma.contact.findUnique({ where: { id }, select: { id: true, ownerId: true } })
        : await prisma.deal.findUnique({ where: { id }, select: { id: true, ownerId: true } })
  if (!record) throw new HttpError(404, `${kind[0].toUpperCase()}${kind.slice(1)} not found`, 'NOT_FOUND')
  if (!(await canAccessOwner(user, record.ownerId))) {
    throw new HttpError(403, 'You do not have access to this record', 'FORBIDDEN')
  }
  return record
}

/**
 * Reads optional leadId / contactId / dealId links from a body or query and
 * verifies access to each one. Returns only the keys that were supplied.
 */
export async function resolveLinks(user: SessionUser, src: Record<string, unknown>) {
  const links: { leadId?: number; contactId?: number; dealId?: number } = {}
  for (const kind of ['lead', 'contact', 'deal'] as const) {
    const raw = src[`${kind}Id`]
    if (raw === undefined || raw === null || raw === '') continue
    const id = Number(raw)
    if (!Number.isInteger(id)) throw new HttpError(400, `Invalid ${kind}Id`, 'VALIDATION_ERROR')
    await assertEntityAccess(user, kind, id)
    links[`${kind}Id`] = id
  }
  return links
}
