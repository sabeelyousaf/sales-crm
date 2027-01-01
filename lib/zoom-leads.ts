/**
 * Turns Zoom people into CRM leads:
 *  - phone: every external number with at least one connected/answered call
 *    (from the synced Call table), named from caller ID when Zoom has it;
 *  - meetings: external participants (by email) of past Zoom meetings.
 * Each person is imported once (ImportedKey), so a lead someone deletes is not
 * re-created, and people already in the CRM (same phone / email) are skipped.
 * Owner: the CRM user who made the call / hosted the meeting (matched by
 * email), otherwise the first active admin.
 */
import { prisma } from './db'
import { normalizePhone } from './phone'
import { digitsOf, moveAdminLeadsToHolders, numberHolders } from './numbers'
import { zoomGet, zoomList } from './zoom'
import { inboundSmsNumbers } from './zoom-sms'

const CONNECTED = ['connected', 'answered']
const DAY = 86_400_000
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const isNumberLike = (s: string | null | undefined) => !s || /^[+\d\s().-]+$/.test(s)

type Candidate = { key: string; name: string; phone?: string | null; email?: string | null; source: string; ownerId: number; companyNumber?: string | null; createdAt?: Date }

/** The lead's date is when Zoom first saw the person, not when it was imported */
const zoomDate = (value: unknown) => {
  const d = new Date(value ? String(value) : NaN)
  return isNaN(+d) ? undefined : d
}

async function fallbackOwnerId() {
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', isActive: true }, orderBy: { id: 'asc' }, select: { id: true } })
  if (!admin) throw new Error('No active admin to own imported leads')
  return admin.id
}

async function existingPhonesAndEmails() {
  const [leads, contacts] = await Promise.all([
    prisma.lead.findMany({ select: { phone: true, email: true } }),
    prisma.contact.findMany({ select: { phone: true, email: true } }),
  ])
  const phones = new Set<string>()
  const emails = new Set<string>()
  for (const r of [...leads, ...contacts]) {
    const p = normalizePhone(r.phone)
    if (p) phones.add(p)
    if (r.email) emails.add(r.email.trim().toLowerCase())
  }
  return { phones, emails }
}

/**
 * Claims keys atomically (INSERT … ON CONFLICT DO NOTHING RETURNING), then
 * creates leads only for the keys this run won, so parallel runs (cron +
 * webhook) never create the same lead twice. Claim and leads commit together,
 * so whoever waits on a key sees the lead as soon as it gets past.
 */
async function createLeads(candidates: Candidate[], dryRun: boolean) {
  if (dryRun || !candidates.length) return 0
  let created = 0
  for (let i = 0; i < candidates.length; i += 500) {
    const chunk = candidates.slice(i, i + 500)
    created += await prisma.$transaction(
      async (tx) => {
        const won = await tx.$queryRaw<{ key: string }[]>`
          INSERT INTO "ImportedKey" ("key") SELECT unnest(${chunk.map((c) => c.key)}::text[])
          ON CONFLICT ("key") DO NOTHING RETURNING "key"`
        const wonKeys = new Set(won.map((w) => w.key))
        const data = chunk
          .filter((c) => wonKeys.has(c.key))
          .map(({ name, phone, email, source, ownerId, companyNumber, createdAt }) => ({ createdAt, name, phone: phone ?? null, email: email ?? null, source, ownerId, companyNumber: companyNumber ?? null, status: 'New' }))
        return data.length ? (await tx.lead.createMany({ data })).count : 0
      },
      { timeout: 60_000 },
    )
  }
  return created
}

async function alreadyImported(keys: string[]) {
  const seen = new Set<string>()
  for (let i = 0; i < keys.length; i += 5000) {
    const rows = await prisma.importedKey.findMany({ where: { key: { in: keys.slice(i, i + 5000) } }, select: { key: true } })
    rows.forEach((r) => seen.add(r.key))
  }
  return seen
}

