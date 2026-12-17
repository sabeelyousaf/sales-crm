import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'

export const POST = route(async ({ request, user }) => {
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } })
  return okJson(request, {})
})
