import { prisma } from '@/lib/db'
import { failJson, okJson } from '@/lib/api-response'
import { syncZoomCallsIfStale } from '@/lib/calls'

/**
 * Daily job (see vercel.json): reminds assignees about open tasks that are due
 * today or overdue. Each task is reminded once per due date (Task.remindedAt).
 * Also syncs Zoom Phone call history.
 * When CRON_SECRET is set the caller must send `Authorization: Bearer <secret>`.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return failJson(request, 401, 'Unauthorized', { code: 'UNAUTHENTICATED' })
  }

  const now = new Date()
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const startOfToday = new Date(endOfToday.getTime() - 86_400_000)

  const tasks = await prisma.task.findMany({
    where: { status: 'OPEN', remindedAt: null, dueDate: { lt: endOfToday } },
    select: { id: true, title: true, dueDate: true, assigneeId: true },
    take: 1000,
  })
  if (tasks.length) {
    await prisma.$transaction([
      prisma.notification.createMany({
        data: tasks.map((t) => ({
          userId: t.assigneeId,
          type: t.dueDate! < startOfToday ? 'task_overdue' : 'task_due',
          message: `${t.dueDate! < startOfToday ? 'Overdue task' : 'Task due today'}: ${t.title}`,
          linkUrl: '/tasks',
        })),
      }),
      prisma.task.updateMany({ where: { id: { in: tasks.map((t) => t.id) } }, data: { remindedAt: now } }),
    ])
  }
  // Also keep Zoom Phone calls current (no-op when Zoom is not configured)
  await syncZoomCallsIfStale(60 * 60_000)
  return okJson(request, { reminded: tasks.length })
}
