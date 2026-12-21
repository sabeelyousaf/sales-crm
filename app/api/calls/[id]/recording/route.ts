import { prisma } from '@/lib/db'
import { route, parseId } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { assertCallAccess } from '@/lib/calls'
import { zoomDownload } from '@/lib/zoom'

/** Streams a call's Zoom recording to an authorized user. */
export const GET = route<{ id: string }>(async ({ user, params }) => {
  const call = await prisma.call.findUnique({
    where: { id: parseId(params.id) },
    select: { userId: true, externalNumber: true, recordingUrl: true },
  })
  if (!call) throw new HttpError(404, 'Call not found', 'NOT_FOUND')
  await assertCallAccess(user, call)
  if (!call.recordingUrl) throw new HttpError(404, 'This call has no recording', 'NOT_FOUND')

  const res = await zoomDownload(call.recordingUrl)
  if (!res.ok || !res.body) throw new HttpError(502, `Could not download the recording (${res.status})`, 'ZOOM_API_ERROR')
  return new Response(res.body, {
    headers: {
      'Content-Type': res.headers.get('content-type') || 'audio/mpeg',
      ...(res.headers.get('content-length') ? { 'Content-Length': res.headers.get('content-length')! } : {}),
      'Cache-Control': 'private, no-store',
    },
  })
})
