import { prisma } from '@/lib/db'
import { requireUserFromRequest, verifyPassword } from '@/lib/auth'
import { verifyTotpToken } from '@/lib/totp'
import { failJson, okJson } from '@/lib/api-response'

export async function POST(request: Request) {
  let session
  try {
    session = await requireUserFromRequest(request)
  } catch {
    return failJson(request, 401, 'Unauthorized', { code: 'UNAUTHENTICATED', details: {} })
  }

  const { password, code } = await request.json().catch(() => ({}))

  if (!password || typeof password !== 'string') {
    return failJson(request, 400, 'Password is required', { code: 'VALIDATION_ERROR', details: {} })
  }
  if (!code || typeof code !== 'string') {
    return failJson(request, 400, 'Authentication code is required', {
      code: 'VALIDATION_ERROR',
      details: {},
    })
  }

  const user = await prisma.user.findUnique({ where: { id: session.id } })
  if (!user || !user.twoFactorSecret || !user.twoFactorEnabled) {
    return failJson(request, 400, 'Two-factor authentication is not enabled.', {
      code: '2FA_NOT_ENABLED',
      details: {},
    })
  }

  const pwdOk = await verifyPassword(password, user.passwordHash)
  if (!pwdOk) {
    return failJson(request, 401, 'Incorrect password', { code: 'INVALID_PASSWORD', details: {} })
  }

  if (!verifyTotpToken(user.twoFactorSecret, code)) {
    return failJson(request, 400, 'Invalid authentication code', { code: 'INVALID_OTP', details: {} })
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      twoFactorEnabled: false,
      twoFactorSecret: null,
    },
  })

  return okJson(request, { twoFactorEnabled: false }, { message: 'Two-factor authentication disabled' })
}
