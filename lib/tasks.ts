import { prisma } from './db'
import type { SessionUser } from './auth'
import { canAccessOwner, HttpError } from './access'
import { ownerSelect } from './entities'

export const taskInclude = {
  assignee: ownerSelect,
  lead: { select: { id: true, name: true } },
  contact: { select: { id: true, firstName: true, lastName: true } },
  deal: { select: { id: true, title: true } },
}

/** A task is editable by its assignee, its creator, and anyone who manages the assignee. */
export async function assertTaskAccess(user: SessionUser, id: number) {
  const task = await prisma.task.findUnique({ where: { id } })
  if (!task) throw new HttpError(404, 'Task not found', 'NOT_FOUND')
  if (task.createdById !== user.id && !(await canAccessOwner(user, task.assigneeId))) {
    throw new HttpError(403, 'You do not have access to this task', 'FORBIDDEN')
  }
  return task
}
