import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, readBody, parseId, str, requiredStr, oneOf, optDate } from '@/lib/api-handler'
import { resolveOwnerId } from '@/lib/access'
import { TASK_PRIORITIES, TASK_TYPES } from '@/lib/crm'
import { notify } from '@/lib/audit'
import { assertTaskAccess, taskInclude } from '@/lib/tasks'

export const PATCH = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  const existing = await assertTaskAccess(user, id)
  const body = await readBody(request)
  const data: Record<string, unknown> = {}
  if ('title' in body) data.title = requiredStr(body.title, 'Title')
  if ('description' in body) data.description = str(body.description)
  if ('type' in body) data.type = oneOf(body.type, TASK_TYPES, 'Type')
  if ('priority' in body) data.priority = oneOf(body.priority, TASK_PRIORITIES, 'Priority')
  if ('dueDate' in body) {
    data.dueDate = optDate(body.dueDate, 'Due date')
    data.remindedAt = null // a rescheduled task gets a fresh reminder
  }
  if ('assigneeId' in body) data.assigneeId = await resolveOwnerId(user, body.assigneeId)
  if ('status' in body) {
    data.status = oneOf(body.status, ['OPEN', 'DONE'] as const, 'Status')
    data.completedAt = data.status === 'DONE' ? new Date() : null
  }
  const task = await prisma.task.update({ where: { id }, data, include: taskInclude })
  if (data.assigneeId && data.assigneeId !== existing.assigneeId && data.assigneeId !== user.id) {
    await notify(task.assigneeId, 'task_assigned', `Task assigned to you: ${task.title}`, '/tasks')
  }
  return okJson(request, task, { message: 'Task updated' })
})

export const DELETE = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  await assertTaskAccess(user, id)
  await prisma.task.delete({ where: { id } })
  return okJson(request, { id }, { message: 'Task deleted' })
})
