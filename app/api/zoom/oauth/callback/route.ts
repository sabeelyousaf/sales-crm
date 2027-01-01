import { NextResponse, type NextRequest } from 'next/server'
import { HttpError } from '@/lib/access'
import { audit } from '@/lib/audit'
import { verifyZoomState, type SessionUser } from '@/lib/auth'
import { assertChatNumber } from '@/lib/chats'
import { prisma } from '@/lib/db'
import { formatPhone } from '@/lib/phone'
import { connectLogin } from '@/lib/zoom-oauth'
import { zoomNumbers } from '@/lib/zoom-sms'

/** Zoom sends the browser back here after sign-in. `?zoom=` tells the page what to say. */
export async function GET(request: NextRequest) {
  const { searchParams: sp, origin } = new URL(request.url)
  const state = verifyZoomState(sp.get('state') ?? '')
  const back = (result: string) => {
    const res = NextResponse.redirect(`${origin}/${state?.page === 'numbers' ? 'numbers' : 'chats'}?zoom=${result}`)
    res.cookies.set('zoom_oauth', '', { path: '/api/zoom/oauth', maxAge: 0 })
    return res
  }
  if (!state || state.nonce !== request.cookies.get('zoom_oauth')?.value) return back('expired')
  const code = sp.get('code')
  if (!code) return back('denied')
  try {
    const user = (await prisma.user.findFirst({ where: { id: state.uid, isActive: true }, select: { id: true, email: true, role: true } })) as SessionUser | null
    if (!user) return back('expired')
    await assertChatNumber(user, state.number)
    const login = await connectLogin(code, `${origin}/api/zoom/oauth/callback`, user.id)
    await audit(user, 'zoom_connect', 'number', null, `Connected Zoom login ${login.email} for ${formatPhone(state.number)}`)
    const owner = (await zoomNumbers()).logins.get(state.number)
    return back(owner?.id === login.zoomUserId ? 'connected' : 'other')
  } catch (err) {
    console.error('[zoom oauth] sign-in not finished', err instanceof Error ? err.message : err)
    return back(err instanceof HttpError && err.code === 'ZOOM_OTHER_ACCOUNT' ? 'account' : 'failed')
  }
}
