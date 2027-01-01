import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { audit } from '@/lib/audit'
import type { SessionUser } from '@/lib/auth'
import { chatNumberScope } from '@/lib/chats'
import { assertEntityAccess, type EntityKind } from '@/lib/entities'
import { isZoomConfigured } from '@/lib/zoom'
import { sendSms, smsConversation, smsDigits, smsSenderNumbers } from '@/lib/zoom-sms'

const KINDS = ['lead', 'contact', 'deal'] as const

/** The record's phone number (a deal uses its contact's). */
async function recordPhone(kind: EntityKind, id: number) {
  if (kind === 'lead') return (await prisma.lead.findUnique({ where: { id }, select: { phone: true } }))?.phone ?? null
  if (kind === 'contact') return (await prisma.contact.findUnique({ where: { id }, select: { phone: true } }))?.phone ?? null
  return (await prisma.deal.findUnique({ where: { id }, select: { contact: { select: { phone: true } } } }))?.contact?.phone ?? null
}

function pickRecord(src: Record<string, unknown>) {
  const kind = KINDS.find((k) => src[`${k}Id`] !== undefined && src[`${k}Id`] !== null && src[`${k}Id`] !== '')
  if (!kind) throw new HttpError(400, 'leadId, contactId or dealId is required', 'VALIDATION_ERROR')
  const id = Number(src[`${kind}Id`])
  if (!Number.isInteger(id)) throw new HttpError(400, `Invalid ${kind}Id`, 'VALIDATION_ERROR')
  return { kind, id }
}

/** The shared owner number, plus connected numbers this user may open in Chats. */
async function sendersFor(user: SessionUser) {
  const [senders, own] = await Promise.all([smsSenderNumbers(), prisma.phoneNumber.findMany({ where: chatNumberScope(user), select: { number: true } })])
  const mine = new Set(own.map((n) => n.number))
  return senders.filter((s) => !s.loginId || mine.has(s.number))
}

/**
 * SMS conversation with a lead / contact / deal's phone number: saved history
 * plus recent texts live from Zoom. `saved=1` answers from the database alone,
 * and `beforeAt` + `beforeId` (the `cursor` of an earlier answer) an older page.
 */
export const GET = route(async ({ request, user }) => {
  const params = Object.fromEntries(new URL(request.url).searchParams)
  const { kind, id } = pickRecord(params)
  await assertEntityAccess(user, kind, id)
  if (!isZoomConfigured()) return okJson(request, { zoomConfigured: false, messages: [], senders: [] })
  const phone = await recordPhone(kind, id)
  if (!smsDigits(phone)) return okJson(request, { zoomConfigured: true, hasPhone: false, messages: [], senders: [] })

  if (params.beforeAt) {
    if (isNaN(Date.parse(params.beforeAt))) throw new HttpError(400, 'Invalid beforeAt', 'VALIDATION_ERROR')
    const older = await smsConversation(phone!, { before: { at: params.beforeAt, id: params.beforeId || '' } })
    return okJson(request, { messages: older.messages, cursor: older.cursor })
  }
  if (params.saved === '1') {
    const saved = await smsConversation(phone!, { savedOnly: true })
    return okJson(request, { zoomConfigured: true, hasPhone: true, partial: true, ...saved, senders: [] })
  }

  const [{ messages, cursor, optedOut }, senders] = await Promise.all([smsConversation(phone!), sendersFor(user)])
  // Reply from the number this person last texted with, if it can still send
  const last = [...messages].reverse().find((m) => m.companyNumber && senders.some((s) => s.number === m.companyNumber))
  return okJson(request, {
    zoomConfigured: true,
    hasPhone: true,
    messages,
    cursor,
    optedOut,
    senders: senders.map(({ number, label }) => ({ number, label })),
    defaultFrom: last?.companyNumber ?? senders[0]?.number ?? null, // senders are busiest-first
  })
})

/** Sends an SMS to a lead / contact / deal's phone number from a company number. */
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const { kind, id } = pickRecord(body)
  await assertEntityAccess(user, kind, id)
  const phone = await recordPhone(kind, id)
  if (!smsDigits(phone)) throw new HttpError(400, 'This record has no phone number that can receive SMS', 'VALIDATION_ERROR')

  const from = String(body.from ?? '').replace(/\D/g, '')
  if (!(await sendersFor(user)).some((s) => s.number === from)) throw new HttpError(403, 'You cannot send from this number', 'FORBIDDEN')
  const sent = await sendSms({ from, to: phone!, message: String(body.message ?? '') })
  await audit(user, 'sms', kind, id, `Sent SMS to ${phone}`)
  return okJson(request, sent, { statusCode: 201 })
})
