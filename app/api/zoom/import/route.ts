import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'
import { audit } from '@/lib/audit'
import { runZoomImport } from '@/lib/zoom-import'

export const maxDuration = 300

/** Pulls Zoom calls + meetings now and creates leads (admins and managers). `{ dryRun: true }` only counts. */
export const POST = route(async ({ request, user }) => {
  const body: Record<string, any> = await request.json().catch(() => ({}))
  const result = await runZoomImport({ days: Math.min(90, Math.max(1, Number(body.days) || 30)), dryRun: Boolean(body.dryRun) })
  const created = result.calls.created + (result.sms.created ?? 0) + (result.meetings.created ?? 0)
  if (!body.dryRun && created) await audit(user, 'import', 'lead', null, `Imported ${created} lead(s) from Zoom`)
  return okJson(request, result)
}, ['ADMIN', 'SALES_MANAGER'])
