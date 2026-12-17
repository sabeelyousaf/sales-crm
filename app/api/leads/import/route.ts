import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { HttpError, resolveOwnerId, visibleUserIds } from '@/lib/access'
import { LEAD_SOURCES, LEAD_STATUSES } from '@/lib/crm'
import { audit, notify } from '@/lib/audit'

const MAX_ROWS = 2000
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Row = Record<string, unknown>
const text = (v: unknown, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '')

/**
 * Bulk-create leads from rows parsed out of the CSV template.
 * Valid rows are imported; invalid rows and duplicates (same email as an
 * existing lead, or repeated in the file) are reported back with their row number.
 */
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const rows: Row[] = Array.isArray(body.rows) ? body.rows : []
  if (rows.length === 0) throw new HttpError(400, 'The file has no lead rows', 'VALIDATION_ERROR')
  if (rows.length > MAX_ROWS) throw new HttpError(400, `Import up to ${MAX_ROWS} leads at a time`, 'VALIDATION_ERROR')

  const defaultOwnerId = await resolveOwnerId(user, body.defaultOwnerId)

  // Owners a row may name: active users inside the importer's scope
  const ids = await visibleUserIds(user)
  const owners = await prisma.user.findMany({
    where: { isActive: true, ...(ids ? { id: { in: ids } } : {}) },
    select: { id: true, email: true },
  })
  const ownerByEmail = new Map(owners.map((o) => [o.email.toLowerCase(), o.id]))

  const fileEmails = rows.map((r) => text(r.email).toLowerCase()).filter(Boolean)
  const existing = fileEmails.length
    ? await prisma.lead.findMany({ where: { email: { in: fileEmails, mode: 'insensitive' } }, select: { email: true } })
    : []
  const seen = new Set(existing.map((l) => l.email!.toLowerCase()))

  const sourceByLower = new Map(LEAD_SOURCES.map((s) => [s.toLowerCase(), s]))
  const statusByLower = new Map(LEAD_STATUSES.filter((s) => s !== 'Converted').map((s) => [s.toLowerCase(), s]))

  const errors: { row: number; message: string }[] = []
  const skipped: { row: number; message: string }[] = []
  const data: {
    name: string
    company: string | null
    email: string | null
    phone: string | null
    source: string | null
    status: string
    estimatedValue: number | null
    ownerId: number
  }[] = []

  rows.forEach((r, i) => {
    const rowNo = Number(r.__row) || i + 2 // row 1 is the header in the file
    const name = text(r.name)
    if (!name) return errors.push({ row: rowNo, message: 'Name is required' })

    const email = text(r.email).toLowerCase()
    if (email && !EMAIL_RE.test(email)) return errors.push({ row: rowNo, message: `"${email}" is not a valid email` })
    if (email && seen.has(email)) return skipped.push({ row: rowNo, message: `A lead with ${email} already exists` })

    const statusRaw = text(r.status)
    const status = statusRaw ? statusByLower.get(statusRaw.toLowerCase()) : 'New'
    if (!status) return errors.push({ row: rowNo, message: `Unknown status "${statusRaw}"` })

    const valueRaw = text(r.estimatedValue).replace(/[$,\s]/g, '')
    const estimatedValue = valueRaw ? Number(valueRaw) : null
    if (estimatedValue !== null && (!Number.isFinite(estimatedValue) || estimatedValue < 0)) {
      return errors.push({ row: rowNo, message: `Estimated value "${text(r.estimatedValue)}" is not a number` })
    }

    const ownerEmail = text(r.ownerEmail).toLowerCase()
    const ownerId = ownerEmail ? ownerByEmail.get(ownerEmail) : defaultOwnerId
    if (!ownerId) return errors.push({ row: rowNo, message: `Owner ${ownerEmail} is not an active member of your team` })

    const sourceRaw = text(r.source)
    if (email) seen.add(email)
    data.push({
      name,
      company: text(r.company) || null,
      email: email || null,
      phone: text(r.phone, 50) || null,
      source: sourceRaw ? (sourceByLower.get(sourceRaw.toLowerCase()) ?? 'Other') : null,
      status,
      estimatedValue,
      ownerId,
    })
  })

  if (data.length) {
    await prisma.lead.createMany({ data })
    await audit(user, 'create', 'Lead', null, `Imported ${data.length} lead(s) from a file`)
    const perOwner = new Map<number, number>()
    for (const d of data) if (d.ownerId !== user.id) perOwner.set(d.ownerId, (perOwner.get(d.ownerId) ?? 0) + 1)
    for (const [ownerId, n] of perOwner) {
      await notify(ownerId, 'lead_assigned', `${n} imported lead${n === 1 ? ' was' : 's were'} assigned to you`, '/leads')
    }
  }

  return okJson(request, { created: data.length, skipped, errors }, { message: `${data.length} lead(s) imported` })
})
