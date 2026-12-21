/**
 * Zoom Phone SMS, read live from Zoom (no copy kept in the CRM).
 * Scopes: phone:read:list_sms_sessions:admin, phone:read:sms_session:admin,
 * phone:read:list_numbers:admin, phone:write:sms_message:admin.
 */
import { HttpError } from './access'
import { mapLimit, zoomList, zoomPost } from './zoom'

const DAY = 86_400_000
const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** Zoom keys SMS numbers as digits with country code ("1XXXXXXXXXX"). Assumes +1 for 10-digit numbers. */
export function smsDigits(phone: string | null | undefined): string | null {
  const d = String(phone ?? '').replace(/\D/g, '')
  if (d.length === 10) return `1${d}`
  return d.length >= 11 && d.length <= 15 ? d : null
}
export const e164 = (digits: string) => `+${digits}`

export type SmsMessage = {
  id: string
  sessionId: string
  direction: 'in' | 'out'
  body: string
  at: string
  companyNumber: string | null
  senderName: string | null
  status: string | null
  attachments: number
}

/** Company numbers that can send SMS (10DLC-registered, assigned), cached for 10 minutes. */
let numbersCache: { at: number; list: { number: string; label: string; ownerId: string | null }[] } | null = null
export async function smsSenderNumbers() {
  if (numbersCache && Date.now() - numbersCache.at < 10 * 60_000) return numbersCache.list
  const nums = await zoomList<any>('/phone/numbers', 'phone_numbers', { type: 'assigned' })
  const list = nums
    .filter((n) => n.campaign && n.assignee && n.status !== 'pending')
    .map((n) => ({
      number: String(n.number).replace(/\D/g, ''),
      label: `${n.number}${n.assignee?.name ? ` · ${n.assignee.name}` : ''}`,
      ownerId: n.assignee?.type === 'user' ? String(n.assignee.id) : null,
    }))
  numbersCache = { at: Date.now(), list }
  return list
}

/** All SMS with one external number over the last `days` days, oldest first. */
export async function smsConversation(phone: string, days = 90): Promise<SmsMessage[]> {
  const digits = smsDigits(phone)
  if (!digits) return []
  // Zoom returns one month per query; fetch the months (and then each
  // conversation's months) in parallel so a page loads in about a second
  const windows: { from: string; to: string }[] = []
  for (let end = Date.now(), start = end - days * DAY; end > start; end -= 30 * DAY) {
    windows.push({ from: ymd(new Date(Math.max(start, end - 30 * DAY))), to: ymd(new Date(end)) })
  }
  const sessions = new Map<string, string | null>() // sessionId → company number
  const lists = await mapLimit(windows, 3, (w) =>
    zoomList<any>('/phone/sms/sessions', 'sms_sessions', { phone_number: digits, session_type: 'all', ...w }, 200),
  )
  for (const s of lists.flat()) {
    const owner = (s.participants ?? []).find((p: any) => p.is_session_owner)
    sessions.set(s.session_id, owner?.phone_number ? String(owner.phone_number).replace(/\D/g, '') : null)
  }

  const jobs = [...sessions].flatMap(([sessionId, companyNumber]) => windows.map((w) => ({ sessionId, companyNumber, w })))
  const histories = await mapLimit(jobs, 4, async ({ sessionId, companyNumber, w }) => ({
    sessionId,
    companyNumber,
    items: await zoomList<any>(`/phone/sms/sessions/${encodeURIComponent(sessionId)}`, 'sms_histories', w, 500),
  }))
  const messages: SmsMessage[] = []
  for (const { sessionId, companyNumber, items } of histories) {
    for (const m of items) {
      messages.push({
        id: String(m.message_id),
        sessionId,
        direction: m.direction === 'In' ? 'in' : 'out',
        body: String(m.message ?? ''),
        at: m.date_time,
        companyNumber,
        senderName: m.direction === 'In' ? null : m.sender?.operator_name || m.sender?.display_name || null,
        status: m.delivery_status ?? null,
        attachments: Array.isArray(m.attachments) ? m.attachments.length : 0,
      })
    }
  }
  // Month windows can overlap by a day: drop repeats, then sort oldest → newest
  const unique = [...new Map(messages.map((m) => [m.id, m])).values()]
  return unique.sort((a, b) => a.at.localeCompare(b.at))
}

/** Sends an SMS from a company number. Returns Zoom's message/session ids. */
export async function sendSms({ from, to, message }: { from: string; to: string; message: string }) {
  const toDigits = smsDigits(to)
  if (!toDigits) throw new HttpError(400, 'This phone number cannot receive SMS', 'VALIDATION_ERROR')
  const text = message.trim()
  if (!text) throw new HttpError(400, 'Message is empty', 'VALIDATION_ERROR')
  if (text.length > 500) throw new HttpError(400, 'Messages can be at most 500 characters', 'VALIDATION_ERROR')
  const sender = (await smsSenderNumbers()).find((n) => n.number === String(from).replace(/\D/g, ''))
  if (!sender) throw new HttpError(400, 'That number cannot send SMS', 'VALIDATION_ERROR')
  return zoomPost<{ message_id: string; session_id: string; date_time: string }>('/phone/sms/messages', {
    sender: { phone_number: e164(sender.number), ...(sender.ownerId ? { user_id: sender.ownerId } : {}) },
    to_members: [{ phone_number: e164(toDigits) }],
    message: text,
  })
}

/** External numbers that texted any company number in the last `days` days. */
export async function inboundSmsNumbers(days = 30) {
  const out = new Map<string, string>() // 10-digit key → full digits
  for (let end = Date.now(), start = end - days * DAY; end > start; end -= 30 * DAY) {
    const list = await zoomList<any>('/phone/sms/sessions', 'sms_sessions', {
      session_type: 'all',
      filter_type: 'received_message_time',
      from: ymd(new Date(Math.max(start, end - 30 * DAY))),
      to: ymd(new Date(end)),
    }, 20000)
    for (const s of list) {
      for (const p of s.participants ?? []) {
        if (p.is_session_owner || !p.phone_number) continue
        const d = String(p.phone_number).replace(/\D/g, '')
        if (d.length >= 10) out.set(d.slice(-10), d)
      }
    }
  }
  return out
}
