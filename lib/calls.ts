import { prisma } from './db'
import type { SessionUser } from './auth'
import { HttpError, ownerScope, visibleUserIds } from './access'
import { normalizePhone } from './phone'
import { isZoomConfigured, zoomList } from './zoom'

const LAST_SYNC_KEY = 'zoom_calls_last_sync'
const DAY = 86_400_000
const ymd = (d: Date) => d.toISOString().slice(0, 10)

export const callSelect = {
  id: true,
  direction: true,
  result: true,
  fromNumber: true,
  fromName: true,
  toNumber: true,
  toName: true,
  startedAt: true,
  duration: true,
  recordingId: true,
  source: true,
  user: { select: { id: true, displayName: true, email: true } },
} as const

type ZoomHistory = Record<string, any>
type ZoomRecording = Record<string, any>

/** Pulls call history + recordings for the last `days` days into the Call table. */
export async function syncZoomCalls(days = 30) {
  if (!isZoomConfigured()) throw new HttpError(503, 'Zoom is not configured', 'ZOOM_NOT_CONFIGURED')
  const users = await prisma.user.findMany({ select: { id: true, email: true } })
  const userByEmail = new Map(users.map((u) => [u.email.toLowerCase(), u.id]))

  let fetched = 0
  let saved = 0
  let recordings = 0
  // Zoom limits a query to one month, so walk the range in 30-day windows
  for (let end = Date.now(), start = end - days * DAY; end > start; end -= 30 * DAY) {
    const from = ymd(new Date(Math.max(start, end - 30 * DAY)))
    const to = ymd(new Date(end))
    const [history, recs] = await Promise.all([
      zoomList<ZoomHistory>('/phone/call_history', 'call_logs', { from, to }),
      zoomList<ZoomRecording>('/phone/recordings', 'recordings', { from, to }).catch(() => [] as ZoomRecording[]),
    ])
    fetched += history.length
    const recByCall = new Map(recs.map((r) => [r.call_id || r.call_history_id, r]))

    const rows = []
    for (const h of history) {
      const zoomCallId = String(h.call_id || h.id || '')
      if (!zoomCallId || !h.start_time) continue
      const outbound = h.direction === 'outbound'
      const fromNumber = h.caller_did_number || h.caller_ext_number || null
      const toNumber = h.callee_did_number || h.callee_ext_number || null
      const internal = h.connect_type === 'internal'
      const rec = recByCall.get(h.call_id) || recByCall.get(h.id)
      if (rec) recordings++
      rows.push({
        zoomCallId,
        direction: outbound ? 'outbound' : h.direction === 'inbound' ? 'inbound' : String(h.direction || 'unknown'),
        result: h.call_result || null,
        fromNumber,
        fromName: h.caller_name || null,
        toNumber,
        toName: h.callee_name || null,
        externalNumber: internal ? null : normalizePhone(outbound ? toNumber : fromNumber),
        startedAt: new Date(h.start_time),
        duration: Number(h.duration) || 0,
        recordingId: rec?.id ?? null,
        recordingUrl: rec?.download_url ?? null,
        userId: outbound && h.caller_email ? (userByEmail.get(String(h.caller_email).toLowerCase()) ?? null) : null,
        source: 'zoom_sync',
      })
    }

    // New calls go in with one bulk insert per 500; calls already stored are
    // only touched when Zoom has added something (a recording, a result, a user)
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500)
      const existing = await prisma.call.findMany({
        where: { zoomCallId: { in: chunk.map((r) => r.zoomCallId) } },
        select: { id: true, zoomCallId: true, recordingId: true, result: true, duration: true, userId: true },
      })
      const byId = new Map(existing.map((e) => [e.zoomCallId, e]))
      const fresh = chunk.filter((r) => !byId.has(r.zoomCallId))
      if (fresh.length) saved += (await prisma.call.createMany({ data: fresh, skipDuplicates: true })).count
      for (const r of chunk) {
        const e = byId.get(r.zoomCallId)
        if (!e) continue
        const changes = {
          ...(r.recordingId && r.recordingId !== e.recordingId ? { recordingId: r.recordingId, recordingUrl: r.recordingUrl } : {}),
          ...(r.result && r.result !== e.result ? { result: r.result } : {}),
          ...(r.duration !== e.duration ? { duration: r.duration } : {}),
          ...(r.userId && !e.userId ? { userId: r.userId } : {}),
        }
        if (Object.keys(changes).length) {
          await prisma.call.update({ where: { id: e.id }, data: changes })
          saved++
        }
      }
    }
  }
  await markSynced()
  return { fetched, saved, recordings }
}

function markSynced() {
  const value = new Date().toISOString()
  return prisma.appSetting.upsert({ where: { key: LAST_SYNC_KEY }, update: { value }, create: { key: LAST_SYNC_KEY, value } })
}

export async function lastZoomSync(): Promise<Date | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: LAST_SYNC_KEY } })
  return row ? new Date(row.value) : null
}

/** Syncs only when the last sync is older than `maxAgeMs`; never throws. */
export async function syncZoomCallsIfStale(maxAgeMs = 10 * 60_000) {
  if (!isZoomConfigured()) return
  try {
    const last = await lastZoomSync()
    if (last && Date.now() - last.getTime() < maxAgeMs) return
    // Claim this run first so parallel requests don't start a second sync
    await markSynced()
    // First run looks back 90 days; later runs only need the last few days
    try {
      await syncZoomCalls(last ? 3 : 90)
    } catch (err) {
      // Release the claim so the next request retries instead of waiting out maxAgeMs
      const value = last?.toISOString()
      await (value
        ? prisma.appSetting.update({ where: { key: LAST_SYNC_KEY }, data: { value } })
        : prisma.appSetting.delete({ where: { key: LAST_SYNC_KEY } })
      ).catch(() => {})
      throw err
    }
  } catch (err) {
    console.error('Zoom call sync failed:', err)
  }
}

/** Normalized phone numbers of a lead / contact / deal (deal → its contact). */
export async function phonesFor(kind: 'lead' | 'contact' | 'deal', id: number): Promise<string[]> {
  const raw =
    kind === 'lead'
      ? [(await prisma.lead.findUnique({ where: { id }, select: { phone: true } }))?.phone]
      : kind === 'contact'
        ? [(await prisma.contact.findUnique({ where: { id }, select: { phone: true } }))?.phone]
        : [(await prisma.deal.findUnique({ where: { id }, select: { contact: { select: { phone: true } } } }))?.contact?.phone]
  return [...new Set(raw.map(normalizePhone).filter((p): p is string => Boolean(p)))]
}

/** A user may open a call if it is theirs/their team's, or it matches a lead/contact they can see. */
export async function assertCallAccess(user: SessionUser, call: { userId: number | null; externalNumber: string | null }) {
  const ids = await visibleUserIds(user)
  if (ids === null) return
  if (call.userId && ids.includes(call.userId)) return
  if (call.externalNumber) {
    const scope = await ownerScope(user)
    const [leads, contacts] = await Promise.all([
      prisma.lead.findMany({ where: { ...scope, phone: { not: null } }, select: { phone: true } }),
      prisma.contact.findMany({ where: { ...scope, phone: { not: null } }, select: { phone: true } }),
    ])
    if ([...leads, ...contacts].some((r) => normalizePhone(r.phone) === call.externalNumber)) return
  }
  throw new HttpError(403, 'You do not have access to this call', 'FORBIDDEN')
}
