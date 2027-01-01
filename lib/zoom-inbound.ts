/**
 * Keeps an incoming text the moment Zoom's webhook delivers it, without
 * waiting for Zoom's lists: the message is saved to the history, and a lead is
 * made when whoever holds the number has no record of this person to open.
 */
import { prisma } from './db'
import { digitsOf, numberHolders } from './numbers'
import { normalizePhone } from './phone'

export type InboundSms = {
  session_id?: string
  message_id?: string
  message?: string
  date_time?: string
  sender?: { phone_number?: string; display_name?: string }
  to_members?: { phone_number?: string }[]
  attachments?: unknown[]
}

/** The user and, for a manager, their reps: whose records the user may open. */
export async function teamOf(userId: number) {
  const reports = await prisma.user.findMany({ where: { managerId: userId }, select: { id: true } })
  return [userId, ...reports.map((r) => r.id)]
}

/**
 * Adds one text to the saved history and moves its conversation to the top.
 * Saved in Zoom's own shape, so the daily copy simply overwrites it later.
 * `sender` is the other person's number, whichever way the text went.
 */
export async function saveMessage(sms: InboundSms, sender: string, company: string, at: Date, direction: 'In' | 'Out' = 'In') {
  const sessionId = sms.session_id || `webhook-${company}-${sender}`
  await prisma.zoomRecord.createMany({
    skipDuplicates: true,
    data: [
      {
        kind: 'sms_session',
        zoomId: sessionId,
        happenedAt: at,
        data: {
          session_id: sessionId,
          last_access_time: at.toISOString(),
          participants: [
            { phone_number: `+${company}`, is_session_owner: true },
            { phone_number: `+${sender}`, is_session_owner: false },
          ],
        },
      },
      {
        kind: 'sms_message',
        zoomId: String(sms.message_id),
        parentId: sessionId,
        happenedAt: at,
        data: {
          message_id: sms.message_id,
          direction,
          message: sms.message ?? '',
          date_time: at.toISOString(),
          sender: sms.sender,
          attachments: (sms.attachments ?? []) as object[],
        },
      },
    ],
  })
  // Only the date: the daily copy compares the saved JSON to see what is new
  await prisma.zoomRecord.updateMany({ where: { kind: 'sms_session', zoomId: sessionId, happenedAt: { lt: at } }, data: { happenedAt: at } })
}

async function ensureLead(phone: string, sender: string, company: string, name: string | undefined, at: Date) {
  const holder = (await numberHolders()).get(company)
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', isActive: true }, orderBy: { id: 'asc' }, select: { id: true } })
  const ownerId = holder ?? admin?.id
  if (!ownerId) return
  // With no holder any existing record will do; a holder needs one they can open
  const visible = holder && holder !== admin?.id ? await teamOf(holder) : null

  await prisma.$transaction(
    async (tx) => {
      // Two events for one person must not both create a lead
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${phone}))`
      // Claimed before looking: this waits for an import that is adding the same
      // person right now, and stops later imports adding them again
      await tx.importedKey.createMany({ data: [{ key: `zoom-phone:${phone}` }], skipDuplicates: true })
      const known = await tx.$queryRaw<{ ownerId: number }[]>`
        SELECT "ownerId" FROM "Lead" WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${phone}
        UNION ALL
        SELECT "ownerId" FROM "Contact" WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${phone}`
      if (known.some((r) => !visible || visible.includes(r.ownerId))) return
      await tx.lead.create({
        data: { name: name?.trim() || `Zoom SMS +${sender}`, phone: `+${sender}`, source: 'Zoom SMS', status: 'New', ownerId, companyNumber: company, createdAt: at },
      })
    },
    { timeout: 20_000 },
  )
}

export async function keepInboundSms(sms: InboundSms) {
  const phone = normalizePhone(sms.sender?.phone_number)
  const sender = digitsOf(sms.sender?.phone_number)
  const company = digitsOf(sms.to_members?.[0]?.phone_number)
  if (!phone || !company || !sms.message_id) return // short codes are not people
  const parsed = new Date(sms.date_time ?? '')
  const at = isNaN(+parsed) ? new Date() : parsed
  // A failed history copy must not cost the lead, or the other way round
  await saveMessage(sms, sender, company, at).catch((err) => console.error('[zoom inbound] message not saved', err))
  await ensureLead(phone, sender, company, sms.sender?.display_name, at).catch((err) => console.error('[zoom inbound] lead not created', err))
}
