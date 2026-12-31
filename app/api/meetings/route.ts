import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, requiredStr, optDate } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { resolveLinks } from '@/lib/entities'
import { audit } from '@/lib/audit'
import { zoomPost } from '@/lib/zoom'

/**
 * Schedules a Zoom meeting hosted by the signed-in user (matched to Zoom by
 * email) and saves it on the record as a Meeting task with the join link.
 * Scope: meeting:write:meeting:admin.
 */
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const links = await resolveLinks(user, body)
  if (!Object.keys(links).length) throw new HttpError(400, 'leadId, contactId or dealId is required', 'VALIDATION_ERROR')
  const topic = requiredStr(body.topic, 'Topic').slice(0, 200)
  const start = optDate(body.startTime, 'Start time')
  if (!start || start.getTime() < Date.now()) throw new HttpError(400, 'Choose a start time in the future', 'VALIDATION_ERROR')
  const duration = Math.round(Number(body.duration))
  if (!(duration >= 5 && duration <= 480)) throw new HttpError(400, 'Duration must be 5 to 480 minutes', 'VALIDATION_ERROR')

  let meeting: { join_url: string }
  try {
    meeting = await zoomPost(`/users/${encodeURIComponent(user.email)}/meetings`, {
      topic,
      type: 2,
      start_time: start.toISOString().replace(/\.\d{3}Z$/, 'Z'),
      duration,
      timezone: 'UTC',
    })
  } catch (err) {
    if (err instanceof Error && /user (does not|not) exist/i.test(err.message)) {
      throw new HttpError(400, `${user.email} is not a user in your Zoom account, so Zoom cannot host the meeting.`, 'ZOOM_NO_USER')
    }
    throw err
  }

  await prisma.task.create({
    data: {
      title: `Zoom meeting: ${topic}`,
      description: `Join link: ${meeting.join_url}\nStarts: ${start.toUTCString()} (${duration} min)`,
      type: 'Meeting',
      priority: 'medium',
      dueDate: start,
      assigneeId: user.id,
      createdById: user.id,
      ...links,
    },
  })
  const [[key, id]] = Object.entries(links)
  await audit(user, 'meeting', key.replace('Id', ''), id, `Scheduled Zoom meeting "${topic}"`)
  return okJson(request, { joinUrl: meeting.join_url }, { statusCode: 201 })
})
