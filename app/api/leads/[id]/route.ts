import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, parseId, str, requiredStr, oneOf, optNumber } from '@/lib/api-handler'
import { HttpError, resolveOwnerId } from '@/lib/access'
import { assertEntityAccess, ownerSelect } from '@/lib/entities'
import { LEAD_STATUSES } from '@/lib/crm'
import { audit, notify } from '@/lib/audit'

const include = {
  owner: ownerSelect,
  convertedContact: { select: { id: true, firstName: true, lastName: true } },
  convertedDeal: { select: { id: true, title: true } },
}

export const GET = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'lead', id)
  return okJson(request, await prisma.lead.findUnique({ where: { id }, include }))
})

export const PATCH = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  const existing = await assertEntityAccess(user, 'lead', id)
  const body = await readBody(request)
  const data: Record<string, unknown> = {}
  if ('name' in body) data.name = requiredStr(body.name, 'Name')
  for (const key of ['company', 'email', 'phone', 'source'] as const) if (key in body) data[key] = str(body[key])
  if ('estimatedValue' in body) data.estimatedValue = optNumber(body.estimatedValue, 'Estimated value')
  if ('status' in body) {
    const status = oneOf(body.status, LEAD_STATUSES, 'Status')
    if (status === 'Converted') throw new HttpError(400, 'Use the convert action to convert a lead', 'VALIDATION_ERROR')
    data.status = status
  }
  if ('ownerId' in body) data.ownerId = await resolveOwnerId(user, body.ownerId)

  const lead = await prisma.lead.update({ where: { id }, data, include })
  await audit(user, 'update', 'Lead', id, `Updated lead ${lead.name}`)
  if (data.ownerId && data.ownerId !== existing.ownerId && data.ownerId !== user.id) {
    await notify(lead.ownerId, 'lead_assigned', `Lead assigned to you: ${lead.name}`, `/leads/${id}`)
  }
  return okJson(request, lead, { message: 'Lead updated' })
})

export const DELETE = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'lead', id)
  const lead = await prisma.lead.delete({ where: { id } })
  await audit(user, 'delete', 'Lead', id, `Deleted lead ${lead.name}`)
  return okJson(request, { id }, { message: 'Lead deleted' })
}, ['ADMIN', 'SALES_MANAGER'])
