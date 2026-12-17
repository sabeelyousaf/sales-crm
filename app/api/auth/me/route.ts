import { getCurrentUserFromToken } from '@/lib/auth'
import { okJson } from '@/lib/api-response'

export async function GET(request: Request) {
  const auth = request.headers.get('authorization') || request.headers.get('Authorization')
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null
  const user = await getCurrentUserFromToken(token)
  return okJson(request, { user }, { message: 'Data fetched successfully' })
}