/** Leads from connected Zoom Phone calls already synced into the Call table. */
export async function createLeadsFromCalls({ dryRun = false } = {}) {
  const calls = await prisma.call.findMany({
    where: { externalNumber: { not: null }, result: { in: CONNECTED } },
    select: { externalNumber: true, direction: true, fromNumber: true, toNumber: true, fromName: true, toName: true, userId: true, startedAt: true },
    orderBy: { startedAt: 'desc' }, // newest first: latest rep wins ownership
  })
  const byNumber = new Map<string, { phone: string | null; name: string | null; userId: number | null; company: string | null; at?: Date }>()
  for (const c of calls) {
    const num = c.externalNumber!
    const other = c.direction === 'outbound' ? { phone: c.toNumber, name: c.toName } : { phone: c.fromNumber, name: c.fromName }
    const cur = byNumber.get(num) ?? { phone: other.phone, name: null, userId: null, company: null }
    // Calls are newest first, so the last value kept is where the conversation started
    const company = digitsOf(c.direction === 'outbound' ? c.fromNumber : c.toNumber)
    if (company.length >= 11) cur.company = company
    cur.at = c.startedAt
    if (!cur.name && !isNumberLike(other.name)) cur.name = other.name
    if (!cur.userId && c.userId) cur.userId = c.userId
    byNumber.set(num, cur)
  }

  const [{ phones }, fallback, seen, holders] = await Promise.all([
    existingPhonesAndEmails(),
    fallbackOwnerId(),
    alreadyImported([...byNumber.keys()].map((n) => `zoom-phone:${n}`)),
    numberHolders(),
  ])
  const candidates: Candidate[] = []
  for (const [num, v] of byNumber) {
    const key = `zoom-phone:${num}`
    if (phones.has(num) || seen.has(key)) continue
    candidates.push({ key, name: v.name || `Zoom caller ${v.phone || num}`, phone: v.phone || num, source: 'Zoom Phone', createdAt: v.at, companyNumber: v.company, ownerId: (v.company ? holders.get(v.company) : undefined) ?? v.userId ?? fallback })
  }
  const created = await createLeads(candidates, dryRun)
  return { numbers: byNumber.size, candidates: candidates.length, created }
}

/**
 * Leads from people who texted a company number in the last `days` days.
 * Same key as calls ("zoom-phone:<10 digits>"), so a number becomes one lead
 * whether it called, texted or both.
 */
export async function createLeadsFromSms({ days = 30, dryRun = false } = {}) {
  const numbers = await inboundSmsNumbers(days)
  if (!dryRun) await tagLeadsFromSms(numbers)
  const [{ phones }, fallback, seen, holders] = await Promise.all([
    existingPhonesAndEmails(),
    fallbackOwnerId(),
    alreadyImported([...numbers.keys()].map((n) => `zoom-phone:${n}`)),
    numberHolders(),
  ])
  const candidates: Candidate[] = []
  for (const [num, { digits, company, at }] of numbers) {
    const key = `zoom-phone:${num}`
    if (phones.has(num) || seen.has(key)) continue
    candidates.push({ key, name: `Zoom SMS +${digits}`, phone: `+${digits}`, source: 'Zoom SMS', createdAt: zoomDate(at), companyNumber: company, ownerId: (company ? holders.get(company) : undefined) ?? fallback })
  }
  const created = await createLeads(candidates, dryRun)
  return { numbers: numbers.size, candidates: candidates.length, created }
}

/** Records the company number on leads that texted in but don't have one yet. */
export async function tagLeadsFromSms(numbers: Map<string, { company: string | null }>) {
  const leads = await prisma.lead.findMany({ where: { companyNumber: null, phone: { not: null } }, select: { id: true, phone: true } })
  const byCompany = new Map<string, number[]>()
  for (const l of leads) {
    const company = numbers.get(normalizePhone(l.phone) ?? '')?.company
    if (company) byCompany.set(company, [...(byCompany.get(company) ?? []), l.id])
  }
  for (const [companyNumber, ids] of byCompany) {
    await prisma.lead.updateMany({ where: { id: { in: ids } }, data: { companyNumber } })
  }
  if (byCompany.size) await moveAdminLeadsToHolders()
}

