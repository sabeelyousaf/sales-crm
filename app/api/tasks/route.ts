import { prisma } from '@/lib/db'
import { okJson, okPaginated } from '@/lib/api-response'
import { route, readBody, pagination, str, requiredStr, oneOf, optDate } from '@/lib/api-handler'
import { ownerScope, resolveOwnerId } from '@/lib/access'
import { resolveLinks } from '@/lib/entities'
import { TASK_PRIORITIES, TASK_TYPES } from '@/lib/crm'
import { notify } from '@/lib/audit'
import { taskInclude } from '@/lib/tasks'

export const GET = route(async ({ request, user }) => {
  const { sp, page, limit, skip } = pagination(request)
  const links = await resolveLinks(user, Object.fromEntries(sp))
  // Tasks on a record the user can open are all visible; otherwise scope by assignee.
  const where: Record<string, unknown> = Object.keys(links).length ? { ...links } : await ownerScope(user, 'assigneeId')

  const status = sp.get('status')
  if (status === 'OPEN' || status === 'DONE') where.status = status
  if (sp.get('assigneeId')) where.AND = [{ assigneeId: Number(sp.get('assigneeId')) }]

  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const endOfToday = new Date(startOfToday.getTime() + 86_400_000)
  const due = sp.get('due')
  if (due === 'overdue') Object.assign(where, { status: 'OPEN', dueDate: { lt: startOfToday } })
  if (due === 'today') Object.assign(where, { status: 'OPEN', dueDate: { gte: startOfToday, lt: endOfToday } })
  if (due === 'upcoming') Object.assign(where, { status: 'OPEN', dueDate: { gte: endOfToday } })

  const [items, total] = await Promise.all([
    prisma.task.findMany({
      where,
      include: taskInclude,
      orderBy: [{ status: 'desc' }, { dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
      skip,
      take: limit,
    }),
    prisma.task.count({ where }),
  ])
  return okPaginated(request, items, { page, limit, total })
})

export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const assigneeId = await resolveOwnerId(user, body.assigneeId)
  const links = await resolveLinks(user, body)
  const task = await prisma.task.create({
    data: {
      title: requiredStr(body.title, 'Title'),
      description: str(body.description),
      type: body.type ? oneOf(body.type, TASK_TYPES, 'Type') : 'Follow-up',
      priority: body.priority ? oneOf(body.priority, TASK_PRIORITIES, 'Priority') : 'medium',
      dueDate: optDate(body.dueDate, 'Due date'),
      assigneeId,
      createdById: user.id,
      ...links,
    },
    include: taskInclude,
  })
  if (assigneeId !== user.id) await notify(assigneeId, 'task_assigned', `New task assigned to you: ${task.title}`, '/tasks')
  return okJson(request, task, { statusCode: 201, message: 'Task created' })
})
