import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { syncZoomCalls } from '@/lib/calls'

/** Pulls Zoom Phone call history + recordings now (admins and managers). */
export const POST = route(async ({ request }) => {
  const body: Record<string, any> = await readBody(request).catch(() => ({}))
  const days = Math.min(365, Math.max(1, Number(body.days) || 30))
  return okJson(request, { days, ...(await syncZoomCalls(days)) })
}, ['ADMIN', 'SALES_MANAGER'])
