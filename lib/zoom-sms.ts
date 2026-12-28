/**
 * Zoom Phone SMS: recent texts live from Zoom, history from the saved ZoomRecord copy.
 * Scopes: phone:read:list_sms_sessions:admin, phone:read:sms_session:admin,
 * phone:read:list_numbers:admin, phone:write:sms_message:admin.
 */
import { prisma } from './db'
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

/**
 * US carrier keywords: a reply of STOP (etc.) opts the number out until it
 * texts START (etc.). Zoom then refuses to send to it.
 */
const OPT_OUT = /^(stop|stopall|unsubscribe|cancel|end|quit|optout|opt out|revoke)[.!]*$/i
const OPT_IN = /^(start|unstop|subscribe|yes|optin|opt in)[.!]*$/i

/** True when the person's latest keyword reply was an opt-out. */
export function isOptedOut(messages: SmsMessage[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.direction !== 'in') continue
    const text = m.body.trim()
    if (OPT_OUT.test(text)) return true
    if (OPT_IN.test(text)) return false
  }
  return false
}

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

/**
 * Company numbers the CRM can send from, cached for 10 minutes.
 * A Server-to-Server app sends as the Zoom account owner, and Zoom refuses
 * ("does not belong to the current user") texts from anyone else's number, so
 * only the owner's 10DLC-registered numbers are offered. Sending as each rep
 * would need a user-managed OAuth app.
 */
let numbersCache: { at: number; list: { number: string; label: string; ownerId: string | null }[] } | null = null
export async function smsSenderNumbers() {
  if (numbersCache && Date.now() - numbersCache.at < 10 * 60_000) return numbersCache.list
  const [nums, users] = await Promise.all([
    zoomList<any>('/phone/numbers', 'phone_numbers', { type: 'assigned' }),
    zoomList<any>('/users', 'users', { status: 'active' }),
  ])
  const owner = users.find((u) => u.role_id === '0' || /owner/i.test(u.role_name || ''))
  const list = nums
    .filter((n) => n.campaign && n.assignee && n.status !== 'pending' && (!owner || n.assignee.id === owner.id))
    .map((n) => ({
      number: String(n.number).replace(/\D/g, ''),
      label: `${n.number}${n.assignee?.name ? ` · ${n.assignee.name}` : ''}`,
      ownerId: n.assignee?.type === 'user' ? String(n.assignee.id) : null,
    }))
  numbersCache = { at: Date.now(), list }
  return list
}

/** One entry of Zoom's `sms_histories`, live or as stored in ZoomRecord. */
function toMessage(m: any, sessionId: string, companyNumber: string | null): SmsMessage {
  return {
    id: String(m.message_id),
    sessionId,
    direction: m.direction === 'In' ? 'in' : 'out',
    body: String(m.message ?? ''),
    at: m.date_time,
    companyNumber,
    senderName: m.direction === 'In' ? null : m.sender?.operator_name || m.sender?.display_name || null,
    status: m.delivery_status ?? null,
    attachments: Array.isArray(m.attachments) ? m.attachments.length : 0,
  }
}

/** Texts with this number already copied into the database (lib/zoom-archive.ts). */
async function savedMessages(digits: string): Promise<SmsMessage[]> {
  const rows = await prisma.$queryRaw<{ sessionId: string; company: string | null; data: any }[]>`
    WITH s AS (
      SELECT s."zoomId", max(o->>'phone_number') AS company
      FROM "ZoomRecord" s
      CROSS JOIN LATERAL jsonb_array_elements(s."data"->'participants') p
      LEFT JOIN LATERAL jsonb_array_elements(s."data"->'participants') o ON o->>'is_session_owner' = 'true'
      WHERE s."kind" = 'sms_session' AND coalesce(p->>'is_session_owner', 'false') <> 'true'
        AND right(regexp_replace(p->>'phone_number', '[^0-9]', '', 'g'), 10) = ${digits.slice(-10)}
      GROUP BY s."zoomId"
    )
    SELECT m."parentId" AS "sessionId", s.company, m."data"
    FROM s JOIN "ZoomRecord" m ON m."kind" = 'sms_message' AND m."parentId" = s."zoomId"`
  return rows.map((r) => toMessage(r.data, r.sessionId, r.company?.replace(/\D/g, '') || null))
}

/**
 * All SMS with one external number, oldest first: everything saved in the
 * database, plus the last `days` days live from Zoom so new texts show at once.
 */
export async function smsConversation(phone: string, days = 90): Promise<SmsMessage[]> {
  const digits = smsDigits(phone)
  if (!digits) return []
  const saved = await savedMessages(digits)
  const live = await liveMessages(digits, days).catch((err) => {
    // Saved history is still worth showing when Zoom is unreachable
    if (!saved.length) throw err
    console.error('[sms] live fetch failed', err)
    return [] as SmsMessage[]
  })
  // Live copies come last so they replace saved ones (fresher delivery status)
  const unique = [...new Map([...saved, ...live].map((m) => [m.id, m])).values()]
  return unique.sort((a, b) => a.at.localeCompare(b.at))
}

async function liveMessages(digits: string, days: number): Promise<SmsMessage[]> {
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
  return histories.flatMap(({ sessionId, companyNumber, items }) => items.map((m) => toMessage(m, sessionId, companyNumber)))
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
  try {
    return await zoomPost<{ message_id: string; session_id: string; date_time: string }>('/phone/sms/messages', {
      sender: { phone_number: e164(sender.number), ...(sender.ownerId ? { user_id: sender.ownerId } : {}) },
      to_members: [{ phone_number: e164(toDigits) }],
      message: text,
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    // Zoom answers with just the recipient's number when it has opted out (STOP)
    if (/^Zoom: \+?\d{10,15}$/.test(msg.trim())) {
      throw new HttpError(400, `${e164(toDigits)} has opted out of texts (replied STOP). They must text START before you can message them again.`, 'SMS_OPTED_OUT')
    }
    if (/does not belong/i.test(msg)) {
      throw new HttpError(400, `Zoom won't send from ${e164(sender.number)}: the CRM's Zoom app can only text from the Zoom account owner's number.`, 'ZOOM_SMS_SENDER')
    }
    throw err
  }
}

/**
 * External numbers that texted any company number in the last `days` days, with
 * the company number of their oldest conversation.
 */
export async function inboundSmsNumbers(days = 30) {
  const out = new Map<string, { digits: string; company: string | null; at: string }>() // 10-digit key
  for (let end = Date.now(), start = end - days * DAY; end > start; end -= 30 * DAY) {
    const list = await zoomList<any>('/phone/sms/sessions', 'sms_sessions', {
      session_type: 'all',
      filter_type: 'received_message_time',
      from: ymd(new Date(Math.max(start, end - 30 * DAY))),
      to: ymd(new Date(end)),
    }, 20000)
    for (const s of list) {
      const owner = (s.participants ?? []).find((p: any) => p.is_session_owner)
      const company = String(owner?.phone_number ?? '').replace(/\D/g, '') || null
      const at = String(s.last_access_time ?? '')
      for (const p of s.participants ?? []) {
        if (p.is_session_owner || !p.phone_number) continue
        const d = String(p.phone_number).replace(/\D/g, '')
        if (d.length < 10) continue
        const cur = out.get(d.slice(-10))
        if (!cur || at < cur.at) out.set(d.slice(-10), { digits: d, company, at })
      }
    }
  }
  return out
}
