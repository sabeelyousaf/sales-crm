/**
 * The Chats page: text conversations grouped by company number, read from the
 * saved Zoom copy (ZoomRecord). One chat is one company number and one person;
 * Zoom may split it over several sessions. Group texts are left out.
 */
import { Prisma } from '@prisma/client'
import type { SessionUser } from './auth'
import { HttpError, visibleUserIds } from './access'
import { prisma } from './db'
import { digitsOf } from './numbers'
import { mapLimit, zoomList } from './zoom'
import { OPT_OUT_SQL, isOptedOut, toMessage, type Cursor } from './zoom-sms'

const CHATS = 20
const MESSAGES = 20
const DAY = 86_400_000

const digitsSql = (value: Prisma.Sql) => Prisma.sql`regexp_replace(coalesce(${value}, ''), '[^0-9]', '', 'g')`
/** Rows that come after the cursor, newest first */
const olderThan = (at: Prisma.Sql, id: Prisma.Sql, c?: Cursor) =>
  c ? Prisma.sql`(${at}, ${id}) < ((${c.at}::text)::timestamptz AT TIME ZONE 'UTC', ${c.id}::text)` : Prisma.sql`TRUE`

export function readCursor(sp: URLSearchParams): Cursor | undefined {
  const at = sp.get('beforeAt')
  if (!at) return undefined
  if (isNaN(Date.parse(at))) throw new HttpError(400, 'Invalid beforeAt', 'VALIDATION_ERROR')
  return { at, id: sp.get('beforeId') || '' }
}

/** Numbers whose chats the user may open: admins all, managers theirs (given out or not), reps the ones they hold. */
export const chatNumberScope = (user: SessionUser) =>
  user.role === 'ADMIN' ? {} : user.role === 'SALES_MANAGER' ? { OR: [{ managerId: user.id }, { userId: user.id }] } : { userId: user.id }

export async function assertChatNumber(user: SessionUser, value: unknown) {
  const number = digitsOf(String(value ?? ''))
  const row = number && (await prisma.phoneNumber.findFirst({ where: { ...chatNumberScope(user), number }, select: { id: true } }))
  if (!row) throw new HttpError(403, 'This number is not assigned to you', 'FORBIDDEN')
  return number
}

type ChatRow = {
  phone: string
  at: Date
  sessions: string[]
  leadId: number | null
  leadName: string | null
  leadStatus: string | null
  body: string | null
  direction: string | null
  attachments: number | null
  optedOut: boolean | null
}

