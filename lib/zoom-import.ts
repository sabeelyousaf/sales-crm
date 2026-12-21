import { syncZoomCalls } from './calls'
import { createLeadsFromCalls, createLeadsFromMeetings } from './zoom-leads'

/**
 * Full Zoom pull: call history (+ recordings), leads from connected calls, and
 * leads from meeting participants. Meetings fail softly (e.g. missing scopes)
 * so calls still import.
 */
export async function runZoomImport({ days = 3, dryRun = false } = {}) {
  const sync = dryRun ? null : await syncZoomCalls(days)
  const calls = await createLeadsFromCalls({ dryRun })
  let meetings: Awaited<ReturnType<typeof createLeadsFromMeetings>> | { error: string; created?: number }
  try {
    meetings = await createLeadsFromMeetings({ days, dryRun })
  } catch (err) {
    meetings = { error: err instanceof Error ? err.message : String(err) }
  }
  return { days, dryRun, sync, calls, meetings }
}
