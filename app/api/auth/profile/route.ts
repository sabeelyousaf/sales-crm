import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, str } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'

// The picture is kept in the database: the host's disk is read-only. The browser
// shrinks it to 256px first, so anything much bigger is not from this page.
const AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/
const AVATAR_MAX = 200_000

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
  if (data.avatarUrl && (data.avatarUrl.length > AVATAR_MAX || !AVATAR.test(data.avatarUrl))) {
    throw new HttpError(400, 'Choose a JPG, PNG or WebP picture', 'VALIDATION_ERROR')
  }
  const profile = await prisma.user.update({ where: { id: user.id }, data, select })
  return okJson(request, profile, { message: 'Profile updated' })
})
