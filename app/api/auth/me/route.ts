import { getCurrentUserFromToken } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'

export async function GET(request: Request) {
  const auth = request.headers.get('authorization') || request.headers.get('Authorization')
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null
  const session = await getCurrentUserFromToken(token)
  const user = session && {
    ...session,
    ...(await prisma.user.findUnique({ where: { id: session.id }, select: { displayName: true, avatarUrl: true } })),
  }
  return okJson(request, { user }, { message: 'Data fetched successfully' })
}
