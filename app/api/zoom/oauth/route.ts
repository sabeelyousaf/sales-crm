import { randomBytes } from 'node:crypto'
import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { audit } from '@/lib/audit'
import { createZoomState } from '@/lib/auth'
import { assertChatNumber } from '@/lib/chats'
import { formatPhone } from '@/lib/phone'
import { authorizeUrl, disconnectLogin, isZoomOauthConfigured } from '@/lib/zoom-oauth'
import { zoomNumbers } from '@/lib/zoom-sms'

/** Starts connecting the Zoom login behind a number: `{ number, page }`. Returns Zoom's sign-in address. */
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const number = await assertChatNumber(user, body.number)
  if (!isZoomOauthConfigured()) throw new HttpError(503, 'The Zoom sign-in app is not set up yet', 'ZOOM_NOT_CONFIGURED')
  const nonce = randomBytes(16).toString('hex')
  const state = createZoomState({ uid: user.id, number, nonce, page: body.page === 'numbers' ? 'numbers' : 'chats' })
  const { origin } = new URL(request.url)
  const res = okJson(request, { url: authorizeUrl(state, `${origin}/api/zoom/oauth/callback`) })
  // Ties the sign-in to this browser, so a link made by someone else cannot finish it
  res.cookies.set('zoom_oauth', nonce, { httpOnly: true, sameSite: 'lax', secure: origin.startsWith('https:'), path: '/api/zoom/oauth', maxAge: 600 })
  return res
})

/** Disconnects the Zoom login behind `?number=` (admin). */
export const DELETE = route(
  async ({ request, user }) => {
    const number = await assertChatNumber(user, new URL(request.url).searchParams.get('number'))
    const login = (await zoomNumbers()).logins.get(number)
    if (login) await disconnectLogin(login.id)
    await audit(user, 'zoom_disconnect', 'number', null, `Disconnected Zoom for ${formatPhone(number)}`)
    return okJson(request, { disconnected: Boolean(login) })
  },
  ['ADMIN'],
)
