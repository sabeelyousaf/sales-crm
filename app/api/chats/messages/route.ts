import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'
import { assertChat, chatMessages, readCursor, syncChat } from '@/lib/chats'
import { isZoomConfigured } from '@/lib/zoom'

/**
 * One chat's messages, latest 20 first; pass the returned cursor as `beforeAt`
 * + `beforeId` for older ones. `sync=1` reads the chat from Zoom before answering.
 */
export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams
  const { sessions, number } = await assertChat(user, sp.get('sessions'))
  if (sp.get('sync') === '1' && isZoomConfigured()) {
    // The saved messages are still worth showing when Zoom is unreachable
    await syncChat(sessions).catch((err) => console.error('[chats] sync failed', err))
  }
  return okJson(request, await chatMessages(sessions, number, readCursor(sp)))
})
