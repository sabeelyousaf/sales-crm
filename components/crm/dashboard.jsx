'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, BarChart3, CheckCheck, CircleDollarSign, KanbanSquare, Percent, Plus, Target, TrendingUp, Trophy, UserPlus, Wallet } from 'lucide-react'
import { Card } from '@/components/ui/card'
import StatCard from '@/components/stat-card'
import { ROLE_LABELS, formatMoney } from '@/lib/crm'
import { ErrorBlock, NativeSelect } from './controls'
import { DashboardSkeleton } from './skeletons'
import { useCurrentUser, useRecord } from './hooks'
import { formatDate, isOverdue, personName } from './format'

const compact = (n) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

function ChartTooltip({ active, payload, label, money }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className="bg-popover text-popover-foreground rounded-md border px-3 py-2 text-xs shadow-md">
      <p className="font-semibold">{label}</p>
      <p>{money ? formatMoney(payload[0].value) : payload[0].value}</p>
      {(row.count ?? row.deals) != null && <p className="text-muted-foreground">{row.count ?? row.deals} deal(s)</p>}
    </div>
  )
}

function ChartCard({ title, subtitle, empty, children }) {
  return (
    <Card className="gap-0 p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="text-muted-foreground mb-3 text-xs">{subtitle}</p>
      {empty ? (
        <div className="flex h-56">
          <CardEmpty icon={BarChart3} title="Nothing to chart yet" description="This fills in as deals move through the pipeline." className="py-0" />
        </div>
      ) : (
        <div className="h-56">{children}</div>
      )}
    </Card>
  )
}

/** Small centred empty state used inside dashboard cards. */
function CardEmpty({ icon: Icon, title, description, action, tone = 'muted', className = 'py-8' }) {
  const toneClass =
    tone === 'success'
      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
      : 'bg-muted text-muted-foreground'
  return (
    <div className={`flex flex-1 flex-col items-center justify-center text-center ${className}`}>
      <span className={`mb-3 flex size-12 items-center justify-center rounded-full ${toneClass}`}>
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="text-sm font-semibold">{title}</p>
      {description && <p className="text-muted-foreground mt-1 max-w-56 text-xs">{description}</p>}
      {action && (
        <Link href={action.href} className="text-accent mt-3 inline-flex items-center gap-1 text-xs font-medium hover:underline dark:text-[#a9c4d2]">
          <Plus className="size-3.5" aria-hidden="true" />
          {action.label}
        </Link>
      )}
    </div>
  )
}

const axis = { tick: { fontSize: 11, fill: 'var(--muted-foreground)' }, axisLine: false, tickLine: false }

