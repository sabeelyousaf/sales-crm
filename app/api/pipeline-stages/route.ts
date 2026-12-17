import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'

export const GET = route(async ({ request }) => {
  return okJson(request, await prisma.pipelineStage.findMany({ orderBy: { position: 'asc' } }))
})
