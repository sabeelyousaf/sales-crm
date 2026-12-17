import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, parseId } from '@/lib/api-handler'
import { HttpError } from '@/lib/access'

export const DELETE = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  const note = await prisma.note.findUnique({ where: { id } })
  if (!note) throw new HttpError(404, 'Note not found', 'NOT_FOUND')
  if (note.authorId !== user.id && user.role !== 'ADMIN') {
    throw new HttpError(403, 'Only the author or an admin can delete a note', 'FORBIDDEN')
  }
  await prisma.note.delete({ where: { id } })
  return okJson(request, { id }, { message: 'Note deleted' })
})
