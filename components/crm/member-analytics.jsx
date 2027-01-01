'use client'

import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BarChart3, Clock, PhoneCall, PhoneMissed, UserPlus } from 'lucide-react'
import { Card } from '@/components/ui/card'
import StatCard from '@/components/stat-card'
import { api } from '@/lib/api-client'
import { cn } from '@/lib/utils'
import { ErrorBlock, NativeSelect } from './controls'

// Colorblind-checked pair for the two call directions, light and dark
const SERIES = 'text-sm [--in:#2077a8] [--out:#c2742f] dark:[--in:#3a8fc0]'
const axis = { tick: { fontSize: 11, fill: 'var(--muted-foreground)' }, axisLine: false, tickLine: false }
const number = (n) => n.toLocaleString('en-US')

const bucketLabel = (key, unit) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    ...(unit === 'month' ? { year: '2-digit' } : { day: 'numeric' }),
  })

const talkTime = (seconds) => {
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? `${minutes}m` : `${number(Math.floor(minutes / 60))}h ${minutes % 60}m`
}

function Empty({ description }) {
  return (
    <div className="flex h-56 flex-col items-center justify-center text-center">
      <span className="bg-muted text-muted-foreground mb-3 flex size-12 items-center justify-center rounded-full">
        <BarChart3 className="size-6" aria-hidden="true" />
      </span>
      <p className="text-sm font-semibold">Nothing to chart yet</p>
      <p className="text-muted-foreground mt-1 max-w-56 text-xs">{description}</p>
    </div>
  )
}

function Tip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-popover text-popover-foreground rounded-md border px-3 py-2 text-xs shadow-md">
      <p className="font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm" style={{ background: p.fill }} />
          {p.name}: {number(p.value)}
        </p>
      ))}
    </div>
  )
}

