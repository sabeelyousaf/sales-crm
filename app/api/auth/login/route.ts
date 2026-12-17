import { prisma } from '@/lib/db'
import { createSessionToken, verifyPassword, create2faPendingToken } from '@/lib/auth'
import { failJson, okJson } from '@/lib/api-response'

export async function POST(request: Request) {
  const { email, password } = await request.json()

  if (!email || !password) {
    return failJson(request, 400, 'Email and password are required', {
      code: 'VALIDATION_ERROR',
      details: {},
    })
  }

  const user = await prisma.user.findUnique({
    where: { email: String(email).trim().toLowerCase() },
  })

  if (!user) {
    return failJson(request, 401, 'Invalid credentials', {
      code: 'INVALID_CREDENTIALS',
      details: {},
    })
  }

  const ok = await verifyPassword(password, user.passwordHash)
  if (!ok) {
    return failJson(request, 401, 'Invalid credentials', {
      code: 'INVALID_CREDENTIALS',
      details: {},
    })
  }

  if (!user.isActive) {
    return failJson(request, 403, 'This account has been deactivated. Contact your administrator.', {
      code: 'ACCOUNT_INACTIVE',
      details: {},
    })
  }

  if (user.twoFactorEnabled && user.twoFactorSecret) {
    const pendingToken = create2faPendingToken(user.id)
    return okJson(
      request,
      {
        twoFactorRequired: true,
        pendingToken,
      },
      { message: 'Enter the code from your authenticator app' },
    )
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
