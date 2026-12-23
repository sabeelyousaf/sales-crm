import { okJson } from '@/lib/api-response'
import { route, readBody, parseId } from '@/lib/api-handler'
import { audit, notify } from '@/lib/audit'
import { assignNumber } from '@/lib/numbers'

/** `{ userId }` assigns the number to that user; `{ userId: null }` takes it back. */
export const PATCH = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  const body = await readBody(request)
  const targetId = body.userId ? Number(body.userId) : null
  const result = await assignNumber(user, id, targetId)
  const label = `+${result.number}`
  await audit(user, 'assign', 'PhoneNumber', id, `${targetId ? `Assigned ${label} to user ${targetId}` : `Unassigned ${label}`} (${result.moved} lead(s) moved)`)
  if (result.moved && result.ownerId !== user.id) {
    await notify(result.ownerId, 'lead_assigned', `${result.moved} lead(s) on ${label} are now yours`, '/leads')
  }
  return okJson(request, result)
}, ['ADMIN', 'SALES_MANAGER'])