/** A bar chart over time with a table of the same figures one click away. */
function TimeChart({ title, subtitle, rows, series, empty }) {
  const [table, setTable] = useState(false)
  const hasData = rows.some((r) => series.some((s) => r[s.key] > 0))
  return (
    <Card className={cn('gap-0 p-4', SERIES)}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-muted-foreground text-xs">{subtitle}</p>
        </div>
        {hasData && (
          <button type="button" onClick={() => setTable((t) => !t)} className="text-accent cursor-pointer text-xs font-medium hover:underline dark:text-[#a9c4d2]">
            {table ? 'Show chart' : 'Show table'}
          </button>
        )}
      </div>
      {series.length > 1 && hasData && (
        <div className="text-muted-foreground mt-2 flex gap-4 text-xs">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <div className="mt-3 h-56">
        {!hasData ? (
          <Empty description={empty} />
        ) : table ? (
          <div className="h-full overflow-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="text-muted-foreground border-b text-left">
                  <th className="py-1 font-medium">Period</th>
                  {series.map((s) => (
                    <th key={s.key} className="py-1 text-right font-medium">
                      {s.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-b last:border-0">
                    <td className="py-1">{r.label}</td>
                    {series.map((s) => (
                      <td key={s.key} className="py-1 text-right">
                        {number(r[s.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" minTickGap={16} {...axis} />
              <YAxis allowDecimals={false} width={44} {...axis} />
              <Tooltip content={<Tip />} cursor={{ fill: 'var(--muted)' }} />
              {series.map((s, i) => (
                // The surface-coloured stroke keeps a gap between stacked segments
                <Bar key={s.key} dataKey={s.key} name={s.name} stackId="a" fill={s.color} stroke="var(--card)" strokeWidth={1} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={40} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  )
}

/** Ranked horizontal bars with the figure written beside each. */
function Breakdown({ title, subtitle, rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <Card className={cn('gap-0 p-4', SERIES)}>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="text-muted-foreground mb-2 text-xs">{subtitle}</p>
      {rows.length === 0 ? (
        <Empty description={empty} />
      ) : (
        <div className="max-h-56 overflow-y-auto pr-1">
          {rows.map((r) => (
            <div key={r.label} className="py-1.5">
              <div className="mb-1 flex justify-between gap-2 text-xs">
                <span className="truncate">{r.label}</span>
                <span className="font-semibold tabular-nums">{number(r.count)}</span>
              </div>
              <div className="bg-muted h-2 rounded-full">
                <div className="h-2 rounded-full bg-(--in)" style={{ width: `${(r.count / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

/** Lead and call analytics for one team member, filtered by period, number and lead source. */
export default function MemberAnalytics({ id, days, onDays }) {
  const [companyNumber, setNumber] = useState('')
  const [source, setSource] = useState('')
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stale = false // a slow answer to an old filter must not replace a newer one
    setState((s) => ({ ...s, loading: true, error: null }))
    api(`/api/users/${id}/analytics`, { query: { days, number: companyNumber, source } })
      .then((data) => !stale && setState({ data, loading: false, error: null }))
      .catch((err) => !stale && setState({ data: null, loading: false, error: err.message || 'Failed to load' }))
    return () => {
      stale = true
    }
  }, [id, days, companyNumber, source, attempt])

  const { data, loading, error } = state
  const period = `last ${days} days`
  const per = data ? `per ${data.unit}` : ''
  const withLabels = (rows) => rows.map((r) => ({ ...r, label: bucketLabel(r.key, data.unit) }))
  const answerRate = data?.totals.total ? Math.round((data.totals.answered / data.totals.total) * 100) : 0

  return (
    <section className="space-y-4" aria-label="Analytics">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-semibold">Analytics</h2>
        <NativeSelect className="w-36" value={days} onChange={(e) => onDays(e.target.value)} aria-label="Reporting period">
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="365">Last 12 months</option>
        </NativeSelect>
        <NativeSelect className="w-44" value={companyNumber} onChange={(e) => setNumber(e.target.value)} aria-label="Company number">
          <option value="">All numbers</option>
          {data?.numbers.map((n) => (
            <option key={n} value={n}>
              +{n}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect className="w-40" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Lead source">
          <option value="">All lead sources</option>
          {data?.sources.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </NativeSelect>
      </div>

      {error ? (
        <ErrorBlock message={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Card className="text-muted-foreground items-center p-8 text-sm">Loading analytics…</Card>
      ) : (
        <div className={cn('space-y-4 transition-opacity', loading && 'opacity-50')}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="New leads" value={number(data.totals.leads)} description={period} icon={UserPlus} tone="accent" />
            <StatCard label="Calls" value={number(data.totals.total)} description={`${answerRate}% answered, ${period}`} icon={PhoneCall} tone="primary" />
            <StatCard label="Missed inbound" value={number(data.totals.missed)} description={period} icon={PhoneMissed} tone={data.totals.missed ? 'danger' : 'info'} />
            <StatCard label="Talk time" value={talkTime(data.totals.seconds)} description={`On answered calls, ${period}`} icon={Clock} tone="info" />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <TimeChart
              title="New leads"
              subtitle={`Leads ${per}, ${period}`}
              rows={withLabels(data.leadsOverTime)}
              series={[{ key: 'leads', name: 'Leads', color: 'var(--in)' }]}
              empty="No new leads match these filters."
            />
            <TimeChart
              title="Calls"
              subtitle={`Inbound and outbound ${per} (lead source does not apply)`}
              rows={withLabels(data.callsOverTime)}
              series={[
                { key: 'inbound', name: 'Inbound', color: 'var(--in)' },
                { key: 'outbound', name: 'Outbound', color: 'var(--out)' },
              ]}
              empty="No calls match these filters."
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Breakdown title="Leads by number" subtitle={`New leads, ${period}`} rows={data.leadsByNumber} empty="No new leads match these filters." />
            <Breakdown title="Leads by source" subtitle={`New leads, ${period}`} rows={data.leadsBySource} empty="No new leads match these filters." />
            <Breakdown title="Call results" subtitle={`All calls, ${period}`} rows={data.callsByResult} empty="No calls match these filters." />
          </div>
        </div>
      )}
    </section>
  )
}
