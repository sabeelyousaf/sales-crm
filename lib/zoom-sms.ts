/**
 * Zoom Phone SMS: recent texts live from Zoom, history from the saved ZoomRecord copy.
 * Scopes: phone:read:list_sms_sessions:admin, phone:read:sms_session:admin,
 * phone:read:list_numbers:admin, phone:write:sms_message:admin.
 */
import { prisma } from './db'
import { HttpError } from './access'
import { formatPhone } from './phone'
import { mapLimit, zoomList, zoomPost } from './zoom'
import { saveMessage } from './zoom-inbound'
import { connectedLogins, loginToken, markBroken } from './zoom-oauth'

const DAY = 86_400_000
const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** Zoom keys SMS numbers as digits with country code ("1XXXXXXXXXX"). Assumes +1 for 10-digit numbers. */
export function smsDigits(phone: string | null | undefined): string | null {
  const d = String(phone ?? '').replace(/\D/g, '')
  if (d.length === 10) return `1${d}`
  return d.length >= 11 && d.length <= 15 ? d : null
}
export const e164 = (digits: string) => `+${digits}`

/** US carrier opt-out keywords, such as STOP. */
export const OPT_OUT_SQL = '^(stop|stopall|unsubscribe|cancel|end|quit|optout|opt out|revoke)[.!]*$'
const OPT_OUT = new RegExp(OPT_OUT_SQL, 'i')

/**
 * True when the last thing the person sent was an opt-out. Anything they text
 * afterwards brings the reply box back; Zoom still refuses the send if the
 * carrier has them blocked (see sendSms).
 */
