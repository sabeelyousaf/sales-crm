import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'
import { canAccessOwner } from '@/lib/access'
import { normalizePhone } from '@/lib/phone'
import { contactsByPhone, leadsByPhone } from '@/lib/zoom-notify'

/** Who is calling: the newest lead or contact with this number that the user may see. */
export const GET = route(async ({ request, user }) => {
  const phone = normalizePhone(new URL(request.url).searchParams.get('phone'))
  if (!phone) return okJson(request, { match: null })
  for (const l of await leadsByPhone(phone)) {
    if (!(await canAccessOwner(user, l.ownerId))) continue
    const url = l.convertedContactId ? `/contacts/${l.convertedContactId}` : `/leads/${l.id}`
    return okJson(request, { match: { name: l.name, url } })
  }
  for (const c of await contactsByPhone(phone)) {
    if (await canAccessOwner(user, c.ownerId)) return okJson(request, { match: { name: c.name, url: `/contacts/${c.id}` } })
  }
  return okJson(request, { match: null })
})
