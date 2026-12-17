import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, str } from '@/lib/api-handler'

const select = {
  id: true,
  email: true,
  role: true,
  displayName: true,
  phone: true,
  jobTitle: true,
  avatarUrl: true,
  twoFactorEnabled: true,
  createdAt: true,
  manager: { select: { id: true, displayName: true, email: true } },
}

export const GET = route(async ({ request, user }) => {
  const profile = await prisma.user.findUnique({ where: { id: user.id }, select })
  return okJson(request, profile)
})

export const PATCH = route(async ({ request, user }) => {
  const body = await readBody(request)
  const data: Record<string, string | null> = {}
  for (const key of ['displayName', 'phone', 'jobTitle', 'avatarUrl'] as const) {
    if (key in body) data[key] = str(body[key])
  }
  const profile = await prisma.user.update({ where: { id: user.id }, data, select })
  return okJson(request, profile, { message: 'Profile updated' })
})
