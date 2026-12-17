import { prisma } from '@/lib/db'
import {
  createSessionToken,
  verify2faPendingToken,
} from '@/lib/auth'
import { verifyTotpToken } from '@/lib/totp'
import { failJson, okJson } from '@/lib/api-response'

export async function POST(request: Request) {
  const { pendingToken, code } = await request.json().catch(() => ({}))

  if (!pendingToken || typeof pendingToken !== 'string') {
    return failJson(request, 400, 'Pending token is required', {
      code: 'VALIDATION_ERROR',
      details: {},
    })
  }
  if (!code || typeof code !== 'string') {
    return failJson(request, 400, 'Authentication code is required', {
      code: 'VALIDATION_ERROR',
      details: {},
    })
  }

  const pending = verify2faPendingToken(pendingToken)
  if (!pending) {
    return failJson(request, 401, 'Session expired. Please sign in again.', {
      code: 'INVALID_PENDING_TOKEN',
      details: {},
    })
  }

  const user = await prisma.user.findUnique({
    where: { id: pending.uid },
  })

  if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
    return failJson(request, 401, 'Two-factor authentication is not active for this account.', {
      code: '2FA_NOT_CONFIGURED',
      details: {},
    })
  }

  if (!verifyTotpToken(user.twoFactorSecret, code)) {
    return failJson(request, 401, 'Invalid authentication code', {
      code: 'INVALID_OTP',
      details: {},
    })
  }

  if (!user.isActive) {
    return failJson(request, 403, 'This account has been deactivated. Contact your administrator.', {
      code: 'ACCOUNT_INACTIVE',
      details: {},
    })
  }

  const sessionToken = createSessionToken({
    id: user.id,
    email: user.email,
    role: user.role as any,
  })

  const response = okJson(
    request,
    {
      token: sessionToken,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
      },
    },
    { message: 'Signed in successfully', statusCode: 200 },
  )

  response.cookies.set('auth_token', sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })

  return response
}
