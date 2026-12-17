import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, parseId, str, optNumber, optDate } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { assertEntityAccess } from '@/lib/entities'
import { audit } from '@/lib/audit'

/**
 * Converts a lead into a contact and (optionally) an open deal in the first
 * pipeline stage. Notes and tasks on the lead are copied onto the new records' timeline.
 */
export const POST = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertEntityAccess(user, 'lead', id)
  const body = await readBody(request)
  const createDeal = body.createDeal !== false

  const result = await prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findUnique({ where: { id } })
    if (!lead) throw new HttpError(404, 'Lead not found', 'NOT_FOUND')
    if (lead.status === 'Converted') throw new HttpError(400, 'This lead has already been converted', 'ALREADY_CONVERTED')

    const [firstName, ...rest] = lead.name.trim().split(/\s+/)
    const contact = await tx.contact.create({
      data: {
        firstName,
        lastName: rest.join(' ') || null,
        email: lead.email,
        phone: lead.phone,
        company: lead.company,
        ownerId: lead.ownerId,
      },
    })

    let deal = null
    if (createDeal) {
      const firstStage = await tx.pipelineStage.findFirst({ where: { isWon: false, isLost: false }, orderBy: { position: 'asc' } })
      if (!firstStage) throw new HttpError(400, 'No pipeline stages are configured', 'NO_STAGES')
      deal = await tx.deal.create({
        data: {
          title: str(body.dealTitle) ?? `${lead.company ?? lead.name} deal`,
          value: optNumber(body.dealValue, 'Deal value') ?? lead.estimatedValue ?? 0,
          expectedCloseDate: optDate(body.expectedCloseDate, 'Expected close date'),
          stageId: firstStage.id,
          ownerId: lead.ownerId,
          contactId: contact.id,
          stageHistory: { create: { toStageId: firstStage.id, changedById: user.id } },
        },
      })
    }

    // Carry the lead's history over so nothing is lost after conversion
    const target = deal ? { dealId: deal.id } : { contactId: contact.id }
    await tx.note.updateMany({ where: { leadId: id }, data: { contactId: contact.id, ...target } })
    await tx.task.updateMany({ where: { leadId: id, status: 'OPEN' }, data: { contactId: contact.id, ...target } })

    const updated = await tx.lead.update({
      where: { id },
      data: { status: 'Converted', convertedAt: new Date(), convertedContactId: contact.id, convertedDealId: deal?.id ?? null },
    })
    return { lead: updated, contact, deal }
  })

  await audit(user, 'convert', 'Lead', id, `Converted lead ${result.lead.name}`)
  return okJson(request, result, { message: 'Lead converted' })
})
