import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'

export const GET = route(async ({ request, user }) => {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ])
  return okJson(request, { items, unread })
})
