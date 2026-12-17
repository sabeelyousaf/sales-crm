import { prisma } from '@/lib/db'
import { okJson, okPaginated } from '@/lib/api-response'
import { route, readBody, pagination, str, requiredStr } from '@/lib/api-handler'
import { ownerScope, resolveOwnerId } from '@/lib/access'
import { ownerSelect } from '@/lib/entities'
import { audit } from '@/lib/audit'

export const GET = route(async ({ request, user }) => {
  const { sp, page, limit, skip } = pagination(request)
  const where: Record<string, unknown> = await ownerScope(user)
  const search = sp.get('search')?.trim()
  if (search) {
    where.OR = ['firstName', 'lastName', 'company', 'email', 'phone'].map((f) => ({ [f]: { contains: search, mode: 'insensitive' } }))
  }
  if (sp.get('ownerId')) where.AND = [{ ownerId: Number(sp.get('ownerId')) }]

  const [items, total] = await Promise.all([
    prisma.contact.findMany({
      where,
      include: { owner: ownerSelect, _count: { select: { deals: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.contact.count({ where }),
  ])
  return okPaginated(request, items, { page, limit, total })
})

export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const contact = await prisma.contact.create({
    data: {
      firstName: requiredStr(body.firstName, 'First name'),
      lastName: str(body.lastName),
      email: str(body.email),
      phone: str(body.phone),
      company: str(body.company),
      jobTitle: str(body.jobTitle),
      address: str(body.address),
      ownerId: await resolveOwnerId(user, body.ownerId),
    },
    include: { owner: ownerSelect },
  })
  await audit(user, 'create', 'Contact', contact.id, `Created contact ${contact.firstName} ${contact.lastName ?? ''}`.trim())
  return okJson(request, contact, { statusCode: 201, message: 'Contact created' })
})
