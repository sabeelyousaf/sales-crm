import { okJson } from '@/lib/api-response'
import { optDate, route, readBody } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { audit } from '@/lib/audit'
import { assertEntityAccess } from '@/lib/entities'
import { prisma } from '@/lib/db'
import { assertChat, assertChatNumber, listChats, readCursor } from '@/lib/chats'
import { sendSms } from '@/lib/zoom-sms'

/** Chats on one company number, 20 at a time. Filters: search, status (lead), reply (needed | sent), from / to (latest message, `to` exclusive). */
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams
  const number = await assertChatNumber(user, sp.get('number'))
  const chats = await listChats(user, number, {
    search: sp.get('search')?.trim(),
    status: sp.get('status') ?? '',
    reply: sp.get('reply') ?? '',
    // Instants sent by the browser, so a day means the viewer's own day
    from: optDate(sp.get('from'), 'From') ?? undefined,
    to: optDate(sp.get('to'), 'To') ?? undefined,
    before: readCursor(sp),
  })
  return okJson(request, chats)
})

/** Sends a text: `{ sessions, message }` in a chat, or `{ number, leadId, message }` to start one. */
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  let from: string
  let to: string
  let leadId = body.leadId ? Number(body.leadId) : null
  if (leadId) await assertEntityAccess(user, 'lead', leadId)
  if (body.sessions) {
    const chat = await assertChat(user, body.sessions)
    from = chat.number
    to = chat.phone
  } else {
    from = await assertChatNumber(user, body.number)
    const lead = leadId ? await prisma.lead.findUnique({ where: { id: leadId }, select: { phone: true } }) : null
    if (!lead?.phone) throw new HttpError(400, 'Choose a lead with a phone number', 'VALIDATION_ERROR')
    to = lead.phone
  }
  const sent = await sendSms({ from, to, message: String(body.message ?? '') })
  await audit(user, 'sms', leadId ? 'lead' : 'chat', leadId, `Sent SMS to ${to}`)
  return okJson(request, sent, { statusCode: 201 })
})
