import { randomInt } from 'crypto'
import { prisma } from '@/lib/db'
import { mailer, buildOtpEmailHtml } from '@/lib/email'
import { failJson, okJson } from '@/lib/api-response'

export async function POST(request: Request) {
  const { email } = await request.json().catch(() => ({}))
  if (!email || typeof email !== 'string') {
    return failJson(request, 400, 'Email is required', { code: 'VALIDATION_ERROR' })
  }

  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } })

  // Always answer the same way so the endpoint cannot be used to discover accounts.
  if (user && user.isActive) {
    const otp = String(randomInt(100000, 1000000))
    await prisma.user.update({
      where: { id: user.id },
      data: { resetOtp: otp, resetOtpExpires: new Date(Date.now() + 15 * 60 * 1000) },
    })
    if (mailer) {
      try {
        await mailer.sendMail({
          from: process.env.EMAIL,
          to: user.email,
          subject: 'Insurance CareRCM password reset code',
          html: buildOtpEmailHtml(otp),
        })
      } catch (err) {
        console.error('Failed to send reset email', err)
      }
    } else {
      console.warn(`[forgot-password] Email is not configured. Reset code for ${user.email}: ${otp}`)
    }
  }

  return okJson(request, {}, { message: 'If that account exists, a reset code has been sent.' })
}
