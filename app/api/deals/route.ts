import { prisma } from '@/lib/db'
import { okJson, okPaginated } from '@/lib/api-response'
import { route, readBody, pagination, str, requiredStr, optNumber, optDate } from '@/lib/api-handler'
import { HttpError, ownerScope, resolveOwnerId } from '@/lib/access'
import { resolveLinks } from '@/lib/entities'
import { dealInclude, stageOutcome } from '@/lib/deals'
import { audit, notify } from '@/lib/audit'

export const GET = route(async ({ request, user }) => {
  const { sp, page, limit, skip } = pagination(request)
  const where: Record<string, unknown> = await ownerScope(user)
  const search = sp.get('search')?.trim()
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { contact: { company: { contains: search, mode: 'insensitive' } } },
      { contact: { firstName: { contains: search, mode: 'insensitive' } } },
    ]
  }
  if (sp.get('status')) where.status = sp.get('status')
  if (sp.get('stageId')) where.stageId = Number(sp.get('stageId'))
  if (sp.get('contactId')) where.contactId = Number(sp.get('contactId'))
  if (sp.get('ownerId')) where.AND = [{ ownerId: Number(sp.get('ownerId')) }]

  const [items, total] = await Promise.all([
    prisma.deal.findMany({ where, include: dealInclude, orderBy: { updatedAt: 'desc' }, skip, take: limit }),
    prisma.deal.count({ where }),
  ])
  return okPaginated(request, items, { page, limit, total })
})

export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const ownerId = await resolveOwnerId(user, body.ownerId)
  const { contactId } = await resolveLinks(user, { contactId: body.contactId })

  const stage = body.stageId
    ? await prisma.pipelineStage.findUnique({ where: { id: Number(body.stageId) } })
    : await prisma.pipelineStage.findFirst({ orderBy: { position: 'asc' } })
  if (!stage) throw new HttpError(400, 'Pipeline stage not found', 'VALIDATION_ERROR')

  const deal = await prisma.deal.create({
    data: {
      title: requiredStr(body.title, 'Title'),
      value: optNumber(body.value, 'Value') ?? 0,
      currency: str(body.currency)?.toUpperCase() ?? 'USD',
      expectedCloseDate: optDate(body.expectedCloseDate, 'Expected close date'),
      stageId: stage.id,
      ownerId,
      contactId: contactId ?? null,
      ...stageOutcome(stage),
      stageHistory: { create: { toStageId: stage.id, changedById: user.id } },
    },
    include: dealInclude,
  })
  await audit(user, 'create', 'Deal', deal.id, `Created deal ${deal.title}`)
  if (ownerId !== user.id) await notify(ownerId, 'deal_assigned', `New deal assigned to you: ${deal.title}`, `/deals/${deal.id}`)
  return okJson(request, deal, { statusCode: 201, message: 'Deal created' })
})
