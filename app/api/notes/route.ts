import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, requiredStr } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { resolveLinks, ownerSelect } from '@/lib/entities'

// Notes always belong to a lead, contact or deal; access follows that record.
export const GET = route(async ({ request, user }) => {
  const links = await resolveLinks(user, Object.fromEntries(new URL(request.url).searchParams))
  if (!Object.keys(links).length) throw new HttpError(400, 'leadId, contactId or dealId is required', 'VALIDATION_ERROR')
  const notes = await prisma.note.findMany({ where: links, include: { author: ownerSelect }, orderBy: { createdAt: 'desc' } })
  return okJson(request, notes)
})

export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const links = await resolveLinks(user, body)
  if (!Object.keys(links).length) throw new HttpError(400, 'leadId, contactId or dealId is required', 'VALIDATION_ERROR')
  const note = await prisma.note.create({
    data: { content: requiredStr(body.content, 'Note'), authorId: user.id, ...links },
    include: { author: ownerSelect },
  })
  return okJson(request, note, { statusCode: 201, message: 'Note added' })
})
