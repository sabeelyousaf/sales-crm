/**
 * Bell notifications for incoming texts (Zoom "SMS received" webhook).
 *  - every active admin is told about every text;
 *  - whoever holds the company number that was texted is told only when the
 *    sender is one of their own leads on that number.
 */
import { prisma } from './db'
import { digitsOf, numberHolders } from './numbers'
import { normalizePhone } from './phone'

/** The parts of the webhook's `payload.object` used here. */
export type IncomingSms = {
  message_id?: string
  message?: string
  sender?: { phone_number?: string; display_name?: string }
  to_members?: { phone_number?: string }[]
}

type LeadMatch = { id: number; name: string; ownerId: number; companyNumber: string | null; convertedContactId: number | null }

/** Leads with this phone number (last 10 digits), newest first. */
const leadsByPhone = (phone: string) => prisma.$queryRaw<LeadMatch[]>`
  SELECT id, name, "ownerId", "companyNumber", "convertedContactId" FROM "Lead"
  WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${phone}
  ORDER BY id DESC`

const contactByPhone = (phone: string) => prisma.$queryRaw<{ id: number; name: string }[]>`
  SELECT id, concat_ws(' ', "firstName", "lastName") AS name FROM "Contact"
  WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${phone}
  ORDER BY id DESC LIMIT 1`

/**
 * Creates the notifications for one received text. `importLead` creates or tags
 * the sender's lead, and only runs when no lead on the texted number exists yet.
 */
export async function notifyIncomingSms(sms: IncomingSms, importLead: () => Promise<unknown>) {
  const from = normalizePhone(sms.sender?.phone_number)
  if (!from || !sms.message_id) return 0
  const texted = (sms.to_members ?? []).map((m) => digitsOf(m.phone_number)).filter(Boolean)

  let leads = await leadsByPhone(from)
  if (!leads.some((l) => l.companyNumber && texted.includes(l.companyNumber))) {
    // Without the lead the admins can still be told, so a failed import is not fatal
    await importLead().catch((err) => console.error('[sms notify] lead import failed', err))
    leads = await leadsByPhone(from)
  }

  const [admins, holders] = await Promise.all([
    prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } }),
    numberHolders(),
  ])
  const recipients = new Map<number, LeadMatch | undefined>(admins.map((a) => [a.id, leads[0]]))
  for (const number of texted) {
    const holder = holders.get(number)
    const own = leads.find((l) => l.ownerId === holder && l.companyNumber === number)
    if (holder && own) recipients.set(holder, own)
  }
  if (!recipients.size) return 0

  // Zoom re-sends events it thinks were missed: claim the message id so each text notifies once
  const claim = await prisma.importedKey.createMany({ data: [{ key: `sms-notice:${sms.message_id}` }], skipDuplicates: true })
  if (!claim.count) return 0

  const contact = leads.length ? undefined : (await contactByPhone(from))[0]
  const body = String(sms.message ?? '').replace(/\s+/g, ' ').trim() || '(attachment)'
  const preview = body.length > 100 ? `${body.slice(0, 100)}…` : body

  const { count } = await prisma.notification.createMany({
    data: [...recipients].map(([userId, lead]) => ({
      userId,
      type: 'sms_received',
      message: `New text from ${lead?.name || contact?.name || sms.sender?.display_name || `+${digitsOf(sms.sender?.phone_number)}`}: "${preview}"`,
      linkUrl: lead
        ? lead.convertedContactId ? `/contacts/${lead.convertedContactId}` : `/leads/${lead.id}`
        : contact ? `/contacts/${contact.id}` : '/leads',
    })),
  })
  return count
}
