/**
 * First texts to numbers that may not be in the CRM yet: each person gets their
 * own message and becomes a lead. Limits protect the Zoom number, which
 * carriers can block for bulk texting.
 */
import type { SessionUser } from './auth'
import { HttpError, canAccessOwner } from './access'
import { DAILY_NEW_TEXTS, OPT_OUT_LINE } from './crm'
import { prisma } from './db'
import { numberHolders } from './numbers'
import { formatPhone } from './phone'
import { sendSms, smsConversation, smsSenderNumbers } from './zoom-sms'

const ACTION = 'sms_new'
const US_NUMBER = /^1[2-9]\d{2}[2-9]\d{6}$/

/** Ten digits, or eleven starting with 1, as Zoom keys them; null if it is not a US/Canada number. */
function usDigits(phone: string) {
  const d = phone.replace(/\D/g, '')
  const full = d.length === 10 ? `1${d}` : d
  return US_NUMBER.test(full) ? full : null
}

/** Finds this person's lead or makes one, and counts the text towards the daily limit. */
async function claim(user: SessionUser, from: string, to: string) {
  const ownerId = (await numberHolders()).get(from) ?? user.id
  const key = to.slice(-10)
  return prisma.$transaction(
    async (tx) => {
      // One at a time, so two people sending together cannot pass the limit
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ACTION}))`
      const sent = await tx.auditLog.count({ where: { action: ACTION, createdAt: { gte: new Date(Date.now() - 86_400_000) } } })
      if (sent >= DAILY_NEW_TEXTS) {
        throw new HttpError(429, `The limit of ${DAILY_NEW_TEXTS} new-number texts in 24 hours has been reached. Try again later.`, 'DAILY_LIMIT')
      }
      // The same lock and key the webhook and the import use, so neither adds this person again
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`
      await tx.importedKey.createMany({ data: [{ key: `zoom-phone:${key}` }], skipDuplicates: true })
      const known = await tx.$queryRaw<{ id: number; ownerId: number; kind: string }[]>`
        SELECT id, "ownerId", 'lead' AS kind FROM "Lead" WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${key}
        UNION ALL
        SELECT id, "ownerId", 'contact' FROM "Contact" WHERE right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${key}`
      const allowed = []
      for (const r of known) if (await canAccessOwner(user, r.ownerId)) allowed.push(r)
      if (known.length && !allowed.length) throw new HttpError(409, 'Already belongs to someone outside your team', 'NOT_YOURS')
      const existing = allowed.find((r) => r.kind === 'lead')
      const leadId =
        existing?.id ??
        (await tx.lead.create({ data: { name: formatPhone(to), phone: `+${to}`, source: 'Zoom SMS', status: 'New', ownerId, companyNumber: from } })).id
      await tx.auditLog.create({
        data: { userId: user.id, userEmail: user.email, action: ACTION, entity: 'lead', entityId: leadId, summary: `Texted ${formatPhone(to)} from ${formatPhone(from)}; sender confirmed this person agreed to be texted` },
      })
      return { leadId, created: !existing }
    },
    { timeout: 20_000 },
  )
}

/** Texts one number. `from` must already be checked against the user's numbers. */
export async function textNewNumber(user: SessionUser, { from, phone, message }: { from: string; phone: string; message: string }) {
  const to = usDigits(phone)
  if (!to) throw new HttpError(400, 'Not a valid US or Canada number', 'INVALID_NUMBER')
  const body = message.trim()
  if (!body) throw new HttpError(400, 'Message is empty', 'VALIDATION_ERROR')
  const text = `${body}\n${OPT_OUT_LINE}`
  if (text.length > 500) throw new HttpError(400, 'Message is too long', 'VALIDATION_ERROR')
  // Checked before anything is saved, so a text that cannot go out leaves no lead behind
  if (!(await smsSenderNumbers()).some((n) => n.number === from)) {
    throw new HttpError(400, `Zoom does not let the CRM send from ${formatPhone(from)}`, 'ZOOM_SMS_SENDER')
  }
  if ((await smsConversation(to, { savedOnly: true })).optedOut) throw new HttpError(400, 'Opted out (replied STOP)', 'SMS_OPTED_OUT')

  const { leadId, created } = await claim(user, from, to)
  await sendSms({ from, to, message: text })
  return { phone: to, leadId, created }
}
