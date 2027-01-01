import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'
import { chatNumberScope } from '@/lib/chats'
import { prisma } from '@/lib/db'
import { smsSenderNumbers } from '@/lib/zoom-sms'

/** Company numbers whose chats the user may open, and whether Zoom lets the CRM send from each. */
export const GET = route(async ({ request, user }) => {
  const person = { select: { id: true, displayName: true, email: true } }
  const [numbers, senders] = await Promise.all([
    prisma.phoneNumber.findMany({ where: chatNumberScope(user), include: { manager: person, user: person }, orderBy: [{ label: 'asc' }, { number: 'asc' }] }),
    smsSenderNumbers().catch((err) => {
      console.error('[chats] sender numbers not read', err)
      return []
    }),
  ])
  const canSend = new Set(senders.map((s) => s.number))
  return okJson(request, numbers.map((n) => ({ number: n.number, label: n.label, holder: n.user ?? n.manager, canSend: canSend.has(n.number) })))
})