export function isOptedOut(messages: SmsMessage[]) {
  const last = [...messages].reverse().find((m) => m.direction === 'in')
  return Boolean(last && OPT_OUT.test(last.body.trim()))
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
 * Company numbers with the Zoom login each belongs to. Zoom only sends a text
 * with a token from that login: the CRM's own (Server-to-Server) app acts as
 * the account owner, and the other logins are connected one by one
 * (lib/zoom-oauth.ts). `registered` numbers are on a 10DLC campaign.
 */
type CompanyNumber = { number: string; label: string; registered: boolean; ownedByAccountOwner: boolean; login: { id: string; email: string | null } | null }
let numbersCache: { at: number; list: CompanyNumber[] } | null = null
async function companyNumbers() {
  if (numbersCache && Date.now() - numbersCache.at < 10 * 60_000) return numbersCache.list
  const [nums, users] = await Promise.all([
    zoomList<any>('/phone/numbers', 'phone_numbers', { type: 'assigned' }),
    zoomList<any>('/users', 'users', { status: 'active' }),
  ])
  const owner = users.find((u) => u.role_id === '0' || /owner/i.test(u.role_name || ''))
  const emails = new Map<string, string>(users.map((u) => [String(u.id), u.email]))
  const list = nums.map((n) => ({
    number: String(n.number).replace(/\D/g, ''),
    label: `${n.number}${n.assignee?.name ? ` · ${n.assignee.name}` : ''}`,
    registered: Boolean(n.campaign && n.assignee && n.status !== 'pending'),
    ownedByAccountOwner: !owner || n.assignee?.id === owner.id,
    login: n.assignee?.type === 'user' ? { id: String(n.assignee.id), email: emails.get(String(n.assignee.id)) ?? null } : null,
  }))
  numbersCache = { at: Date.now(), list }
  return list
}

/** What the CRM can do with each number. Connections are read fresh, so a new one works at once. */
export async function zoomNumbers() {
  const [list, connected] = await Promise.all([companyNumbers(), connectedLogins()])
  const viaLogin = (n: CompanyNumber) => !n.ownedByAccountOwner && Boolean(n.login && connected.has(n.login.id))
  return {
    /** `loginId` is set when the text must go out with that login's own token */
    senders: list
      .filter((n) => n.registered && (n.ownedByAccountOwner || viaLogin(n)))
      .map((n) => ({ number: n.number, label: n.label, userId: n.login?.id ?? null, loginId: viaLogin(n) ? n.login!.id : null })),
    logins: new Map(list.flatMap((n) => (n.login ? [[n.number, n.login] as const] : []))),
    /** Registered numbers that only need their login connected */
    connectable: new Set(list.filter((n) => n.registered && n.login && !n.ownedByAccountOwner && !viaLogin(n)).map((n) => n.number)),
  }
}

export async function smsSenderNumbers() {
  return (await zoomNumbers()).senders
}

/** One entry of Zoom's `sms_histories`, live or as stored in ZoomRecord. */
export function toMessage(m: any, sessionId: string, companyNumber: string | null): SmsMessage {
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

export const PAGE = 30

/** The oldest saved message already shown; the next page is what came before it. */
export type Cursor = { at: string; id: string }

/**
 * One page of the texts with this number copied into the database
 * (lib/zoom-archive.ts): the newest, or the ones before `before`.
 */
async function savedPage(digits: string, before?: Cursor) {
  const at = before?.at ?? null
  const id = before?.id ?? ''
  const rows = await prisma.$queryRaw<{ sessionId: string; company: string | null; data: any; id: string; at: Date }[]>`
    WITH s AS MATERIALIZED (
      SELECT s."zoomId", max(o->>'phone_number') AS company
      FROM "ZoomRecord" s
      CROSS JOIN LATERAL jsonb_array_elements(s."data"->'participants') p
      LEFT JOIN LATERAL jsonb_array_elements(s."data"->'participants') o ON o->>'is_session_owner' = 'true'
      -- The text search first skips unpacking the tens of thousands of other conversations
      WHERE s."kind" = 'sms_session' AND strpos(s."data"::text, ${digits.slice(-10)}) > 0 AND coalesce(p->>'is_session_owner', 'false') <> 'true'
        AND right(regexp_replace(p->>'phone_number', '[^0-9]', '', 'g'), 10) = ${digits.slice(-10)}
      GROUP BY s."zoomId"
    )
    SELECT s."zoomId" AS "sessionId", s.company, m."data", m."zoomId" AS id, m."happenedAt" AS at
    FROM s
    -- OFFSET 0 makes Postgres look up each conversation's messages by index rather than read them all
    CROSS JOIN LATERAL (
      SELECT "zoomId", "happenedAt", "data" FROM "ZoomRecord" WHERE "kind" = 'sms_message' AND "parentId" = s."zoomId" OFFSET 0
    ) m
    WHERE ${at}::text IS NULL OR (m."happenedAt", m."zoomId") < ((${at}::text)::timestamptz AT TIME ZONE 'UTC', ${id}::text)
    ORDER BY m."happenedAt" DESC, m."zoomId" DESC
    LIMIT ${PAGE + 1}`
  const page = rows.slice(0, PAGE)
  const oldest = page[page.length - 1]
  return {
    messages: page.map((r) => toMessage(r.data, r.sessionId, r.company?.replace(/\D/g, '') || null)),
    // Null when there is nothing older
    cursor: rows.length > PAGE && oldest ? { at: oldest.at.toISOString(), id: oldest.id } : null,
  }
}

/**
 * The person's latest saved message, however far back: opt-out must not depend
 * on which page is on screen.
 */
async function savedLastReply(digits: string): Promise<SmsMessage[]> {
  const rows = await prisma.$queryRaw<{ sessionId: string; data: any }[]>`
    WITH s AS MATERIALIZED (
      SELECT DISTINCT s."zoomId"
      FROM "ZoomRecord" s
      CROSS JOIN LATERAL jsonb_array_elements(s."data"->'participants') p
      WHERE s."kind" = 'sms_session' AND strpos(s."data"::text, ${digits.slice(-10)}) > 0 AND coalesce(p->>'is_session_owner', 'false') <> 'true'
        AND right(regexp_replace(p->>'phone_number', '[^0-9]', '', 'g'), 10) = ${digits.slice(-10)}
    )
    SELECT s."zoomId" AS "sessionId", m."data"
    FROM s
    CROSS JOIN LATERAL (
      SELECT "happenedAt", "data" FROM "ZoomRecord" WHERE "kind" = 'sms_message' AND "parentId" = s."zoomId" OFFSET 0
    ) m
    WHERE m."data"->>'direction' = 'In'
    ORDER BY m."happenedAt" DESC LIMIT 1`
  return rows.map((r) => toMessage(r.data, r.sessionId, null))
}

const oldestFirst = (messages: SmsMessage[]) => messages.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))

/**
 * SMS with one external number, oldest first.
 *  - no options: the newest saved page plus what Zoom has live, so new texts show at once
 *  - savedOnly: the newest saved page alone, to show while the live check runs
 *  - before: the saved page older than that cursor
 */
export async function smsConversation(phone: string, { days = 90, savedOnly = false, before }: { days?: number; savedOnly?: boolean; before?: Cursor } = {}) {
  const digits = smsDigits(phone)
  if (!digits) return { messages: [] as SmsMessage[], cursor: null, optedOut: false }
  if (before) return { ...(await savedPage(digits, before)), optedOut: false }

  const [saved, lastReply] = await Promise.all([savedPage(digits), savedLastReply(digits)])
  const live = savedOnly ? [] : await liveMessages(digits, days).catch((err) => {
    // Saved history is still worth showing when Zoom is unreachable
    if (!saved.messages.length) throw err
    console.error('[sms] live fetch failed', err)
    return [] as SmsMessage[]
  })
  // Live copies come last so they replace saved ones (fresher delivery status)
  const messages = oldestFirst([...new Map([...saved.messages, ...live].map((m) => [m.id, m])).values()])
  const replies = oldestFirst([...lastReply, ...live])
  return { messages, cursor: saved.cursor, optedOut: isOptedOut(replies) }
}

