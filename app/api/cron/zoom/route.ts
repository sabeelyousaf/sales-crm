import { failJson, okJson } from '@/lib/api-response'
import { isZoomConfigured } from '@/lib/zoom'
import { runZoomImport } from '@/lib/zoom-import'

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
  return okJson(request, await runZoomImport({ days: 3 }))
}
