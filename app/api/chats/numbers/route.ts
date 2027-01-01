import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'
import { chatNumberScope } from '@/lib/chats'
import { prisma } from '@/lib/db'
import { isZoomOauthConfigured } from '@/lib/zoom-oauth'
import { zoomNumbers } from '@/lib/zoom-sms'

/** Company numbers whose chats the user may open, the Zoom email each belongs to, and whether the CRM can send from it. */
export const GET = route(async ({ request, user }) => {
  const person = { select: { id: true, displayName: true, email: true } }
  const [numbers, zoom] = await Promise.all([
    prisma.phoneNumber.findMany({ where: chatNumberScope(user), include: { manager: person, user: person }, orderBy: [{ label: 'asc' }, { number: 'asc' }] }),
    zoomNumbers().catch((err) => {
      console.error('[chats] Zoom numbers not read', err)
      return null
    }),
  ])
  const senders = new Map(zoom?.senders.map((s) => [s.number, s]))
  return okJson(
    request,
    numbers.map((n) => ({
      number: n.number,
      label: n.label,
      email: zoom?.logins.get(n.number)?.email ?? null,
      holder: n.user ?? n.manager,
      canSend: senders.has(n.number),
      connected: Boolean(senders.get(n.number)?.loginId),
      canConnect: isZoomOauthConfigured() && Boolean(zoom?.connectable.has(n.number)),
    })),
  )
})
