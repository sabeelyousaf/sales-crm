import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'
import { visibleUserIds } from '@/lib/access'
import { taskInclude } from '@/lib/tasks'

const sum = (rows: { value: number }[]) => rows.reduce((t, r) => t + r.value, 0)
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0)

export const GET = route(async ({ request, user }) => {
  const sp = new URL(request.url).searchParams
  const days = [7, 30, 90, 365].includes(Number(sp.get('days'))) ? Number(sp.get('days')) : 30
  const since = new Date(Date.now() - days * 86_400_000)

  const ids = await visibleUserIds(user)
  const owned = ids ? { ownerId: { in: ids } } : {}
  const assigned = ids ? { assigneeId: { in: ids } } : {}

  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const endOfToday = new Date(startOfToday.getTime() + 86_400_000)
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1)

  const [stages, openDeals, closedInPeriod, wonForTrend, leadsCreated, leadsConverted, leadsBySource, overdue, dueToday, openTasks, upcomingTasks, recentDeals, team] =
    await Promise.all([
      prisma.pipelineStage.findMany({ orderBy: { position: 'asc' } }),
      prisma.deal.findMany({ where: { ...owned, status: 'OPEN' }, select: { value: true, stageId: true, ownerId: true } }),
      prisma.deal.findMany({
        where: { ...owned, status: { in: ['WON', 'LOST'] }, closedAt: { gte: since } },
        select: { value: true, status: true, ownerId: true },
      }),
      prisma.deal.findMany({ where: { ...owned, status: 'WON', closedAt: { gte: sixMonthsAgo } }, select: { value: true, closedAt: true } }),
      prisma.lead.count({ where: { ...owned, createdAt: { gte: since } } }),
      prisma.lead.count({ where: { ...owned, status: 'Converted', convertedAt: { gte: since } } }),
      prisma.lead.groupBy({ by: ['source'], where: { ...owned, createdAt: { gte: since } }, _count: { _all: true } }),
      prisma.task.count({ where: { ...assigned, status: 'OPEN', dueDate: { lt: startOfToday } } }),
      prisma.task.count({ where: { ...assigned, status: 'OPEN', dueDate: { gte: startOfToday, lt: endOfToday } } }),
      prisma.task.count({ where: { ...assigned, status: 'OPEN' } }),
      prisma.task.findMany({
        where: { assigneeId: user.id, status: 'OPEN' },
        include: taskInclude,
        orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }],
        take: 6,
      }),
      prisma.deal.findMany({
        where: owned,
        include: { stage: true, owner: { select: { displayName: true, email: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 6,
      }),
      user.role === 'SALES_REP'
        ? Promise.resolve([])
        : prisma.user.findMany({
            where: { ...(ids ? { id: { in: ids } } : {}), isActive: true, role: { not: 'ADMIN' } },
            select: { id: true, displayName: true, email: true, role: true },
          }),
    ])

  const won = closedInPeriod.filter((d) => d.status === 'WON')
  const lost = closedInPeriod.filter((d) => d.status === 'LOST')
  const probability = new Map(stages.map((s) => [s.id, s.probability]))

  const pipelineByStage = stages
    .filter((s) => !s.isWon && !s.isLost)
    .map((s) => {
      const deals = openDeals.filter((d) => d.stageId === s.id)
      return { stageId: s.id, stage: s.name, count: deals.length, value: sum(deals) }
    })

  const revenueByMonth = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
    const rows = wonForTrend.filter((w) => w.closedAt && w.closedAt.getFullYear() === d.getFullYear() && w.closedAt.getMonth() === d.getMonth())
    return { month: d.toLocaleString('en-US', { month: 'short' }), revenue: sum(rows), deals: rows.length }
  })

  const leaderboard = team
    .map((u) => {
      const uWon = won.filter((d) => d.ownerId === u.id)
      const uLost = lost.filter((d) => d.ownerId === u.id)
      return {
        id: u.id,
        name: u.displayName || u.email,
        role: u.role,
        wonRevenue: sum(uWon),
        dealsWon: uWon.length,
        winRate: pct(uWon.length, uWon.length + uLost.length),
        openPipeline: sum(openDeals.filter((d) => d.ownerId === u.id)),
      }
    })
    .sort((a, b) => b.wonRevenue - a.wonRevenue || b.openPipeline - a.openPipeline)

  return okJson(request, {
    days,
    kpis: {
      openPipelineValue: sum(openDeals),
      weightedForecast: Math.round(openDeals.reduce((t, d) => t + (d.value * (probability.get(d.stageId) ?? 0)) / 100, 0)),
      openDeals: openDeals.length,
      wonRevenue: sum(won),
      dealsWon: won.length,
      dealsLost: lost.length,
      winRate: pct(won.length, won.length + lost.length),
      avgDealSize: won.length ? Math.round(sum(won) / won.length) : 0,
      newLeads: leadsCreated,
      convertedLeads: leadsConverted,
      leadConversionRate: pct(leadsConverted, leadsCreated),
      overdueTasks: overdue,
      tasksDueToday: dueToday,
      openTasks,
    },
    pipelineByStage,
    revenueByMonth,
    leadsBySource: leadsBySource
      .map((r) => ({ source: r.source ?? 'Unknown', count: r._count._all }))
      .sort((a, b) => b.count - a.count),
    leaderboard,
    upcomingTasks,
    recentDeals,
  })
})
