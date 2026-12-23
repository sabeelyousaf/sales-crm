import { syncZoomCalls } from './calls'
import { syncZoomNumbers, tagLeadsFromCalls } from './numbers'
import { createLeadsFromCalls, createLeadsFromMeetings, createLeadsFromSms } from './zoom-leads'

/**
 * Full Zoom pull: call history (+ recordings), leads from connected calls, and
 * leads from meeting participants. Meetings fail softly (e.g. missing scopes)
 * so calls still import.
 */
export async function runZoomImport({ days = 3, dryRun = false } = {}) {
  const sync = dryRun ? null : await syncZoomCalls(days)
  if (!dryRun) {
    await syncZoomNumbers().catch((err) => console.error('[zoom import] number sync failed', err))
    await tagLeadsFromCalls()
  }
  const calls = await createLeadsFromCalls({ dryRun })
  let sms: Awaited<ReturnType<typeof createLeadsFromSms>> | { error: string; created?: number }
  try {
    sms = await createLeadsFromSms({ days, dryRun })
  } catch (err) {
    sms = { error: err instanceof Error ? err.message : String(err) }
  }
  let meetings: Awaited<ReturnType<typeof createLeadsFromMeetings>> | { error: string; created?: number }
  try {
    meetings = await createLeadsFromMeetings({ days, dryRun })
  } catch (err) {
    meetings = { error: err instanceof Error ? err.message : String(err) }
  }
  return { days, dryRun, sync, calls, sms, meetings }
}
