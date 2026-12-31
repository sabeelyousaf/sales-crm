import { after } from 'next/server'
import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { assertEntityAccess } from '@/lib/entities'
import { callSelect, lastZoomSync, phonesFor, syncZoomCallsIfStale } from '@/lib/calls'
import { normalizePhone } from '@/lib/phone'
import { isZoomConfigured } from '@/lib/zoom'
import { voicemailsFor } from '@/lib/voicemails'

/** Calls with a lead / contact / deal, matched by its phone number. */
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams
  const kind = (['lead', 'contact', 'deal'] as const).find((k) => sp.get(`${k}Id`))
  if (!kind) throw new HttpError(400, 'leadId, contactId or dealId is required', 'VALIDATION_ERROR')
  const id = Number(sp.get(`${kind}Id`))
  if (!Number.isInteger(id)) throw new HttpError(400, `Invalid ${kind}Id`, 'VALIDATION_ERROR')
  await assertEntityAccess(user, kind, id)

  // Pull new calls from Zoom after responding, so the page never waits on Zoom
  after(() => syncZoomCallsIfStale())
  const phones = await phonesFor(kind, id)
  const items = phones.length
    ? await prisma.call.findMany({
        where: { externalNumber: { in: phones } },
        select: callSelect,
        orderBy: { startedAt: 'desc' },
        take: 50,
      })
    : []
  return okJson(request, { items, voicemails: await voicemailsFor(phones), hasPhone: phones.length > 0, zoomConfigured: isZoomConfigured(), lastSyncAt: await lastZoomSync() })
})

/** Logs a call reported by the embedded Zoom phone (zp-call-log-completed-event). */
export const POST = route(async ({ request, user }) => {
  const b = await readBody(request)
  const zoomCallId = String(b.callId || b.callLogId || '').slice(0, 120)
  if (!zoomCallId) throw new HttpError(400, 'callId is required', 'VALIDATION_ERROR')
  const direction = b.direction === 'inbound' ? 'inbound' : 'outbound'
  const caller = b.caller ?? {}
  const callee = b.callee ?? {}
  const fromNumber = String(caller.number ?? caller.phoneNumber ?? '').slice(0, 40) || null
  const toNumber = String(callee.number ?? callee.phoneNumber ?? '').slice(0, 40) || null
  const started = b.dateTime ? new Date(b.dateTime) : new Date()
  const data = {
    direction,
    result: b.result ? String(b.result).slice(0, 60) : null,
    fromNumber,
    fromName: caller.name ? String(caller.name).slice(0, 120) : null,
    toNumber,
    toName: callee.name ? String(callee.name).slice(0, 120) : null,
    externalNumber: normalizePhone(direction === 'outbound' ? toNumber : fromNumber),
    startedAt: Number.isNaN(started.getTime()) ? new Date() : started,
    duration: Math.max(0, Math.round(Number(b.duration) || 0)),
    userId: user.id,
  }
  const call = await prisma.call.upsert({
    where: { zoomCallId },
    update: { userId: user.id },
    create: { zoomCallId, ...data, source: 'zoom_embed' },
    select: callSelect,
  })
  return okJson(request, call, { statusCode: 201 })
})
