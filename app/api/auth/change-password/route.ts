import { prisma } from '@/lib/db'
import { hashPassword, verifyPassword } from '@/lib/auth'
import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'

export const POST = route(async ({ request, user }) => {
  const { currentPassword, newPassword } = await readBody(request)
  if (!currentPassword || !newPassword) throw new HttpError(400, 'Current and new password are required', 'VALIDATION_ERROR')
  if (String(newPassword).length < 8) throw new HttpError(400, 'New password must be at least 8 characters', 'VALIDATION_ERROR')

  const dbUser = await prisma.user.findUnique({ where: { id: user.id } })
  if (!dbUser || !(await verifyPassword(currentPassword, dbUser.passwordHash))) {
    throw new HttpError(400, 'Current password is incorrect', 'INVALID_PASSWORD')
  }

  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } })
  return okJson(request, {}, { message: 'Password updated' })
})
