import { prisma } from '@/lib/db'
import { okPaginated } from '@/lib/api-response'
import { route, pagination } from '@/lib/api-handler'

export const GET = route(async ({ request }) => {
  const { sp, page, limit, skip } = pagination(request)
  const where: Record<string, unknown> = {}
  if (sp.get('entity')) where.entity = sp.get('entity')
  if (sp.get('action')) where.action = sp.get('action')
  const search = sp.get('search')?.trim()
  if (search) {
    where.OR = [
      { summary: { contains: search, mode: 'insensitive' } },
      { userEmail: { contains: search, mode: 'insensitive' } },
    ]
  }
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit }),
    prisma.auditLog.count({ where }),
  ])
  return okPaginated(request, items, { page, limit, total })
}, ['ADMIN'])