/** Conversations read live from Zoom per page load; older ones come from the saved copy. */
const LIVE_SESSIONS = 10

async function liveMessages(digits: string, days: number): Promise<SmsMessage[]> {
  // Zoom returns one month per query, so the months are listed in parallel
  const windows: { from: string; to: string }[] = []
  for (let end = Date.now(), start = end - days * DAY; end > start; end -= 30 * DAY) {
    windows.push({ from: ymd(new Date(Math.max(start, end - 30 * DAY))), to: ymd(new Date(end)) })
  }
  const lists = await mapLimit(windows, 3, (w) =>
    zoomList<any>('/phone/sms/sessions', 'sms_sessions', { phone_number: digits, session_type: 'all', ...w }, 200),
  )
  // Each conversation is read only for the months Zoom lists it in
  type Session = { companyNumber: string | null; last: string; windows: typeof windows }
  const sessions = new Map<string, Session>()
  lists.forEach((list, i) => {
    for (const s of list) {
      const owner = (s.participants ?? []).find((p: any) => p.is_session_owner)
      const known = sessions.get(s.session_id) ?? { companyNumber: owner?.phone_number ? String(owner.phone_number).replace(/\D/g, '') : null, last: '', windows: [] }
      if (String(s.last_access_time) > known.last) known.last = String(s.last_access_time)
      known.windows.push(windows[i])
      sessions.set(s.session_id, known)
    }
  })
  const recent = [...sessions].sort(([, a], [, b]) => b.last.localeCompare(a.last)).slice(0, LIVE_SESSIONS)

  // Months the daily copy already holds, with nothing newer since, are not asked for again
  const rows = await prisma.zoomRecord.findMany({ where: { kind: 'sms_session', zoomId: { in: recent.map(([id]) => id) } }, select: { zoomId: true, data: true } })
  const saved = new Map(rows.map((r) => [r.zoomId, r.data as { last_access_time?: string; _readFrom?: string }]))
  const jobs = recent.flatMap(([sessionId, { companyNumber, last, windows: listed }]) => {
    const copy = saved.get(sessionId)
    return listed
      .filter((w) => !(copy?._readFrom && String(copy.last_access_time) === last && copy._readFrom <= w.from))
      .map((w) => ({ sessionId, companyNumber, w }))
  })
  // Two at a time stays under Zoom's per-second limit; one refused request must not lose the rest
  const histories = await mapLimit(jobs, 2, async ({ sessionId, companyNumber, w }) => ({
    sessionId,
    companyNumber,
    items: await zoomList<any>(`/phone/sms/sessions/${encodeURIComponent(sessionId)}`, 'sms_histories', w, 500).catch((err) => {
      console.error('[sms] conversation not read', err instanceof Error ? err.message : err)
      return [] as any[]
    }),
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
  const token = sender.loginId ? await loginToken(sender.loginId) : undefined
  try {
    const sent = await zoomPost<{ message_id: string; session_id: string; date_time: string }>('/phone/sms/messages', {
      sender: { phone_number: e164(sender.number), ...(sender.userId ? { user_id: sender.userId } : {}) },
      to_members: [{ phone_number: e164(toDigits) }],
      message: text,
    }, token)
    // The text has gone out, so a failed copy must not look like a failed send
    const at = new Date(sent.date_time || Date.now())
    await saveMessage({ ...sent, message: text }, toDigits, sender.number, at, 'Out').catch((err) => console.error('[sms] sent text not saved', err))
    return sent
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    // Zoom answers with just the recipient's number when it has opted out (STOP)
    if (/^Zoom: \+?\d{10,15}$/.test(msg.trim())) {
      throw new HttpError(400, `${e164(toDigits)} has opted out of texts (replied STOP). They must text START before you can message them again.`, 'SMS_OPTED_OUT')
    }
    if (sender.loginId && /access token/i.test(msg)) {
      await markBroken(sender.loginId)
      throw new HttpError(400, `${formatPhone(sender.number)} has to be connected to Zoom again`, 'ZOOM_RECONNECT')
    }
    if (/does not belong/i.test(msg)) {
      throw new HttpError(400, `Zoom won't send from ${e164(sender.number)}: the number belongs to a different Zoom login.`, 'ZOOM_SMS_SENDER')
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
