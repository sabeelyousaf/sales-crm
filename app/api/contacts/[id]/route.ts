import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, parseId, str, requiredStr } from '@/lib/api-handler'
import { resolveOwnerId } from '@/lib/access'
import { assertEntityAccess, ownerSelect } from '@/lib/entities'
import { audit } from '@/lib/audit'

const include = {
  owner: ownerSelect,
  deals: { include: { stage: true }, orderBy: { createdAt: 'desc' as const } },
}

export const GET = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'contact', id)
  return okJson(request, await prisma.contact.findUnique({ where: { id }, include }))
})

export const PATCH = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'contact', id)
  const body = await readBody(request)
  const data: Record<string, unknown> = {}
  if ('firstName' in body) data.firstName = requiredStr(body.firstName, 'First name')
  for (const key of ['lastName', 'email', 'phone', 'company', 'jobTitle', 'address'] as const) {
    if (key in body) data[key] = str(body[key])
  }
  if ('ownerId' in body) data.ownerId = await resolveOwnerId(user, body.ownerId)
  const contact = await prisma.contact.update({ where: { id }, data, include })
  await audit(user, 'update', 'Contact', id, `Updated contact ${contact.firstName} ${contact.lastName ?? ''}`.trim())
  return okJson(request, contact, { message: 'Contact updated' })
})

export const DELETE = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'contact', id)
  const contact = await prisma.contact.delete({ where: { id } })
  await audit(user, 'delete', 'Contact', id, `Deleted contact ${contact.firstName} ${contact.lastName ?? ''}`.trim())
  return okJson(request, { id }, { message: 'Contact deleted' })
}, ['ADMIN', 'SALES_MANAGER'])
