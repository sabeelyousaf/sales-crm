import { createHmac, timingSafeEqual } from 'crypto'
import { after, NextResponse } from 'next/server'
import { syncZoomCalls } from '@/lib/calls'
import { saveVoicemail } from '@/lib/voicemails'
import { notifyIncomingSms, notifyMissedCall, notifySmsFailed, notifyVoicemail } from '@/lib/zoom-notify'
import { createLeadsFromCalls, createLeadsFromMeetings, createLeadsFromSms, zoomUserEmail } from '@/lib/zoom-leads'

export const maxDuration = 300

/**
 * Zoom event webhook (Zoom Marketplace > your app > Feature > Event Subscriptions).
 * Endpoint URL: https://<your-domain>/api/zoom/webhook
 * Events: Phone "Call log completed" (caller/callee), "Callee missed a call", "Voicemail received",
 * "SMS received", "SMS sent failed" and Meeting "End Meeting".
 * Every request is checked against ZOOM_WEBHOOK_SECRET_TOKEN.
 */
const sign = (secret: string, message: string) => createHmac('sha256', secret).update(message).digest('hex')

function validSignature(secret: string, timestamp: string | null, signature: string | null, body: string) {
  if (!timestamp || !signature) return false
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false // older than 5 minutes: replay
  const expected = Buffer.from(`v0=${sign(secret, `v0:${timestamp}:${body}`)}`)
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

export async function POST(request: Request) {
  const secret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN
  if (!secret) return NextResponse.json({ message: 'Zoom webhook is not configured' }, { status: 503 })

  const body = await request.text()
  let event: { event?: string; payload?: any }
  try {
    event = JSON.parse(body)
  } catch {
    return NextResponse.json({ message: 'Invalid JSON' }, { status: 400 })
  }

  // Zoom's URL check when you save the endpoint: echo the token, signed
  if (event.event === 'endpoint.url_validation' && typeof event.payload?.plainToken === 'string') {
    const plainToken = event.payload.plainToken
    return NextResponse.json({ plainToken, encryptedToken: sign(secret, plainToken) })
  }

  if (!validSignature(secret, request.headers.get('x-zm-request-timestamp'), request.headers.get('x-zm-signature'), body)) {
    return NextResponse.json({ message: 'Invalid signature' }, { status: 401 })
  }

  const name = event.event || ''
  const object = event.payload?.object ?? {}

  // Answer Zoom straight away (it expects a reply within 3 seconds); work runs after
  if (name.startsWith('phone.') && /call_log_completed|_ended$/.test(name)) {
    after(async () => {
      try {
        await syncZoomCalls(1)
        await createLeadsFromCalls()
      } catch (err) {
        console.error('[zoom webhook] phone sync failed', err)
      }
    })
  } else if (name === 'phone.callee_missed') {
    after(async () => {
      try {
        await notifyMissedCall(object)
        await syncZoomCalls(1)
      } catch (err) {
        console.error('[zoom webhook] missed call failed', err)
      }
    })
  } else if (name === 'phone.voicemail_received') {
    after(async () => {
      try {
        await saveVoicemail(object)
        await notifyVoicemail(object)
      } catch (err) {
        console.error('[zoom webhook] voicemail failed', err)
      }
    })
  } else if (name === 'phone.sms_sent_failed') {
    after(async () => {
      try {
        await notifySmsFailed(object)
      } catch (err) {
        console.error('[zoom webhook] failed sms notice failed', err)
      }
    })
  } else if (name.startsWith('phone.sms_') && /received/.test(name)) {
    after(async () => {
      try {
        await notifyIncomingSms(object, () => createLeadsFromSms({ days: 1 }))
        await createLeadsFromSms({ days: 1 })
      } catch (err) {
        console.error('[zoom webhook] sms import failed', err)
      }
    })
  } else if (name === 'meeting.ended' && object.uuid) {
    after(async () => {
      try {
        const hostEmail = object.host_id ? await zoomUserEmail(String(object.host_id)) : undefined
        await createLeadsFromMeetings({ meetingUuid: String(object.uuid), hostEmail })
      } catch (err) {
        // Zoom's meeting report can lag a few minutes; the daily job picks it up
        console.error('[zoom webhook] meeting import failed', err)
      }
    })
  }
  return NextResponse.json({ received: true })
}
