'use client'

import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** Wrapper that tells assistive tech the region is loading. */
function Loading({ label = 'Loading', className, children }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  )
}

// Fixed, varied widths so rows don't look machine-identical (and render the same on server and client)
const W = ['w-3/4', 'w-1/2', 'w-2/3', 'w-5/6', 'w-3/5', 'w-2/5']
const w = (i) => W[i % W.length]

export function TableSkeleton({ rows = 6, columns = 6, checkbox = false, label = 'Loading records' }) {
  return (
    <Loading label={label}>
      <div className="w-full overflow-hidden">
        <div className="flex items-center gap-4 border-b px-3 py-3">
          {checkbox && <Skeleton className="size-4 shrink-0 rounded-sm" />}
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={cn('h-3', c === 0 ? 'w-28 flex-[2]' : 'w-16 flex-1')} />
          ))}
        </div>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex items-center gap-4 border-b px-3 py-3.5 last:border-0">
            {checkbox && <Skeleton className="size-4 shrink-0 rounded-sm" />}
            <div className="flex-[2] space-y-1.5">
              <Skeleton className={cn('h-3.5', w(r))} />
              <Skeleton className={cn('h-3', w(r + 3), 'max-w-28')} />
            </div>
            {Array.from({ length: columns - 1 }, (_, c) => (
              <div key={c} className="flex-1">
                <Skeleton className={cn('h-3.5', c === 1 ? 'h-5 w-16 rounded-full' : w(r + c))} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Loading>
  )
}

export function RowsSkeleton({ rows = 4, withIcon = false, trailing = false, className }) {
  return (
    <div className={className}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b py-3 last:border-0">
          {withIcon && <Skeleton className="size-5 shrink-0 rounded-full" />}
          <div className="flex-1 space-y-1.5">
            <Skeleton className={cn('h-3.5', w(i))} />
            <Skeleton className={cn('h-3', w(i + 2), 'max-w-48')} />
          </div>
          {trailing && <Skeleton className="h-4 w-16 shrink-0" />}
        </div>
      ))}
    </div>
  )
}

export function StatCardsSkeleton({ count = 4 }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="flex-row items-center justify-between p-4">
          <div className="flex-1 space-y-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-28" />
            <Skeleton className={cn('h-3', w(i))} />
          </div>
          <Skeleton className="size-12 rounded-lg" />
        </Card>
      ))}
    </div>
  )
}

function CardSkeleton({ title = 'w-32', subtitle = true, children, className }) {
  return (
    <Card className={cn('gap-0 p-4', className)}>
      <Skeleton className={cn('h-4', title)} />
      {subtitle && <Skeleton className="mt-2 mb-3 h-3 w-48" />}
      {children}
    </Card>
  )
}

function ChartSkeleton() {
  const bars = ['h-3/4', 'h-1/4', 'h-1/2', 'h-2/3', 'h-1/3', 'h-5/6']
  return (
    <CardSkeleton title="w-36">
      <div className="flex h-56 items-end gap-4 px-4 pt-4">
        {bars.map((h, i) => (
          <Skeleton key={i} className={cn('flex-1 rounded-b-none', h)} />
        ))}
      </div>
    </CardSkeleton>
  )
}

export function DashboardSkeleton() {
  return (
    <Loading label="Loading dashboard" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-4 w-36" />
        </div>
        <Skeleton className="h-9 w-40" />
      </div>
      <StatCardsSkeleton count={8} />
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
      <CardSkeleton title="w-40">
        <RowsSkeleton rows={3} trailing />
      </CardSkeleton>
      <div className="grid gap-4 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <CardSkeleton key={i} subtitle={false} className="pt-4">
            <RowsSkeleton rows={4} trailing={i === 1} className="mt-2" />
          </CardSkeleton>
        ))}
      </div>
    </Loading>
  )
}

