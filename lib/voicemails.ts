/** Voicemails received through the Zoom webhook, kept in ZoomRecord (kind "voicemail"). */
import { prisma } from './db'
import type { Voicemail } from './zoom-notify'

export async function saveVoicemail(vm: Voicemail) {
  if (!vm.id) return
  const happenedAt = vm.date_time ? new Date(vm.date_time) : new Date()
  const row = { happenedAt, data: vm as object }
  await prisma.zoomRecord.upsert({
    where: { kind_zoomId: { kind: 'voicemail', zoomId: String(vm.id) } },
    update: row,
    create: { kind: 'voicemail', zoomId: String(vm.id), ...row },
  })
}

/** Voicemails left by any of these numbers (last 10 digits), newest first. */
export async function voicemailsFor(phones: string[]) {
  if (!phones.length) return []
  const rows = await prisma.$queryRaw<{ id: string; at: Date | null; data: Voicemail }[]>`
    SELECT "zoomId" AS id, "happenedAt" AS at, "data" FROM "ZoomRecord"
    WHERE "kind" = 'voicemail'
      AND right(regexp_replace(COALESCE("data"->>'caller_number', ''), '[^0-9]', '', 'g'), 10) = ANY(${phones})
    ORDER BY "happenedAt" DESC LIMIT 20`
  // The download link stays on the server
  return rows.map((r) => ({ id: r.id, at: r.at, duration: Number(r.data.duration) || 0, from: r.data.caller_number ?? '' }))
}
