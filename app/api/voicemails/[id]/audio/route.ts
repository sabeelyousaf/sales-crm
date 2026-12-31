import { prisma } from '@/lib/db'
import { route } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { assertCallAccess } from '@/lib/calls'
import { normalizePhone } from '@/lib/phone'
import { zoomDownload } from '@/lib/zoom'
import type { Voicemail } from '@/lib/zoom-notify'

/** Streams a voicemail from Zoom to a user who can see the caller. */
export const GET = route<{ id: string }>(async ({ user, params }) => {
  const row = await prisma.zoomRecord.findUnique({ where: { kind_zoomId: { kind: 'voicemail', zoomId: params.id } } })
  const vm = row?.data as Voicemail | undefined
  if (!vm?.download_url) throw new HttpError(404, 'Voicemail not found', 'NOT_FOUND')
  await assertCallAccess(user, { userId: null, externalNumber: normalizePhone(vm.caller_number) })

  const res = await zoomDownload(vm.download_url)
  if (!res.ok || !res.body) throw new HttpError(502, `Could not download the voicemail (${res.status})`, 'ZOOM_API_ERROR')
  return new Response(res.body, {
    headers: { 'Content-Type': res.headers.get('content-type') || 'audio/mpeg', 'Cache-Control': 'private, no-store' },
  })
})
