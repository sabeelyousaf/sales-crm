'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import { toneClass } from './format'

/** Native select styled like the text inputs; keeps forms simple and keyboard friendly. */
export function NativeSelect({ className, children, ...props }) {
  return (
    <select
      className={cn(
        'border-input dark:bg-input/30 h-9 w-full cursor-pointer rounded-md border bg-white px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  )
}

export function Pill({ value, label, className }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', toneClass(value), className)}>
      {label ?? value}
    </span>
  )
}

/** Search box that reports changes after the user stops typing. */
export function SearchInput({ value, onChange, placeholder = 'Search…', className }) {
  const [text, setText] = useState(value ?? '')
  useEffect(() => {
    const t = setTimeout(() => text !== value && onChange(text), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  return (
    <div className={cn('relative w-full sm:w-64', className)}>
      <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="pl-8" aria-label={placeholder} />
    </div>
  )
}

const PAGE_SIZES = [10, 25, 50, 100]

/** Page numbers to show: first, last, current ±1, with null for gaps. */
function pageList(page, pages) {
  const want = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages))
  const sorted = [...want].sort((x, y) => x - y)
  const out = []
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push(null)
    out.push(n)
  })
  return out
}

export function Pager({ page, pageSize, total, onPage, onPageSize }) {
  if (!total) return null
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  return (
    <nav aria-label="Pagination" className="flex flex-col gap-3 px-1 pt-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-muted-foreground flex items-center gap-3 text-xs">
        <span>
          Showing <span className="text-foreground font-semibold">{from}–{to}</span> of <span className="text-foreground font-semibold">{total}</span>
        </span>
        {onPageSize && (
          <label className="flex items-center gap-1.5">
            Rows
            <NativeSelect value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className="h-8 w-[4.5rem] px-2 text-xs" aria-label="Rows per page">
              {[...new Set([...PAGE_SIZES, pageSize])].sort((x, y) => x - y).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
      </div>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft />
        </Button>
        {pageList(page, pages).map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} className="text-muted-foreground px-1 text-xs">
              …
            </span>
          ) : (
            <Button
              key={n}
              size="icon-sm"
              variant={n === page ? 'default' : 'ghost'}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => n !== page && onPage(n)}
              className="text-xs tabular-nums"
            >
              {n}
            </Button>
          ),
        )}
        <Button variant="outline" size="icon-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight />
        </Button>
      </div>
    </nav>
  )
}

export function LoadingBlock({ label = 'Loading…' }) {
  return (
    <div className="text-muted-foreground flex min-h-40 items-center justify-center gap-2 text-sm">
      <Loader2 className="size-4 animate-spin" /> {label}
    </div>
  )
}

export function ErrorBlock({ message, onRetry }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
      <p className="text-sm text-red-700 dark:text-red-300">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Delete', onConfirm }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction className="bg-red-600 bg-none text-white hover:bg-red-700 hover:text-white" onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function PageToolbar({ children, actions }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}
