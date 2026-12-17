import QRCode from 'qrcode'
import { prisma } from '@/lib/db'
import { requireUserFromRequest, create2faSetupToken } from '@/lib/auth'
import { createTotpSecret, buildTotpUri } from '@/lib/totp'
import { failJson, okJson } from '@/lib/api-response'

export async function POST(request: Request) {
  let session
  try {
    session = await requireUserFromRequest(request)
  } catch {
    return failJson(request, 401, 'Unauthorized', { code: 'UNAUTHENTICATED', details: {} })
  }

  const user = await prisma.user.findUnique({ where: { id: session.id } })
  if (!user) {
    return failJson(request, 404, 'User not found', { code: 'NOT_FOUND', details: {} })
  }
  if (user.twoFactorEnabled) {
    return failJson(request, 400, 'Two-factor authentication is already enabled. Disable it first to set up again.', {
      code: '2FA_ALREADY_ENABLED',
      details: {},
    })
  }

  const secret = createTotpSecret()
  const setupToken = create2faSetupToken(user.id, secret)
  const otpauthUrl = buildTotpUri(secret, user.email)

  let qrDataUrl: string
  try {
    qrDataUrl = await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 200 })
  } catch {
    return failJson(request, 500, 'Could not generate QR code', { code: 'QR_ERROR', details: {} })
  }

  return okJson(
    request,
    {
      setupToken,
      qrDataUrl,
      manualKey: secret,
    },
    { message: 'Scan the QR code with your authenticator app' },
  )
}