export default function Dashboard() {
  const me = useCurrentUser()
  const [days, setDays] = useState('30')
  const { data, loading, error, reload } = useRecord(`/api/dashboard?days=${days}`)

  if (error) return <ErrorBlock message={error} onRetry={reload} />
  if (loading && !data) return <DashboardSkeleton />

  const k = data.kpis
  const scope = me?.role === 'ADMIN' ? 'Whole company' : me?.role === 'SALES_MANAGER' ? 'You and your team' : 'Your own numbers'
  const period = `last ${data.days} days`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Welcome back, {(me?.displayName || me?.email || '').split(/[ @]/)[0]}</h2>
          <p className="text-muted-foreground text-sm">{scope}</p>
        </div>
        <NativeSelect className="w-40" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Reporting period">
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="365">Last 12 months</option>
        </NativeSelect>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open pipeline" value={formatMoney(k.openPipelineValue)} description={`${k.openDeals} open deal(s)`} icon={Wallet} tone="primary" />
        <StatCard label="Weighted forecast" value={formatMoney(k.weightedForecast)} description="Pipeline × stage win probability" icon={Target} tone="accent" />
        <StatCard label="Revenue won" value={formatMoney(k.wonRevenue)} description={`${k.dealsWon} deal(s) won, ${period}`} icon={CircleDollarSign} tone="money" />
        <StatCard label="Win rate" value={`${k.winRate}%`} description={`${k.dealsWon} won · ${k.dealsLost} lost, ${period}`} icon={Percent} tone="info" />
        <StatCard label="Average deal size" value={formatMoney(k.avgDealSize)} description={`Won deals, ${period}`} icon={TrendingUp} tone="primary" />
        <StatCard label="New leads" value={k.newLeads} description={period} icon={UserPlus} tone="accent" />
        <StatCard label="Lead conversion" value={`${k.leadConversionRate}%`} description={`${k.convertedLeads} converted, ${period}`} icon={Trophy} tone="money" />
        <StatCard label="Overdue tasks" value={k.overdueTasks} description={`${k.tasksDueToday} due today · ${k.openTasks} open`} icon={AlertTriangle} tone={k.overdueTasks > 0 ? 'danger' : 'info'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Pipeline by stage" subtitle="Value of open deals in each stage" empty={data.pipelineByStage.every((s) => s.count === 0)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.pipelineByStage} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="stage" {...axis} />
              <YAxis tickFormatter={compact} width={44} {...axis} />
              <Tooltip content={<ChartTooltip money />} cursor={{ fill: 'var(--muted)' }} />
              <Bar dataKey="value" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Revenue won" subtitle="Closed-won value per month, last 6 months" empty={data.revenueByMonth.every((m) => m.revenue === 0)}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.revenueByMonth} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="month" {...axis} />
              <YAxis tickFormatter={compact} width={44} {...axis} />
              <Tooltip content={<ChartTooltip money />} cursor={{ fill: 'var(--muted)' }} />
              <Bar dataKey="revenue" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {data.leaderboard.length > 0 && (
        <Card className="gap-0 p-4">
          <h3 className="text-sm font-semibold">Team leaderboard</h3>
          <p className="text-muted-foreground mb-2 text-xs">Ranked by revenue won, {period}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs uppercase">
                  <th className="py-2 pr-3 font-semibold">#</th>
                  <th className="py-2 pr-3 font-semibold">Name</th>
                  <th className="py-2 pr-3 text-right font-semibold">Revenue won</th>
                  <th className="py-2 pr-3 text-right font-semibold">Deals won</th>
                  <th className="py-2 pr-3 text-right font-semibold">Win rate</th>
                  <th className="py-2 text-right font-semibold">Open pipeline</th>
                </tr>
              </thead>
              <tbody>
                {data.leaderboard.map((row, i) => (
                  <tr key={row.id} className="border-b last:border-0">
                    <td className="text-muted-foreground py-2 pr-3 tabular-nums">{i + 1}</td>
                    <td className="py-2 pr-3">
                      <span className="font-medium">{row.name}</span>
                      <span className="text-muted-foreground ml-2 text-xs">{ROLE_LABELS[row.role]}</span>
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{formatMoney(row.wonRevenue)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.dealsWon}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{row.winRate}%</td>
                    <td className="py-2 text-right tabular-nums">{formatMoney(row.openPipeline)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="gap-0 p-4">
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-sm font-semibold">My next tasks</h3>
            <Link href="/tasks" className="text-accent text-xs font-medium hover:underline">
              View all
            </Link>
          </div>
          {data.upcomingTasks.length === 0 && (
            <CardEmpty
              icon={CheckCheck}
              tone="success"
              title="You're all caught up"
              description="No open tasks right now. Plan your next follow-up so no deal goes quiet."
              action={{ href: '/tasks?new=1', label: 'Add a task' }}
            />
          )}
          {data.upcomingTasks.map((t) => (
            <div key={t.id} className="border-b py-2 last:border-0">
              <p className="text-sm font-medium">{t.title}</p>
              <p className={`text-xs ${isOverdue(t) ? 'font-semibold text-red-700 dark:text-red-300' : 'text-muted-foreground'}`}>
                {t.dueDate ? `${isOverdue(t) ? 'Overdue · ' : 'Due '}${formatDate(t.dueDate)}` : 'No due date'}
                {t.deal ? ` · ${t.deal.title}` : ''}
              </p>
            </div>
          ))}
        </Card>

        <Card className="gap-0 p-4">
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recently updated deals</h3>
            <Link href="/deals" className="text-accent text-xs font-medium hover:underline">
              Pipeline
            </Link>
          </div>
          {data.recentDeals.length === 0 && (
            <CardEmpty icon={KanbanSquare} title="No deals yet" description="Create a deal or convert a lead to start your pipeline." action={{ href: '/deals', label: 'Open the pipeline' }} />
          )}
          {data.recentDeals.map((d) => (
            <Link key={d.id} href={`/deals/${d.id}`} className="hover:bg-muted -mx-2 flex items-center gap-2 rounded-md border-b px-2 py-2 last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{d.title}</span>
                <span className="text-muted-foreground block text-xs">
                  {d.stage.name} · {personName(d.owner)}
                </span>
              </span>
              <span className="text-sm font-semibold tabular-nums">{formatMoney(d.value, d.currency)}</span>
            </Link>
          ))}
        </Card>

        <Card className="gap-0 p-4">
          <h3 className="text-sm font-semibold">Leads by source</h3>
          <p className="text-muted-foreground mb-2 text-xs">New leads, {period}</p>
          {data.leadsBySource.length === 0 && (
            <CardEmpty icon={UserPlus} title="No new leads" description="No leads were added in this period." action={{ href: '/leads', label: 'Add a lead' }} />
          )}
          {data.leadsBySource.map((s) => {
            const max = data.leadsBySource[0].count
            return (
              <div key={s.source} className="py-1.5">
                <div className="mb-1 flex justify-between text-xs">
                  <span>{s.source}</span>
                  <span className="font-semibold tabular-nums">{s.count}</span>
                </div>
                <div className="bg-muted h-2 rounded-full">
                  <div className="bg-chart-2 h-2 rounded-full" style={{ width: `${(s.count / max) * 100}%` }} />
                </div>
              </div>
            )
          })}
        </Card>
      </div>
    </div>
  )
}
