import { prisma } from '@/lib/db'
import { verify2faSetupToken } from '@/lib/auth'
import { verifyTotpToken } from '@/lib/totp'
import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'

export const POST = route(async ({ request, user }) => {
  const { setupToken, code } = await readBody(request)
  const setup = typeof setupToken === 'string' ? verify2faSetupToken(setupToken) : null
  if (!setup || setup.uid !== user.id) {
    throw new HttpError(400, 'Setup session expired. Start two-factor setup again.', 'INVALID_SETUP_TOKEN')
  }
  if (!verifyTotpToken(setup.secret, code)) {
    throw new HttpError(400, 'Invalid authentication code', 'INVALID_OTP')
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { twoFactorEnabled: true, twoFactorSecret: setup.secret },
  })
  return okJson(request, { twoFactorEnabled: true }, { message: 'Two-factor authentication enabled' })
})
