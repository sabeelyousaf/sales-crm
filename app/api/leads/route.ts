import { prisma } from '@/lib/db'
import { okJson, okPaginated } from '@/lib/api-response'
import { route, readBody, pagination, str, requiredStr, oneOf, optNumber } from '@/lib/api-handler'
import { ownerScope, resolveOwnerId } from '@/lib/access'
import { ownerSelect } from '@/lib/entities'
import { LEAD_STATUSES } from '@/lib/crm'
import { audit, notify } from '@/lib/audit'

export const GET = route(async ({ request, user }) => {
  const { sp, page, limit, skip } = pagination(request)
  const where: Record<string, unknown> = await ownerScope(user)
  const search = sp.get('search')?.trim()
  if (search) {
    where.OR = ['name', 'company', 'email', 'phone'].map((f) => ({ [f]: { contains: search, mode: 'insensitive' } }))
  }
  if (sp.get('status')) where.status = sp.get('status')
  if (sp.get('source')) where.source = sp.get('source')
  if (sp.get('number')) where.companyNumber = sp.get('number')
  // Instants sent by the browser, so a day means the viewer's own day; `to` is exclusive
  const [from, to] = ['from', 'to'].map((k) => new Date(sp.get(k) ?? ''))
  const range = { ...(isNaN(+from) ? {} : { gte: from }), ...(isNaN(+to) ? {} : { lt: to }) }
  if (Object.keys(range).length) where.createdAt = range
  // AND-ed with the scope so a rep cannot widen their view by passing another owner id
  if (sp.get('ownerId')) where.AND = [{ ownerId: Number(sp.get('ownerId')) }]

  const [items, total] = await Promise.all([
    prisma.lead.findMany({ where, include: { owner: ownerSelect }, orderBy: { createdAt: 'desc' }, skip, take: limit }),
    prisma.lead.count({ where }),
  ])
  return okPaginated(request, items, { page, limit, total })
})

export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const ownerId = await resolveOwnerId(user, body.ownerId)
  const status = body.status ? oneOf(body.status, LEAD_STATUSES.filter((s) => s !== 'Converted'), 'Status') : 'New'
  const lead = await prisma.lead.create({
    data: {
      name: requiredStr(body.name, 'Name'),
      company: str(body.company),
      email: str(body.email),
      phone: str(body.phone),
      source: str(body.source),
      status,
      estimatedValue: optNumber(body.estimatedValue, 'Estimated value'),
      ownerId,
    },
    include: { owner: ownerSelect },
  })
  await audit(user, 'create', 'Lead', lead.id, `Created lead ${lead.name}`)
  if (ownerId !== user.id) await notify(ownerId, 'lead_assigned', `New lead assigned to you: ${lead.name}`, `/leads/${lead.id}`)
  return okJson(request, lead, { statusCode: 201, message: 'Lead created' })
})
