import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, parseId } from '@/lib/api-handler'
import { HttpError, canAccessOwner } from '@/lib/access'
import { digitsOf } from '@/lib/numbers'

const DAY = 86_400_000
const ANSWERED = Prisma.sql`lower(coalesce(result, '')) IN ('connected', 'answered')`

/** Start (UTC) of the day, week (Monday) or month holding `d`, like Postgres date_trunc. */
function bucketStart(d: Date, unit: 'day' | 'week' | 'month') {
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), unit === 'month' ? 1 : d.getUTCDate()))
  if (unit === 'week') out.setUTCDate(out.getUTCDate() - ((out.getUTCDay() + 6) % 7))
  return out
}

/** Every bucket key from `since` to now, so quiet days show as zero. */
function bucketKeys(since: Date, unit: 'day' | 'week' | 'month') {
  const keys: string[] = []
  for (const d = bucketStart(since, unit); d <= new Date(); ) {
    keys.push(d.toISOString().slice(0, 10))
    if (unit === 'month') d.setUTCMonth(d.getUTCMonth() + 1)
    else d.setUTCDate(d.getUTCDate() + (unit === 'week' ? 7 : 1))
  }
  return keys
}

/**
 * Lead and call figures for one team member's charts.
 * Filters: days, number (one of the numbers they hold), source (leads only).
 * A call is theirs when it is on a number they hold or Zoom matched it to them.
 */
export const GET = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  if (!(await canAccessOwner(user, id))) throw new HttpError(403, 'You can only view your own team', 'FORBIDDEN')

  const sp = new URL(request.url).searchParams
  const days = [7, 30, 90, 365].includes(Number(sp.get('days'))) ? Number(sp.get('days')) : 30
  const unit = days <= 30 ? 'day' : days <= 90 ? 'week' : 'month'
  const since = new Date(Date.now() - days * DAY)

  const held = (
    await prisma.phoneNumber.findMany({
      where: { OR: [{ userId: id }, { managerId: id, userId: null }] },
      select: { number: true },
      orderBy: { number: 'asc' },
    })
  ).map((n) => n.number)
  const number = held.includes(digitsOf(sp.get('number'))) ? digitsOf(sp.get('number')) : ''
  const source = sp.get('source') || ''

  const allSources = await prisma.lead.groupBy({ by: ['source'], where: { ownerId: id } })

  // Leads
  const leadWhere = Prisma.join(
    [
      Prisma.sql`"ownerId" = ${id}`,
      Prisma.sql`"createdAt" >= ${since}`,
      ...(number ? [Prisma.sql`"companyNumber" = ${number}`] : []),
      ...(source ? [Prisma.sql`coalesce(source, 'Unknown') = ${source}`] : []),
    ],
    ' AND ',
  )

  // Calls: compare the company side of each call by its digits
  const companyNumber = Prisma.sql`regexp_replace(coalesce(CASE WHEN direction = 'outbound' THEN "fromNumber" ELSE "toNumber" END, ''), '[^0-9]', '', 'g')`
  const mine = number
    ? Prisma.sql`${companyNumber} = ${number}`
    : held.length
      ? Prisma.sql`("userId" = ${id} OR ${companyNumber} IN (${Prisma.join(held)}))`
      : Prisma.sql`"userId" = ${id}`
  const callWhere = Prisma.sql`"startedAt" >= ${since} AND ${mine}`

  const [leadSeries, bySource, byNumber, callSeries, byResult, callTotals] = await Promise.all([
    prisma.$queryRaw<{ key: string; count: number }[]>`
      SELECT to_char(date_trunc(${unit}, "createdAt"), 'YYYY-MM-DD') AS key, count(*)::int AS count
      FROM "Lead" WHERE ${leadWhere} GROUP BY 1`,
    prisma.$queryRaw<{ label: string; count: number }[]>`
      SELECT coalesce(source, 'Unknown') AS label, count(*)::int AS count
      FROM "Lead" WHERE ${leadWhere} GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ label: string | null; count: number }[]>`
      SELECT "companyNumber" AS label, count(*)::int AS count
      FROM "Lead" WHERE ${leadWhere} GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ key: string; inbound: number; outbound: number }[]>`
      SELECT to_char(date_trunc(${unit}, "startedAt"), 'YYYY-MM-DD') AS key,
        count(*) FILTER (WHERE direction = 'inbound')::int AS inbound,
        count(*) FILTER (WHERE direction = 'outbound')::int AS outbound
      FROM "Call" WHERE ${callWhere} GROUP BY 1`,
    prisma.$queryRaw<{ label: string; count: number }[]>`
      SELECT coalesce(nullif(lower(replace(result, '_', ' ')), ''), 'unknown') AS label, count(*)::int AS count
      FROM "Call" WHERE ${callWhere} GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ total: number; answered: number; missed: number; seconds: number }[]>`
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE ${ANSWERED})::int AS answered,
        count(*) FILTER (WHERE direction = 'inbound' AND NOT ${ANSWERED})::int AS missed,
        coalesce(sum(duration) FILTER (WHERE ${ANSWERED}), 0)::float AS seconds
      FROM "Call" WHERE ${callWhere}`,
  ])

  const leadsAt = new Map(leadSeries.map((r) => [r.key, r.count]))
  const callsAt = new Map(callSeries.map((r) => [r.key, r]))
  const keys = bucketKeys(since, unit)

  return okJson(request, {
    days,
    unit,
    numbers: held,
    sources: allSources.map((s) => s.source ?? 'Unknown').sort(),
    totals: { leads: leadSeries.reduce((t, r) => t + r.count, 0), ...callTotals[0] },
    leadsOverTime: keys.map((key) => ({ key, leads: leadsAt.get(key) ?? 0 })),
    callsOverTime: keys.map((key) => ({ key, inbound: callsAt.get(key)?.inbound ?? 0, outbound: callsAt.get(key)?.outbound ?? 0 })),
    leadsBySource: bySource,
    leadsByNumber: byNumber.map((r) => ({ label: r.label ? `+${r.label}` : 'No number', count: r.count })),
    callsByResult: byResult.map((r) => ({ label: r.label.charAt(0).toUpperCase() + r.label.slice(1), count: r.count })),
  })
})
