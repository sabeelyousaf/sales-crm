/**
 * Bell notifications for Zoom Phone events: incoming text, missed call, new
 * voicemail and failed text.
 *  - every active admin is told;
 *  - whoever holds the company number involved is always told, but sees the
 *    lead's name and link only if they are allowed to open it.
 */
import { prisma } from './db'
import { digitsOf, numberHolders } from './numbers'
import { normalizePhone } from './phone'

export type LeadMatch = { id: number; name: string; ownerId: number; companyNumber: string | null; convertedContactId: number | null }

/** Leads with this phone number (last 10 digits), newest first. */
export const leadsByPhone = (phone: string) => prisma.$queryRaw<LeadMatch[]>`
  SELECT id, name, "ownerId", "companyNumber", "convertedContactId" FROM "Lead"
  WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${phone}
  ORDER BY id DESC`

export const contactsByPhone = (phone: string) => prisma.$queryRaw<{ id: number; name: string; ownerId: number }[]>`
  SELECT id, concat_ws(' ', "firstName", "lastName") AS name, "ownerId" FROM "Contact"
  WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${phone}
  ORDER BY id DESC`

type Notice = {
  type: string
  /** The other party's number */
  phone: string | undefined
  /** Company numbers involved in the event */
  companyNumbers: (string | undefined)[]
  /** Zoom re-sends events, and rings several people: one notice per key */
  key: string | undefined
  message: (name: string) => string
  fallbackName?: string
  /** Creates or tags the lead when none exists on the company number yet */
  importLead?: () => Promise<unknown>
  /** Users to tell besides admins and the number holder */
  also?: (leads: LeadMatch[]) => Promise<number[]>
}

/** The holder and, for a manager, their reps: whose records the holder may open. */
async function teamOf(userId: number) {
  const reports = await prisma.user.findMany({ where: { managerId: userId }, select: { id: true } })
  return [userId, ...reports.map((r) => r.id)]
}

async function notifyAbout({ type, phone, companyNumbers, key, message, fallbackName, importLead, also }: Notice) {
  const other = normalizePhone(phone)
  if (!other || !key) return 0
  const company = companyNumbers.map(digitsOf).filter(Boolean)

  let leads = await leadsByPhone(other)
  if (importLead && !leads.some((l) => l.companyNumber && company.includes(l.companyNumber))) {
    // Without the lead the admins can still be told, so a failed import is not fatal
    await importLead().catch((err) => console.error('[zoom notify] lead import failed', err))
    leads = await leadsByPhone(other)
  }

  const [admins, holders, extra] = await Promise.all([
    prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } }),
    numberHolders(),
    also ? also(leads) : Promise.resolve([] as number[]),
  ])
  const contacts = await contactsByPhone(other)
  const number = `+${digitsOf(phone)}`
  const notice = (userId: number, lead?: LeadMatch, contact?: { id: number; name: string }, hidden = false) => ({
    userId,
    type,
    // A record they may not open must not give away its name either
    message: message(hidden ? number : lead?.name || contact?.name || fallbackName || number),
    linkUrl: lead
      ? lead.convertedContactId ? `/contacts/${lead.convertedContactId}` : `/leads/${lead.id}`
      : contact ? `/contacts/${contact.id}` : '/leads',
  })
  const recipients = new Map([...admins.map((a) => a.id), ...extra].map((id) => [id, notice(id, leads[0], contacts[0])]))

  for (const companyNumber of company) {
    const holder = holders.get(companyNumber)
    if (!holder || admins.some((a) => a.id === holder)) continue
    const visible = await teamOf(holder)
    // Their own lead on this number first, then any of theirs or their team's
    const lead =
      leads.find((l) => l.ownerId === holder && l.companyNumber === companyNumber) ??
      leads.find((l) => l.ownerId === holder) ??
      leads.find((l) => visible.includes(l.ownerId))
    const contact = lead ? undefined : contacts.find((c) => visible.includes(c.ownerId))
    recipients.set(holder, notice(holder, lead, contact, !lead && !contact && leads.length + contacts.length > 0))
  }
  if (!recipients.size) return 0

  const claim = await prisma.importedKey.createMany({ data: [{ key: `${type}:${key}` }], skipDuplicates: true })
  if (!claim.count) return 0

  const { count } = await prisma.notification.createMany({ data: [...recipients.values()] })
  return count
}

const preview = (text: unknown) => {
  const body = String(text ?? '').replace(/\s+/g, ' ').trim() || '(attachment)'
  return body.length > 100 ? `${body.slice(0, 100)}…` : body
}

/** The fields used from each webhook's `payload.object`. */
type Party = { phone_number?: string; display_name?: string }
type Sms = { message_id?: string; message?: string; sender?: Party; to_members?: Party[] }
type MissedCall = { call_id?: string; caller?: { phone_number?: string }; callee?: { phone_number?: string }; redirect_forwarded_by?: { phone_number?: string } }
export type Voicemail = { id?: string; caller_number?: string; caller_name?: string; callee_number?: string; callee_did_number?: string; date_time?: string; duration?: number; download_url?: string }

export const notifyIncomingSms = (sms: Sms, importLead: () => Promise<unknown>) =>
  notifyAbout({
    type: 'sms_received',
    phone: sms.sender?.phone_number,
    companyNumbers: (sms.to_members ?? []).map((m) => m.phone_number),
    key: sms.message_id,
    message: (name) => `New text from ${name}: "${preview(sms.message)}"`,
    fallbackName: sms.sender?.display_name,
    importLead,
  })

export const notifyMissedCall = (call: MissedCall) =>
  notifyAbout({
    type: 'call_missed',
    phone: call.caller?.phone_number,
    companyNumbers: [call.callee?.phone_number, call.redirect_forwarded_by?.phone_number],
    key: call.call_id,
    message: (name) => `Missed call from ${name}`,
  })

export const notifyVoicemail = (vm: Voicemail) =>
  notifyAbout({
    type: 'voicemail_received',
    phone: vm.caller_number,
    companyNumbers: [vm.callee_did_number, vm.callee_number],
    key: vm.id,
    message: (name) => `New voicemail from ${name}`,
    fallbackName: vm.caller_name,
  })

/** Also tells whoever sent a text to this person from the CRM in the last day. */
export const notifySmsFailed = (sms: Sms) =>
  notifyAbout({
    type: 'sms_failed',
    phone: sms.to_members?.[0]?.phone_number,
    companyNumbers: [sms.sender?.phone_number],
    key: sms.message_id,
    message: (name) => `Text to ${name} was not delivered: "${preview(sms.message)}"`,
    also: async (leads) => {
      if (!leads.length) return []
      const rows = await prisma.auditLog.findMany({
        where: {
          action: 'sms',
          createdAt: { gte: new Date(Date.now() - 86_400_000) },
          OR: leads.flatMap((l) => [
            { entity: 'lead', entityId: l.id },
            ...(l.convertedContactId ? [{ entity: 'contact', entityId: l.convertedContactId }] : []),
          ]),
        },
        select: { userId: true },
      })
      return rows.flatMap((r) => (r.userId ? [r.userId] : []))
    },
  })