/** Lead / contact / deal detail page. */
export function DetailSkeleton({ stages = false, extraList = false }) {
  return (
    <Loading label="Loading details" className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-4 w-24" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-4 w-40" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-20" />
          </div>
        </div>
      </div>
      {stages && (
        <CardSkeleton title="w-16" subtitle={false}>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[24, 28, 20, 26, 24, 24].map((n, i) => (
              <Skeleton key={i} className="h-7 rounded-full" style={{ width: `${n * 4}px` }} />
            ))}
          </div>
        </CardSkeleton>
      )}
      <CardSkeleton title="w-28" subtitle={false}>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="space-y-1.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className={cn('h-4', w(i))} />
            </div>
          ))}
        </div>
      </CardSkeleton>
      {extraList && (
        <CardSkeleton title="w-24" subtitle={false}>
          <RowsSkeleton rows={2} trailing className="mt-1" />
        </CardSkeleton>
      )}
      <ActivitySkeleton />
    </Loading>
  )
}

export function ActivitySkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <CardSkeleton title="w-32" subtitle={false}>
        <RowsSkeleton rows={3} withIcon className="mt-2" />
      </CardSkeleton>
      <CardSkeleton title="w-16" subtitle={false}>
        <Skeleton className="mt-3 h-16 w-full" />
        <RowsSkeleton rows={2} className="mt-2" />
      </CardSkeleton>
    </div>
  )
}

export function BoardSkeleton({ columns = 6 }) {
  return (
    <Loading label="Loading pipeline" className="-mx-4 flex min-h-0 flex-1 gap-3 overflow-hidden px-4 pb-2 lg:-mx-6 lg:px-6">
      {Array.from({ length: columns }, (_, c) => (
        <div key={c} className="bg-muted/60 flex w-72 shrink-0 flex-col gap-2 rounded-xl border p-2">
          <div className="space-y-1.5 px-1.5 pt-1 pb-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-20" />
          </div>
          {Array.from({ length: [2, 1, 2, 1, 1, 1][c % 6] }, (_, i) => (
            <div key={i} className="bg-card space-y-2.5 rounded-lg border p-3">
              <Skeleton className={cn('h-3.5', w(c + i))} />
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-5 w-20" />
              <div className="flex justify-between">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </Loading>
  )
}

export function MemberSkeleton() {
  return (
    <Loading label="Loading team member" className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>
      </div>
      <StatCardsSkeleton count={4} />
      <CardSkeleton title="w-32" subtitle={false}>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="space-y-1.5 rounded-lg border px-3 py-2">
              <Skeleton className="h-5 w-8" />
              <Skeleton className="h-3 w-16" />
            </div>
          ))}
        </div>
      </CardSkeleton>
      <div className="grid gap-4 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <CardSkeleton key={i} subtitle={false}>
            <RowsSkeleton rows={3} trailing={i === 1} className="mt-2" />
          </CardSkeleton>
        ))}
      </div>
      <CardSkeleton title="w-32" subtitle={false}>
        <RowsSkeleton rows={4} withIcon className="mt-2" />
      </CardSkeleton>
    </Loading>
  )
}

export function ProfileSkeleton() {
  const form = (fields) => (
    <Card className="gap-0 p-5">
      <Skeleton className="mb-5 h-4 w-28" />
      <div className="space-y-4">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
        <Skeleton className="h-9 w-32" />
      </div>
    </Card>
  )
  return (
    <Loading label="Loading profile" className="mx-auto grid max-w-4xl gap-4 lg:grid-cols-2">
      <Card className="flex-row items-center gap-3 p-5 lg:col-span-2">
        <div className="space-y-2">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-4 w-56" />
        </div>
        <Skeleton className="h-5 w-20 rounded-full" />
      </Card>
      {form(3)}
      {form(3)}
      <Card className="flex-row items-center gap-3 p-5 lg:col-span-2">
        <Skeleton className="size-6 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-3 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-20" />
      </Card>
    </Loading>
  )
}

/** Placeholder for the whole app frame while the session is restored. */
export function ShellSkeleton() {
  return (
    <Loading label="Loading Insurance CareRCM" className="bg-background flex h-screen overflow-hidden">
      <div className="bg-sidebar hidden w-60 shrink-0 flex-col gap-2 border-r p-4 lg:flex">
        <div className="mb-4 flex items-center gap-2.5">
          <Skeleton className="size-9 rounded-lg" />
          <Skeleton className="h-5 w-28" />
        </div>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="bg-card flex h-16 items-center gap-3 border-b px-6">
          <Skeleton className="h-5 w-40" />
          <div className="ml-auto flex items-center gap-3">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-8 w-32" />
          </div>
        </div>
        <div className="p-6">
          <StatCardsSkeleton count={4} />
        </div>
      </div>
    </Loading>
  )
}
