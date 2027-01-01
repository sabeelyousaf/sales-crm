'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowRightLeft, CalendarClock, CheckCheck, CheckCircle2, CircleDollarSign, History, KanbanSquare, PencilLine, Percent, PlusCircle, StickyNote, Trash2, UserPlus, Wallet } from 'lucide-react'
import { Card } from '@/components/ui/card'
import StatCard from '@/components/stat-card'
import { LEAD_STATUSES, ROLE_LABELS, formatMoney } from '@/lib/crm'
import { ErrorBlock, Pill } from './controls'
import MemberAnalytics from './member-analytics'
import { MemberSkeleton } from './skeletons'
import { DetailHeader } from './detail-layout'
import { useRecord } from './hooks'
import { formatDate, isOverdue, personName, timeAgo } from './format'

const KIND = {
  created: { icon: PlusCircle, cls: 'bg-[#dde8ee] text-[#2f4058] dark:bg-[#6f97ab]/20 dark:text-[#a9c4d2]' },
  updated: { icon: PencilLine, cls: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-200' },
  stage: { icon: KanbanSquare, cls: 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200' },
  converted: { icon: ArrowRightLeft, cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200' },
  deleted: { icon: Trash2, cls: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-200' },
  note: { icon: StickyNote, cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200' },
  task_done: { icon: CheckCircle2, cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200' },
}

/** `empty` ({ icon, title, description }) replaces the list, centred in the card. */
function ListCard({ title, href, linkLabel, empty, children }) {
  return (
    <Card className="gap-0 p-4">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {href && (
          <Link href={href} className="text-accent text-xs font-medium hover:underline dark:text-[#a9c4d2]">
            {linkLabel}
          </Link>
        )}
      </div>
      {empty ? (
        <div className="flex min-h-48 flex-1 flex-col items-center justify-center py-8 text-center">
          <span className="bg-muted text-muted-foreground mb-3 flex size-12 items-center justify-center rounded-full">
            <empty.icon className="size-6" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold">{empty.title}</p>
          <p className="text-muted-foreground mt-1 max-w-56 text-xs">{empty.description}</p>
        </div>
      ) : (
        children
      )}
    </Card>
  )
}

export default function MemberDetail({ id }) {
  const [days, setDays] = useState('30')
  const { data, loading, error, reload } = useRecord(`/api/users/${id}/activity?days=${days}`)

  if (error) return <ErrorBlock message={error} onRetry={reload} />
  if (loading && !data) return <MemberSkeleton />

  const { member, stats: s } = data
  const period = `last ${data.days} days`
  const leadTotal = Object.values(s.leadsByStatus).reduce((t, n) => t + n, 0)

  return (
    <div className="space-y-4">
      <DetailHeader
        backHref="/users"
        backLabel="User Management"
        title={member.displayName || member.email}
        subtitle={[member.email, member.jobTitle, member.manager && `Reports to ${personName(member.manager)}`].filter(Boolean).join(' · ')}
        badges={
          <>
            <Pill value={member.role} label={ROLE_LABELS[member.role]} />
            <Pill value={member.isActive ? 'Active' : 'Inactive'} />
          </>
        }
        actions={<span className="text-muted-foreground text-xs">Last active: {data.lastActive ? timeAgo(data.lastActive) : 'no activity yet'}</span>}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open pipeline" value={formatMoney(s.openPipelineValue)} description={`${s.openDeals} open deal(s)`} icon={Wallet} tone="primary" />
        <StatCard label="Revenue won" value={formatMoney(s.wonRevenue)} description={`${s.dealsWon} won · ${s.dealsLost} lost, ${period}`} icon={CircleDollarSign} tone="money" />
        <StatCard label="Win rate" value={`${s.winRate}%`} description={period} icon={Percent} tone="info" />
        <StatCard
          label="Open tasks"
          value={s.openTasks}
          description={`${s.overdueTasks} overdue · ${s.tasksDone} completed, ${period}`}
          icon={AlertTriangle}
          tone={s.overdueTasks > 0 ? 'danger' : 'accent'}
        />
      </div>

      <Card className="gap-0 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">Leads owned ({leadTotal})</h3>
          <p className="text-muted-foreground text-xs">
            {s.leadsAssigned} new lead(s) in the {period} · {s.contacts} contact(s) · {s.notes} note(s) written, {period}
          </p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {LEAD_STATUSES.map((status) => (
            <Link
              key={status}
              href={`/leads?ownerId=${member.id}&status=${status}`}
              className="hover:border-accent rounded-lg border px-3 py-2 transition-colors"
            >
              <p className="text-lg font-bold tabular-nums">{s.leadsByStatus[status] ?? 0}</p>
              <p className="text-muted-foreground text-xs">{status}</p>
            </Link>
          ))}
        </div>
      </Card>

      <MemberAnalytics id={id} days={days} onDays={setDays} />

      <div className="grid gap-4 xl:grid-cols-3">
        <ListCard title="Open leads" href={`/leads?ownerId=${member.id}`} linkLabel="All their leads" empty={data.openLeads.length === 0 && { icon: UserPlus, title: 'No open leads', description: 'Leads this person owns that are still in progress will appear here.' }}>
          {data.openLeads.map((l) => (
            <Link key={l.id} href={`/leads/${l.id}`} className="hover:bg-muted -mx-2 flex items-center gap-2 rounded-md border-b px-2 py-2 last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{l.name}</span>
                <span className="text-muted-foreground block truncate text-xs">{l.company || '—'} · updated {timeAgo(l.updatedAt)}</span>
              </span>
              <Pill value={l.status} />
            </Link>
          ))}
        </ListCard>

        <ListCard title="Open deals" href="/deals" linkLabel="Pipeline" empty={data.openDeals.length === 0 && { icon: KanbanSquare, title: 'No open deals', description: 'Deals this person is working on will appear here.' }}>
          {data.openDeals.map((d) => (
            <Link key={d.id} href={`/deals/${d.id}`} className="hover:bg-muted -mx-2 flex items-center gap-2 rounded-md border-b px-2 py-2 last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{d.title}</span>
                <span className="text-muted-foreground block truncate text-xs">
                  {d.stage.name}
                  {d.expectedCloseDate ? ` · closes ${formatDate(d.expectedCloseDate)}` : ''}
                </span>
              </span>
              <span className="text-sm font-semibold tabular-nums">{formatMoney(d.value, d.currency)}</span>
            </Link>
          ))}
        </ListCard>

        <ListCard title="Open tasks" href="/tasks" linkLabel="Tasks" empty={data.openTasks.length === 0 && { icon: CheckCheck, title: 'No open tasks', description: 'Nothing is waiting. New follow-ups for this person will appear here.' }}>
          {data.openTasks.map((t) => {
            const link = t.deal ? `/deals/${t.deal.id}` : t.lead ? `/leads/${t.lead.id}` : t.contact ? `/contacts/${t.contact.id}` : null
            const label = t.deal?.title ?? t.lead?.name ?? (t.contact && personName(t.contact))
            return (
              <div key={t.id} className="border-b py-2 last:border-0">
                <p className="text-sm font-medium">{t.title}</p>
                <p className={`flex items-center gap-1 text-xs ${isOverdue(t) ? 'font-semibold text-red-700 dark:text-red-300' : 'text-muted-foreground'}`}>
                  <CalendarClock className="size-3.5" />
                  {t.dueDate ? `${isOverdue(t) ? 'Overdue · ' : ''}${formatDate(t.dueDate)}` : 'No due date'}
                  {link && (
                    <>
                      {' · '}
                      <Link href={link} className="text-accent font-normal hover:underline dark:text-[#a9c4d2]">
                        {label}
                      </Link>
                    </>
                  )}
                </p>
              </div>
            )
          })}
        </ListCard>
      </div>

      <Card className="gap-0 p-4">
        <h3 className="mb-3 text-sm font-semibold">Recent activity</h3>
        {data.timeline.length === 0 ? (
          <div className="flex flex-col items-center py-8 text-center">
            <span className="bg-muted text-muted-foreground mb-3 flex size-12 items-center justify-center rounded-full">
              <History className="size-6" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold">No activity yet</p>
            <p className="text-muted-foreground mt-1 text-xs">Leads, deals, notes and completed tasks by this person will appear here.</p>
          </div>
        ) : (
          <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-border">
            {data.timeline.map((item) => {
              const k = KIND[item.kind] ?? KIND.updated
              const Icon = k.icon
              const body = <span className="text-sm">{item.text}</span>
              return (
                <li key={item.id} className="relative flex gap-3">
                  <span className={`relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ${k.cls}`}>
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 pt-1">
                    {item.href ? (
                      <Link href={item.href} className="hover:underline">
                        {body}
                      </Link>
                    ) : (
                      body
                    )}
                    <p className="text-muted-foreground text-xs">{timeAgo(item.at)}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </Card>
    </div>
  )
}
