import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route, parseId } from '@/lib/api-handler'
import { HttpError, canAccessOwner } from '@/lib/access'
import { userSelect } from '@/lib/users'

type ActivityItem = {
  id: string
  at: Date
  kind: 'created' | 'updated' | 'converted' | 'deleted' | 'note' | 'task_done' | 'stage'
  text: string
  href?: string | null
}

const ENTITY_PATH: Record<string, string> = { Lead: 'leads', Contact: 'contacts', Deal: 'deals' }

/**
 * One team member's workload, results and recent activity.
 * Admins can view anyone, managers their own team, reps only themselves.
 */
export const GET = route<{ id: string }>(async ({ request, user, params }) => {
  const id = parseId(params.id)
  if (!(await canAccessOwner(user, id))) throw new HttpError(403, 'You can only view your own team', 'FORBIDDEN')

  const member = await prisma.user.findUnique({ where: { id }, select: userSelect })
  if (!member) throw new HttpError(404, 'User not found', 'NOT_FOUND')

  const sp = new URL(request.url).searchParams
  const days = [7, 30, 90, 365].includes(Number(sp.get('days'))) ? Number(sp.get('days')) : 30
  const since = new Date(Date.now() - days * 86_400_000)
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  const [
    leadsByStatus,
    leadsAssigned,
    openDeals,
    closed,
    openTasks,
    overdueTasks,
    tasksDone,
    notesCount,
    contactsCount,
    openLeadsList,
    openTasksList,
    audits,
    notes,
    doneTasks,
    lastSeen,
  ] = await Promise.all([
    prisma.lead.groupBy({ by: ['status'], where: { ownerId: id }, _count: { _all: true } }),
    prisma.lead.count({ where: { ownerId: id, createdAt: { gte: since } } }),
    prisma.deal.findMany({
      where: { ownerId: id, status: 'OPEN' },
      include: { stage: true, contact: { select: { company: true, firstName: true, lastName: true } } },
      orderBy: { value: 'desc' },
    }),
    prisma.deal.findMany({ where: { ownerId: id, status: { in: ['WON', 'LOST'] }, closedAt: { gte: since } }, select: { status: true, value: true } }),
    prisma.task.count({ where: { assigneeId: id, status: 'OPEN' } }),
    prisma.task.count({ where: { assigneeId: id, status: 'OPEN', dueDate: { lt: startOfToday } } }),
    prisma.task.count({ where: { assigneeId: id, status: 'DONE', completedAt: { gte: since } } }),
    prisma.note.count({ where: { authorId: id, createdAt: { gte: since } } }),
    prisma.contact.count({ where: { ownerId: id } }),
    prisma.lead.findMany({
      where: { ownerId: id, status: { in: ['New', 'Contacted', 'Qualified'] } },
      orderBy: { updatedAt: 'desc' },
      take: 8,
      select: { id: true, name: true, company: true, status: true, estimatedValue: true, updatedAt: true },
    }),
    prisma.task.findMany({
      where: { assigneeId: id, status: 'OPEN' },
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }],
      take: 8,
      include: { deal: { select: { id: true, title: true } }, lead: { select: { id: true, name: true } }, contact: { select: { id: true, firstName: true, lastName: true } } },
    }),
    prisma.auditLog.findMany({
      where: { userId: id, entity: { in: ['Lead', 'Contact', 'Deal'] } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    prisma.note.findMany({
      where: { authorId: id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { deal: { select: { id: true, title: true } }, lead: { select: { id: true, name: true } }, contact: { select: { id: true, firstName: true, lastName: true } } },
    }),
    prisma.task.findMany({
      where: { assigneeId: id, status: 'DONE', completedAt: { not: null } },
      orderBy: { completedAt: 'desc' },
      take: 20,
      include: { deal: { select: { id: true, title: true } }, lead: { select: { id: true, name: true } }, contact: { select: { id: true, firstName: true, lastName: true } } },
    }),
    prisma.auditLog.findFirst({ where: { userId: id }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
  ])

  const sum = (rows: { value: number }[]) => rows.reduce((t, r) => t + r.value, 0)
  const won = closed.filter((d) => d.status === 'WON')
  const lost = closed.filter((d) => d.status === 'LOST')

  const linkOf = (r: { deal?: { id: number; title: string } | null; lead?: { id: number; name: string } | null; contact?: { id: number; firstName: string; lastName: string | null } | null }) =>
    r.deal
      ? { label: r.deal.title, href: `/deals/${r.deal.id}` }
      : r.lead
        ? { label: r.lead.name, href: `/leads/${r.lead.id}` }
        : r.contact
          ? { label: `${r.contact.firstName} ${r.contact.lastName ?? ''}`.trim(), href: `/contacts/${r.contact.id}` }
          : null

  const timeline: ActivityItem[] = [
    ...audits.map((a) => ({
      id: `a${a.id}`,
      at: a.createdAt,
      kind: (a.summary?.startsWith('Moved deal') ? 'stage' : a.action === 'create' ? 'created' : a.action === 'convert' ? 'converted' : a.action === 'delete' ? 'deleted' : 'updated') as ActivityItem['kind'],
      text: a.summary ?? `${a.action} ${a.entity}`,
      href: a.action !== 'delete' && a.entityId && ENTITY_PATH[a.entity] ? `/${ENTITY_PATH[a.entity]}/${a.entityId}` : null,
    })),
    ...notes.map((n) => {
      const link = linkOf(n)
      return { id: `n${n.id}`, at: n.createdAt, kind: 'note' as const, text: `Added a note${link ? ` on ${link.label}` : ''}: “${n.content.length > 120 ? `${n.content.slice(0, 120)}…` : n.content}”`, href: link?.href }
    }),
    ...doneTasks.map((t) => {
      const link = linkOf(t)
      return { id: `t${t.id}`, at: t.completedAt!, kind: 'task_done' as const, text: `Completed task “${t.title}”${link ? ` for ${link.label}` : ''}`, href: link?.href }
    }),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 40)

  const lastActive = [lastSeen?.createdAt, notes[0]?.createdAt, doneTasks[0]?.completedAt]
    .filter((d): d is Date => Boolean(d))
    .sort((a, b) => b.getTime() - a.getTime())[0] ?? null

  return okJson(request, {
    member,
    days,
    lastActive,
    stats: {
      leadsByStatus: Object.fromEntries(leadsByStatus.map((r) => [r.status, r._count._all])),
      leadsAssigned,
      contacts: contactsCount,
      openDeals: openDeals.length,
      openPipelineValue: sum(openDeals),
      wonRevenue: sum(won),
      dealsWon: won.length,
      dealsLost: lost.length,
      winRate: won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 1000) / 10 : 0,
      openTasks,
      overdueTasks,
      tasksDone,
      notes: notesCount,
    },
    openLeads: openLeadsList,
    openDeals: openDeals.slice(0, 8),
    openTasks: openTasksList,
    timeline,
  })
})
