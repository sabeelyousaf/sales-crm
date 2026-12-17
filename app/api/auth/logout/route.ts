import { okJson } from '@/lib/api-response'

export async function POST(request: Request) {
  const response = okJson(request, {}, { message: 'Logged out successfully' })

  response.cookies.set('auth_token', '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })

  return response
}
