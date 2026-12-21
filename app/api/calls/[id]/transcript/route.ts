import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, parseId } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { assertCallAccess } from '@/lib/calls'
import { normalizePhone } from '@/lib/phone'
import { zoomGet } from '@/lib/zoom'

type Segment = { ts?: string; end_ts?: string; text?: string; username?: string }

/** "00:01:02.345" → 62.345 seconds */
function seconds(ts?: string) {
  if (!ts) return 0
  return ts.split(':').reduce((acc, part) => acc * 60 + (Number(part) || 0), 0)
}

/** Zoom's transcript of a call recording, as speaker-labelled lines. */
export const GET = route<{ id: string }>(async ({ request, user, params }) => {
  const call = await prisma.call.findUnique({
    where: { id: parseId(params.id) },
    select: { userId: true, externalNumber: true, recordingId: true, direction: true, fromName: true, toName: true, user: { select: { displayName: true, email: true } } },
  })
  if (!call) throw new HttpError(404, 'Call not found', 'NOT_FOUND')
  await assertCallAccess(user, call)
  if (!call.recordingId) throw new HttpError(404, 'This call has no recording', 'NOT_FOUND')

  let data: { timeline?: Segment[] }
  try {
    data = await zoomGet(`/phone/recording_transcript/download/${encodeURIComponent(call.recordingId)}`)
  } catch {
    // Zoom answers 400 "Unable to transcribe" for short, silent or untranscribed calls
    throw new HttpError(404, 'Zoom has no transcript for this call', 'NOT_FOUND')
  }

  const outbound = call.direction === 'outbound'
  const repName = call.user?.displayName || (outbound ? call.fromName : call.toName) || 'Rep'
  const customerName = (outbound ? call.toName : call.fromName) || 'Customer'
  const segments = (data.timeline ?? [])
    .filter((s) => s.text?.trim())
    .map((s) => {
      // Zoom labels speakers by phone number or name; the customer is the external number
      const isCustomer = Boolean(call.externalNumber) && normalizePhone(s.username) === call.externalNumber
      const label = isCustomer ? customerName : /^[+\d\s()-]+$/.test(s.username || '') || !s.username ? repName : s.username
      return { start: seconds(s.ts), end: seconds(s.end_ts), speaker: label, customer: isCustomer, text: s.text!.trim() }
    })
  return okJson(request, { segments })
})
