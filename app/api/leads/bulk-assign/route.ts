import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { HttpError, ownerScope, resolveOwnerId } from '@/lib/access'
import { audit, notify } from '@/lib/audit'

/** Reassign several leads to one owner. Admins: any lead; managers: leads inside their team. */
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const ids: number[] = Array.isArray(body.ids) ? [...new Set(body.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))] as number[] : []
  if (ids.length === 0) throw new HttpError(400, 'Select at least one lead', 'VALIDATION_ERROR')
  if (ids.length > 500) throw new HttpError(400, 'You can reassign up to 500 leads at a time', 'VALIDATION_ERROR')
  if (!body.ownerId) throw new HttpError(400, 'Choose who to assign the leads to', 'VALIDATION_ERROR')

  const ownerId = await resolveOwnerId(user, body.ownerId)
  const scope = await ownerScope(user)
  const visible = await prisma.lead.findMany({ where: { id: { in: ids }, ...scope }, select: { id: true, ownerId: true } })
  if (visible.length !== ids.length) throw new HttpError(403, 'Some of the selected leads are outside your team', 'FORBIDDEN')

  const toMove = visible.filter((l) => l.ownerId !== ownerId).map((l) => l.id)
  if (toMove.length) {
    await prisma.lead.updateMany({ where: { id: { in: toMove } }, data: { ownerId } })
    const target = await prisma.user.findUnique({ where: { id: ownerId }, select: { email: true, displayName: true } })
    await audit(user, 'update', 'Lead', null, `Assigned ${toMove.length} lead(s) to ${target?.displayName || target?.email}`)
    if (ownerId !== user.id) {
      await notify(ownerId, 'lead_assigned', `${toMove.length} lead${toMove.length === 1 ? ' was' : 's were'} assigned to you`, '/leads')
    }
  }
  return okJson(request, { assigned: toMove.length, unchanged: ids.length - toMove.length }, { message: `${toMove.length} lead(s) reassigned` })
}, ['ADMIN', 'SALES_MANAGER'])