/** Zoom report UUIDs starting with "/" or containing "//" must be encoded twice. */
const encodeUuid = (uuid: string) =>
  uuid.startsWith('/') || uuid.includes('//') ? encodeURIComponent(encodeURIComponent(uuid)) : encodeURIComponent(uuid)

/**
 * Leads from external participants of past Zoom meetings in the last `days`
 * days (or of one meeting when `meetingUuid` is given, e.g. from a webhook).
 * Needs scopes user:read:list_users:admin, report:read:list_meetings:admin and
 * report:read:list_meeting_participants:admin.
 */
export async function createLeadsFromMeetings({ days = 30, meetingUuid, hostEmail, dryRun = false }: { days?: number; meetingUuid?: string; hostEmail?: string; dryRun?: boolean } = {}) {
  const crmUsers = await prisma.user.findMany({ select: { id: true, email: true } })
  const crmByEmail = new Map(crmUsers.map((u) => [u.email.toLowerCase(), u.id]))
  const zoomUsers = await zoomList<{ id: string; email: string }>('/users', 'users', { status: 'active' })
  // Anyone on your own email domains (Zoom account users + CRM users) is internal
  const internalDomains = new Set([...zoomUsers.map((u) => u.email), ...crmUsers.map((u) => u.email)].map((e) => e.toLowerCase().split('@')[1]).filter(Boolean))

  const meetings: { uuid: string; hostEmail: string; at?: string }[] = []
  if (meetingUuid) {
    meetings.push({ uuid: meetingUuid, hostEmail: (hostEmail || '').toLowerCase() })
  } else {
    for (const u of zoomUsers) {
      for (let end = Date.now(), start = end - days * DAY; end > start; end -= 30 * DAY) {
        const list = await zoomList<{ uuid: string; start_time?: string }>(`/report/users/${encodeURIComponent(u.id)}/meetings`, 'meetings', {
          from: ymd(new Date(Math.max(start, end - 30 * DAY))),
          to: ymd(new Date(end)),
          type: 'past',
        })
        list.forEach((m) => meetings.push({ uuid: m.uuid, hostEmail: u.email.toLowerCase(), at: m.start_time }))
      }
    }
  }

  const people = new Map<string, { name: string; ownerEmail: string; at?: Date }>()
  for (const m of meetings) {
    const participants = await zoomList<{ name?: string; user_email?: string }>(`/report/meetings/${encodeUuid(m.uuid)}/participants`, 'participants').catch(() => [])
    for (const p of participants) {
      const email = p.user_email?.trim().toLowerCase()
      if (!email || !email.includes('@') || internalDomains.has(email.split('@')[1])) continue
      const at = zoomDate(m.at)
      const known = people.get(email)
      if (!known) people.set(email, { name: p.name?.trim() || email.split('@')[0], ownerEmail: m.hostEmail, at })
      else if (at && (!known.at || at < known.at)) known.at = at
    }
  }

  const [{ emails }, fallback, seen] = await Promise.all([
    existingPhonesAndEmails(),
    fallbackOwnerId(),
    alreadyImported([...people.keys()].map((e) => `zoom-meeting:${e}`)),
  ])
  const candidates: Candidate[] = []
  for (const [email, v] of people) {
    const key = `zoom-meeting:${email}`
    if (emails.has(email) || seen.has(key)) continue
    candidates.push({ key, name: v.name, email, source: 'Zoom Meeting', createdAt: v.at, ownerId: crmByEmail.get(v.ownerEmail) ?? fallback })
  }
  const created = await createLeads(candidates, dryRun)
  return { meetings: meetings.length, people: people.size, candidates: candidates.length, created }
}

/** Fetches one meeting's host email (for webhooks that only carry host_id). */
export async function zoomUserEmail(userId: string) {
  const u = await zoomGet<{ email?: string }>(`/users/${encodeURIComponent(userId)}`).catch(() => null)
  return u?.email ?? undefined
}
