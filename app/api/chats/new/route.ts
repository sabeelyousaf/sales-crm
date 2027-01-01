import { okJson } from '@/lib/api-response'
import { route, readBody } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'
import { assertChatNumber } from '@/lib/chats'
import { textNewNumber } from '@/lib/outreach'

/**
 * Texts one new number and makes it a lead: `{ number, phone, message, consent: true }`.
 * The page calls this once per person, so each result shows as it happens.
 */
export const POST = route(
  async ({ request, user }) => {
    const body = await readBody(request)
    if (body.consent !== true) throw new HttpError(400, 'Confirm that this person agreed to get texts from you', 'CONSENT_REQUIRED')
    const from = await assertChatNumber(user, body.number)
    const result = await textNewNumber(user, { from, phone: String(body.phone ?? ''), message: String(body.message ?? '') })
    return okJson(request, result, { statusCode: 201 })
  },
  ['ADMIN', 'SALES_MANAGER'],
)
