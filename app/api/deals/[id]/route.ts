import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, parseId, str, requiredStr, optNumber, optDate } from '@/lib/api-handler'
import { HttpError, resolveOwnerId } from '@/lib/access'
import { assertEntityAccess, resolveLinks } from '@/lib/entities'
import { dealInclude, stageOutcome } from '@/lib/deals'
import { audit, notify } from '@/lib/audit'

const detailInclude = {
  ...dealInclude,
  sourceLead: { select: { id: true, name: true } },
  stageHistory: {
    include: { fromStage: true, toStage: true, changedBy: { select: { displayName: true, email: true } } },
    orderBy: { changedAt: 'desc' as const },
  },
}

export const GET = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'deal', id)
  return okJson(request, await prisma.deal.findUnique({ where: { id }, include: detailInclude }))
})

export const PATCH = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'deal', id)
  const body = await readBody(request)
  const existing = await prisma.deal.findUniqueOrThrow({ where: { id } })

  const data: Record<string, unknown> = {}
  if ('title' in body) data.title = requiredStr(body.title, 'Title')
  if ('value' in body) data.value = optNumber(body.value, 'Value') ?? 0
  if ('currency' in body) data.currency = str(body.currency)?.toUpperCase() ?? 'USD'
  if ('expectedCloseDate' in body) data.expectedCloseDate = optDate(body.expectedCloseDate, 'Expected close date')
  if ('ownerId' in body) data.ownerId = await resolveOwnerId(user, body.ownerId)
  if ('contactId' in body) data.contactId = (await resolveLinks(user, { contactId: body.contactId })).contactId ?? null

  let stageChange: { toStageId: number; name: string } | null = null
  if ('stageId' in body && Number(body.stageId) !== existing.stageId) {
    const stage = await prisma.pipelineStage.findUnique({ where: { id: Number(body.stageId) } })
    if (!stage) throw new HttpError(400, 'Pipeline stage not found', 'VALIDATION_ERROR')
    Object.assign(data, { stageId: stage.id }, stageOutcome(stage))
    stageChange = { toStageId: stage.id, name: stage.name }
  }
  if ('lostReason' in body && (data.status ?? existing.status) === 'LOST') data.lostReason = str(body.lostReason)

  const deal = await prisma.$transaction(async (tx) => {
    if (stageChange) {
      await tx.dealStageHistory.create({
        data: { dealId: id, fromStageId: existing.stageId, toStageId: stageChange.toStageId, changedById: user.id },
      })
    }
    return tx.deal.update({ where: { id }, data, include: detailInclude })
  })

  await audit(user, 'update', 'Deal', id, stageChange ? `Moved deal ${deal.title} to ${stageChange.name}` : `Updated deal ${deal.title}`)
  if (data.ownerId && data.ownerId !== existing.ownerId && data.ownerId !== user.id) {
    await notify(deal.ownerId, 'deal_assigned', `Deal assigned to you: ${deal.title}`, `/deals/${id}`)
  }
  return okJson(request, deal, { message: 'Deal updated' })
})

export const DELETE = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'deal', id)
  const deal = await prisma.deal.delete({ where: { id } })
  await audit(user, 'delete', 'Deal', id, `Deleted deal ${deal.title}`)
  return okJson(request, { id }, { message: 'Deal deleted' })
}, ['ADMIN', 'SALES_MANAGER'])