/** One page of a number's chats, latest first. A lead is attached only if the user may open it. */
export async function listChats(
  user: SessionUser,
  number: string,
  { search = '', status = '', reply = '', from, to, before }: { search?: string; status?: string; reply?: string; from?: Date; to?: Date; before?: Cursor } = {},
) {
  const ids = await visibleUserIds(user)
  const where: Prisma.Sql[] = [olderThan(Prisma.sql`c.at`, Prisma.sql`c.phone`, before)]
  if (search) {
    const phone = search.replace(/\D/g, '')
    const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`
    // "+1 954-361" should find a number; "John 2" should not match every phone with a 2
    const byPhone = phone.length >= 3 && !/[a-z]/i.test(search)
    where.push(byPhone ? Prisma.sql`(strpos(c.phone, ${phone}) > 0 OR l.name ILIKE ${like})` : Prisma.sql`l.name ILIKE ${like}`)
  }
  if (status) where.push(Prisma.sql`l.status = ${status}`)
  // By the chat's latest message, the date the list shows; `to` is exclusive
  if (from) where.push(Prisma.sql`c.at >= (${from.toISOString()}::text)::timestamptz AT TIME ZONE 'UTC'`)
  if (to) where.push(Prisma.sql`c.at < (${to.toISOString()}::text)::timestamptz AT TIME ZONE 'UTC'`)
  if (reply === 'needed') where.push(Prisma.sql`m.direction = 'In' AND NOT m."optedOut"`)
  if (reply === 'sent') where.push(Prisma.sql`m.direction <> 'In'`)

  const rows = await prisma.$queryRaw<ChatRow[]>`
    WITH c AS MATERIALIZED (
      SELECT ${digitsSql(Prisma.sql`p->>'phone_number'`)} AS phone, max(s."happenedAt") AS at,
        array_agg(s."zoomId" ORDER BY s."happenedAt" DESC) AS sessions
      FROM "ZoomRecord" s
      CROSS JOIN LATERAL jsonb_array_elements(s."data"->'participants') o
      CROSS JOIN LATERAL jsonb_array_elements(s."data"->'participants') p
      -- The text search first skips unpacking the other numbers' conversations
      WHERE s."kind" = 'sms_session' AND strpos(s."data"::text, ${number}) > 0
        AND jsonb_array_length(s."data"->'participants') = 2
        AND o->>'is_session_owner' = 'true' AND ${digitsSql(Prisma.sql`o->>'phone_number'`)} = ${number}
        AND coalesce(p->>'is_session_owner', 'false') <> 'true'
      GROUP BY 1
    ), l AS MATERIALIZED (
      -- One lead per person: the one on this number if there is one, else the newest
      SELECT DISTINCT ON (key) key, id, name, status
      FROM (SELECT right(${digitsSql(Prisma.sql`phone`)}, 10) AS key, id, name, status, "companyNumber" FROM "Lead"
            WHERE phone IS NOT NULL AND ${ids ? Prisma.sql`"ownerId" = ANY(${ids})` : Prisma.sql`TRUE`}) x
      ORDER BY key, ("companyNumber" IS NOT DISTINCT FROM ${number}) DESC, id DESC
    )
    SELECT c.phone, c.at, c.sessions, l.id AS "leadId", l.name AS "leadName", l.status AS "leadStatus", m.*
    FROM c
    LEFT JOIN l ON l.key = right(c.phone, 10)
    LEFT JOIN LATERAL (
      SELECT left("data"->>'message', 200) AS body, "data"->>'direction' AS direction,
        CASE WHEN jsonb_typeof("data"->'attachments') = 'array' THEN jsonb_array_length("data"->'attachments') ELSE 0 END AS attachments,
        "data"->>'direction' = 'In' AND trim("data"->>'message') ~* ${OPT_OUT_SQL} AS "optedOut"
      FROM "ZoomRecord" WHERE "kind" = 'sms_message' AND "parentId" = c.sessions[1]
      ORDER BY "happenedAt" DESC LIMIT 1
    ) m ON TRUE
    WHERE ${Prisma.join(where, ' AND ')}
    ORDER BY c.at DESC, c.phone DESC
    LIMIT ${CHATS + 1}`

  const page = rows.slice(0, CHATS)
  const last = page[page.length - 1]
  return {
    items: page.map((r) => ({
      phone: r.phone,
      at: r.at,
      sessions: r.sessions,
      lead: r.leadId ? { id: r.leadId, name: r.leadName, status: r.leadStatus } : null,
      last: { body: r.body ?? '', direction: r.direction === 'In' ? 'in' : 'out', attachments: r.attachments ?? 0, optedOut: Boolean(r.optedOut) },
    })),
    cursor: rows.length > CHATS ? { at: last.at.toISOString(), id: last.phone } : null,
  }
}

/** Checks the user may open these sessions and that they are one chat; returns who it is between. */
export async function assertChat(user: SessionUser, value: unknown) {
  const sessions = [...new Set((Array.isArray(value) ? value.map(String) : String(value ?? '').split(',')).filter(Boolean))].slice(0, 20)
  const rows = await prisma.zoomRecord.findMany({ where: { kind: 'sms_session', zoomId: { in: sessions } }, select: { data: true } })
  if (!sessions.length || rows.length !== sessions.length) throw new HttpError(404, 'Conversation not found', 'NOT_FOUND')
  const pairs = new Set(
    rows.map((r) => {
      const people = ((r.data as any).participants ?? []) as { phone_number?: string; is_session_owner?: boolean }[]
      const owner = people.find((p) => p.is_session_owner)
      const other = people.find((p) => !p.is_session_owner)
      return people.length === 2 && owner && other ? `${digitsOf(owner.phone_number)}:${digitsOf(other.phone_number)}` : ''
    }),
  )
  const [pair] = pairs
  if (pairs.size !== 1 || !pair) throw new HttpError(400, 'These messages are not one conversation', 'VALIDATION_ERROR')
  const [company, phone] = pair.split(':')
  return { sessions, number: await assertChatNumber(user, company), phone }
}

/** One page of a chat, oldest first; `cursor` continues to older messages. */
export async function chatMessages(sessions: string[], number: string, before?: Cursor) {
  const [rows, lastReply] = await Promise.all([
    prisma.$queryRaw<{ id: string; at: Date; sessionId: string; data: any }[]>`
      SELECT "zoomId" AS id, "happenedAt" AS at, "parentId" AS "sessionId", "data" FROM "ZoomRecord"
      WHERE "kind" = 'sms_message' AND "parentId" = ANY(${sessions}) AND ${olderThan(Prisma.sql`"happenedAt"`, Prisma.sql`"zoomId"`, before)}
      ORDER BY "happenedAt" DESC, "zoomId" DESC LIMIT ${MESSAGES + 1}`,
    prisma.$queryRaw<{ sessionId: string; data: any }[]>`
      SELECT "parentId" AS "sessionId", "data" FROM "ZoomRecord"
      WHERE "kind" = 'sms_message' AND "parentId" = ANY(${sessions}) AND "data"->>'direction' = 'In'
      ORDER BY "happenedAt" DESC LIMIT 1`,
  ])
  const page = rows.slice(0, MESSAGES)
  const oldest = page[page.length - 1]
  return {
    messages: page.map((r) => toMessage(r.data, r.sessionId, number)).reverse(),
    cursor: rows.length > MESSAGES ? { at: oldest.at.toISOString(), id: oldest.id } : null,
    optedOut: isOptedOut(lastReply.map((r) => toMessage(r.data, r.sessionId, number))),
  }
}

/** Saves the last month of a chat from Zoom, such as texts sent from the Zoom app. */
export async function syncChat(sessions: string[]) {
  const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  const range = { from: ymd(Date.now() - 30 * DAY), to: ymd(Date.now()) }
  await mapLimit(sessions.filter((id) => !id.startsWith('webhook-')).slice(0, 3), 2, async (id) => {
    const items = await zoomList<any>(`/phone/sms/sessions/${encodeURIComponent(id)}`, 'sms_histories', range, 500)
    if (!items.length) return
    await prisma.zoomRecord.createMany({
      skipDuplicates: true,
      data: items.map((m) => ({ kind: 'sms_message', zoomId: String(m.message_id), parentId: id, happenedAt: new Date(m.date_time), data: m })),
    })
    const newest = new Date(Math.max(...items.map((m) => Date.parse(m.date_time))))
    await prisma.zoomRecord.updateMany({ where: { kind: 'sms_session', zoomId: id, happenedAt: { lt: newest } }, data: { happenedAt: newest } })
  })
}
