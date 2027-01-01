import { failJson, okJson } from '@/lib/api-response'
import { prisma } from '@/lib/db'
import { isZoomConfigured, zoomGet } from '@/lib/zoom'
import { archiveZoom } from '@/lib/zoom-archive'
import { runZoomImport } from '@/lib/zoom-import'
import { keepLoginsAlive } from '@/lib/zoom-oauth'

export const maxDuration = 300

/**
 * Daily job (see vercel.json): pulls the last 3 days of Zoom calls and meetings
 * and creates leads, catching anything the webhook missed.
 * When CRON_SECRET is set the caller must send `Authorization: Bearer <secret>`.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return failJson(request, 401, 'Unauthorized', { code: 'UNAUTHENTICATED' })
  }
  if (!isZoomConfigured()) return okJson(request, { skipped: 'Zoom is not configured' })
  const started = Date.now()
  await keepLoginsAlive().catch((err) => console.error('[zoom cron] logins not renewed', err))
  const imported = await runZoomImport({ days: 3 })
  const archive = await archiveZoom(
    { get: zoomGet, query: (sql, ...params) => prisma.$queryRawUnsafe(sql, ...params), log: console.log, stop: () => Date.now() - started > 240_000 },
    { days: 3 },
  ).catch((err) => {
    console.error('[zoom cron] archive failed', err)
    return { error: err instanceof Error ? err.message : String(err) }
  })
  return okJson(request, { ...imported, archive })
}
