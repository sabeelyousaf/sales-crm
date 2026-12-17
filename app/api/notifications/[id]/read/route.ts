import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, parseId } from '@/lib/api-handler'

export const POST = route<{ id: string }>(async ({ request, user, params }) => {
  await prisma.notification.updateMany({ where: { id: parseId(params.id), userId: user.id, readAt: null }, data: { readAt: new Date() } })
  return okJson(request, {})
})
