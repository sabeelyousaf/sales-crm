import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { hashPassword } from '@/lib/auth'

export async function POST(request: Request) {
  const { email, otp, newPassword } = await request.json().catch(() => ({}))

  if (!email || !otp || !newPassword) {
    return NextResponse.json(
      { error: 'Email, OTP, and new password are required' },
      { status: 400 },
    )
  }

  const user = await prisma.user.findUnique({
    where: { email: String(email).trim().toLowerCase() },
  })

  if (!user || !user.resetOtp || !user.resetOtpExpires) {
    return NextResponse.json({ error: 'Invalid or expired code' }, { status: 400 })
  }

  if (user.resetOtp !== otp) {
    return NextResponse.json({ error: 'Invalid or expired code' }, { status: 400 })
  }

  if (user.resetOtpExpires.getTime() < Date.now()) {
    return NextResponse.json({ error: 'Code has expired' }, { status: 400 })
  }

  const passwordHash = await hashPassword(newPassword)

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      resetOtp: null,
      resetOtpExpires: null,
    },
  })

  return NextResponse.json({ success: true })
}

