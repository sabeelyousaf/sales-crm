'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarDays, Hash, Loader2, MessagesSquare, Search, SquarePen, UserRound, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api } from '@/lib/api-client'
import { LEAD_STATUSES } from '@/lib/crm'
import { formatPhone } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { useAssignableUsers, useCurrentUser, useList } from './hooks'
import ChatCompose from './chat-compose'
import ChatThread from './chat-thread'
import { ErrorBlock, NativeSelect, Pill, SearchInput } from './controls'
import { dayStart, formatDate, personName, recentMonths } from './format'
import { RowsSkeleton } from './skeletons'
import { dayLabel, time } from './sms-panel'
import { ConnectZoom, useZoomResult } from './zoom-connect'

const NUMBER_KEY = 'chatsNumber'
const REFRESH_MS = 20_000
const REPLIES = [
  { value: '', label: 'All' },
  { value: 'needed', label: 'Needs reply' },
  { value: 'sent', label: 'Replied' },
]

/** Days become instants, so a day means the viewer's own day */
const toQuery = (f) => ({ ...f, from: dayStart(f.from), to: dayStart(f.to, 1) })

/** Imported leads are named after their number; show just the number, formatted. */
export const chatName = (chat) => (chat.lead && !/^zoom (sms|caller) \+?\d/i.test(chat.lead.name) ? chat.lead.name : formatPhone(chat.phone))

export function ChatAvatar({ chat, className }) {
  const name = chatName(chat)
  return (
    <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-[#2f4058] to-[#6f97ab] text-xs font-semibold text-white', className)}>
      {name.startsWith('+') ? <UserRound className="size-[45%]" aria-hidden="true" /> : name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
    </span>
  )
}

function Centered({ icon: Icon, title, description, children }) {
  return (
    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
      <span className="bg-muted text-muted-foreground mb-3 flex size-14 items-center justify-center rounded-full">
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-muted-foreground mt-1 max-w-64 text-xs">{description}</p>
      {children}
    </div>
  )
}

/** Month shortcut plus from / to days, matched against each chat's latest message. */
function DateFilter({ from, to, onChange }) {
  const months = recentMonths()
  const month = months.find((m) => m.from === from && m.to === to)
  const day = (v) => formatDate(dayStart(v))
  const label = month ? month.label : from && to ? `${day(from)} – ${day(to)}` : from ? `From ${day(from)}` : to ? `Until ${day(to)}` : 'Any date'
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Dates: ${label}`}
          className={cn(
            'flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs shadow-xs transition-colors',
            from || to ? 'bg-primary text-primary-foreground border-transparent' : 'dark:bg-input/30 hover:bg-muted bg-white',
          )}
        >
          <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3">
        <label className="block space-y-1 text-xs font-medium">
          <span>Month</span>
          <NativeSelect
            value={month?.value ?? ''}
            onChange={(e) => {
              const m = months.find((x) => x.value === e.target.value)
              onChange({ from: m?.from ?? '', to: m?.to ?? '' })
            }}
          >
            <option value="">{(from || to) && !month ? 'Custom dates' : 'All months'}</option>
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </NativeSelect>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 space-y-1 text-xs font-medium">
            <span>From</span>
            <Input type="date" className="px-2" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} />
          </label>
          <label className="min-w-0 space-y-1 text-xs font-medium">
            <span>To</span>
            <Input type="date" className="px-2" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} />
          </label>
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-muted-foreground text-[11px]">By each chat&apos;s latest message</p>
          <Button size="sm" variant="ghost" disabled={!from && !to} onClick={() => onChange({ from: '', to: '' })}>
            Clear
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Pick a lead to text; the search runs on the server. */
function NewChat({ open, onOpenChange, onPick }) {
  const [search, setSearch] = useState('')
  const [state, setState] = useState({ loading: true, items: [] })
  useEffect(() => {
    if (!open) return
    let stale = false
    setState((s) => ({ ...s, loading: true }))
    api('/api/leads', { query: { search, pageSize: 20 } })
      .then((items) => !stale && setState({ loading: false, items }))
      .catch((err) => !stale && setState({ loading: false, items: [], error: err.message }))
    return () => {
      stale = true
    }
  }, [open, search])
  const leads = state.items.filter((l) => l.phone)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New message</DialogTitle>
          <DialogDescription>Choose the lead you want to text.</DialogDescription>
        </DialogHeader>
        <SearchInput value={search} onChange={setSearch} placeholder="Search leads…" className="sm:w-full" />
        <div className={cn('max-h-80 overflow-y-auto transition-opacity', state.loading && 'opacity-50')}>
          {state.error ? (
            <p className="text-muted-foreground py-6 text-center text-sm">{state.error}</p>
          ) : leads.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">{state.loading ? 'Searching…' : 'No leads with a phone number found.'}</p>
          ) : (
            leads.map((l) => (
              <button key={l.id} type="button" onClick={() => onPick(l)} className="hover:bg-muted flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left">
                <ChatAvatar chat={{ phone: l.phone, lead: l }} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{chatName({ phone: l.phone, lead: l })}</span>
                  <span className="text-muted-foreground block truncate text-xs">{formatPhone(l.phone)}</span>
                </span>
                <Pill value={l.status} />
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default function ChatsPage() {
  const me = useCurrentUser()
  useZoomResult()
  const [numbers, setNumbers] = useState({ loading: true, error: null, items: [] })
  const [number, setNumber] = useState('')
  const [filters, setFilters] = useState({ search: '', status: '', reply: '', from: '', to: '' })
  const [list, setList] = useState({ loading: true, error: null, items: [], cursor: null })
  const [loadingMore, setLoadingMore] = useState(false)
  const [active, setActive] = useState(null)
  const [picking, setPicking] = useState(false)
  const [composing, setComposing] = useState(false)
  // Counts filter changes, so a slow answer to an old filter is dropped
  const run = useRef(0)
  const moreBusy = useRef(false)

  const loadNumbers = useCallback(() => {
    setNumbers((s) => ({ ...s, loading: true, error: null }))
    api('/api/chats/numbers')
      .then((items) => {
        setNumbers({ loading: false, error: null, items })
        const saved = localStorage.getItem(NUMBER_KEY)
        setNumber((items.find((n) => n.number === saved) ?? items.find((n) => n.canSend) ?? items[0])?.number ?? '')
      })
      .catch((err) => setNumbers({ loading: false, error: err.message || 'Could not load your numbers', items: [] }))
  }, [])
  useEffect(loadNumbers, [loadNumbers])

  const load = useCallback(async () => {
    const id = ++run.current
    setList((s) => ({ ...s, loading: true, error: null }))
    try {
      const page = await api('/api/chats', { query: { number, ...toQuery(filters) } })
      if (id === run.current) setList({ loading: false, error: null, ...page })
    } catch (err) {
      if (id === run.current) setList({ loading: false, error: err.message || 'Could not load chats', items: [], cursor: null })
    }
  }, [number, filters])

  /** Brings new texts to the top without losing the pages already scrolled through. */
  const refresh = useCallback(async () => {
    const id = run.current
    const page = await api('/api/chats', { query: { number, ...toQuery(filters) } }).catch(() => null)
    if (!page || id !== run.current) return
    setList((s) => {
      if (!page.cursor) return { ...s, ...page }
      const fresh = new Set(page.items.map((c) => c.phone))
      const older = s.items.filter((c) => !fresh.has(c.phone) && c.at <= page.cursor.at)
      return { ...s, items: [...page.items, ...older], cursor: older.length ? s.cursor : page.cursor }
    })
    // A first text or a new Zoom session gives the open chat its sessions
    setActive((a) => (a ? { ...a, ...page.items.find((c) => c.phone === a.phone) } : a))
  }, [number, filters])

  useEffect(() => {
    if (!number) return
    load()
    const timer = setInterval(() => document.visibilityState === 'visible' && refresh(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [number, load, refresh])

  const loadMore = async () => {
    if (moreBusy.current || !list.cursor || list.loading) return
    moreBusy.current = true
    setLoadingMore(true)
    const id = run.current
    try {
      const page = await api('/api/chats', { query: { number, ...toQuery(filters), beforeAt: list.cursor.at, beforeId: list.cursor.id } })
      if (id === run.current) {
        setList((s) => {
          const have = new Set(s.items.map((c) => c.phone))
          return { ...s, items: [...s.items, ...page.items.filter((c) => !have.has(c.phone))], cursor: page.cursor }
        })
      }
    } catch {
      // Scrolling again retries
    } finally {
      moreBusy.current = false
      setLoadingMore(false)
    }
  }

  const changeNumber = (value) => {
    localStorage.setItem(NUMBER_KEY, value)
    setActive(null)
    setComposing(false)
    setList({ loading: true, error: null, items: [], cursor: null })
    setNumber(value)
  }

  const startChat = async (lead) => {
    setPicking(false)
    setComposing(false)
    const digits = lead.phone.replace(/\D/g, '')
    const phone = digits.length === 10 ? `1${digits}` : digits
    // Open the existing conversation if there is one
    const found = await api('/api/chats', { query: { number, search: phone.slice(-10) } }).catch(() => null)
    setActive(found?.items.find((c) => c.phone.slice(-10) === phone.slice(-10)) ?? { phone, sessions: [], lead: { id: lead.id, name: lead.name, status: lead.status } })
  }

  if (numbers.error) return <ErrorBlock message={numbers.error} onRetry={loadNumbers} />
  if (!numbers.loading && !numbers.items.length) {
    return <Centered icon={Hash} title="No phone number yet" description="Ask your admin or manager to give you a company number. Its chats will appear here." />
  }

  const current = numbers.items.find((n) => n.number === number)
  const canCompose = current?.canSend && (me?.role === 'ADMIN' || me?.role === 'SALES_MANAGER')
  const compose = () => {
    setActive(null)
    setComposing(true)
  }
  const filtered = Boolean(filters.search || filters.status || filters.reply || filters.from || filters.to)
  let lastDay = null

  return (
    <div className="bg-card flex h-full min-h-0 overflow-hidden rounded-xl border shadow-xs">
      <section aria-label="Conversations" className={cn('flex w-full min-w-0 shrink-0 flex-col border-r md:w-80 xl:w-96', (active || composing) && 'hidden md:flex')}>
        <div className="space-y-3 border-b p-4">
          <div className="flex items-center gap-2">
            <NativeSelect className="min-w-0 flex-1 font-medium" value={number} disabled={numbers.loading} onChange={(e) => changeNumber(e.target.value)} aria-label="Company number">
              {numbers.items.map((n) => (
                <option key={n.number} value={n.number}>
                  {formatPhone(n.number)}
                  {n.email || n.label ? ` · ${n.email || n.label}` : ''}
                  {n.canSend ? '' : ' (receive only)'}
                </option>
              ))}
            </NativeSelect>
            <Button
              variant="outline"
              size="icon"
              disabled={!current?.canSend}
              onClick={() => setPicking(true)}
              aria-label="New message"
              title={current?.canSend ? 'New message' : 'This number can only receive texts here'}
            >
              <SquarePen />
            </Button>
            {canCompose && (
              <Button variant="outline" size="icon" onClick={compose} aria-label="Text new numbers" title="Text new numbers">
                <UsersRound />
              </Button>
            )}
          </div>
          {current && (
            <p className="text-muted-foreground -mt-1 truncate px-1 text-xs" data-number-email title={current.email || undefined}>
              {[current.email || current.label, current.holder && `held by ${personName(current.holder)}`].filter(Boolean).join(' · ')}
            </p>
          )}
          {current?.canConnect && <ConnectZoom n={current} page="chats" className="w-full" />}
          <SearchInput value={filters.search} onChange={(search) => setFilters((f) => ({ ...f, search }))} placeholder="Search name or number" className="sm:w-full [&_input]:rounded-full" />
          <div className="flex items-center gap-1.5">
            {REPLIES.map((r) => (
              <button
                key={r.value}
                type="button"
                aria-pressed={filters.reply === r.value}
                onClick={() => setFilters((f) => ({ ...f, reply: r.value }))}
                className={cn(
                  'cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
                  filters.reply === r.value ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground',
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <DateFilter from={filters.from} to={filters.to} onChange={(range) => setFilters((f) => ({ ...f, ...range }))} />
            <NativeSelect className="h-7 w-auto min-w-0 shrink-0 rounded-full px-2 text-xs" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))} aria-label="Lead status">
              <option value="">Any status</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        <div
          data-chat-list
          className="min-h-0 flex-1 overflow-y-auto p-3"
          onScroll={(e) => {
            const el = e.currentTarget
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) loadMore()
          }}
        >
          {list.error ? (
            <ErrorBlock message={list.error} onRetry={load} />
          ) : list.loading && !list.items.length ? (
            <RowsSkeleton rows={7} />
          ) : !list.items.length ? (
            <Centered
              icon={filtered ? Search : MessagesSquare}
              title={filtered ? 'No chats match' : 'No chats yet'}
              description={filtered ? 'Try another search or filter.' : 'Texts to this number will appear here.'}
            />
          ) : (
            <ul className={cn('space-y-1.5 transition-opacity', list.loading && 'opacity-50')}>
              {list.items.map((c) => {
                const day = dayLabel(c.at)
                const showDay = day !== lastDay
                lastDay = day
                const selected = active?.phone === c.phone
                const waiting = c.last.direction === 'in' && !c.last.optedOut
                return (
                  <li key={c.phone}>
                    {showDay && (
                      <div className="text-muted-foreground flex items-center gap-3 py-2 text-[11px] font-medium">
                        <span className="bg-muted h-px flex-1" />
                        <span className="bg-muted rounded-full px-2.5 py-0.5">{day}</span>
                        <span className="bg-muted h-px flex-1" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setComposing(false)
                        setActive(c)
                      }}
                      aria-current={selected || undefined}
                      className={cn('flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors', selected ? 'border-accent bg-accent/10' : 'hover:bg-muted/60')}
                    >
                      <ChatAvatar chat={c} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={cn('truncate text-sm', waiting ? 'font-semibold' : 'font-medium')}>{chatName(c)}</span>
                          <span className="text-muted-foreground shrink-0 text-[11px]">{time(c.at)}</span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-2">
                          <span className={cn('min-w-0 flex-1 truncate text-xs', waiting ? 'text-foreground' : 'text-muted-foreground')}>
                            {c.last.direction === 'out' && 'You: '}
                            {c.last.body || (c.last.attachments ? 'Attachment' : 'No preview')}
                          </span>
                          {c.last.optedOut ? <Pill value="Inactive" label="Opted out" className="px-1.5 text-[10px]" /> : waiting && <span className="bg-accent size-2 shrink-0 rounded-full" title="Needs a reply" />}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {loadingMore && (
            <p className="text-muted-foreground flex items-center justify-center gap-2 py-3 text-xs">
              <Loader2 className="size-3.5 animate-spin" /> Loading more chats…
            </p>
          )}
        </div>
      </section>

      <section aria-label="Messages" className={cn('min-w-0 flex-1', !active && !composing && 'hidden md:block')}>
        {composing ? (
          <ChatCompose key={number} number={number} onBack={() => setComposing(false)} onSent={refresh} onOpen={startChat} />
        ) : active ? (
          <ChatThread key={`${number}-${active.phone}`} chat={active} number={number} canSend={Boolean(current?.canSend)} connect={current?.canConnect ? <ConnectZoom n={current} page="chats" /> : null} onBack={() => setActive(null)} onSent={refresh} />
        ) : (
          <Centered icon={MessagesSquare} title="Select a chat" description="Choose a conversation on the left to read and reply.">
            {canCompose && (
              <Button className="mt-4" onClick={compose}>
                <UsersRound /> Text new numbers
              </Button>
            )}
          </Centered>
        )}
      </section>

      <NewChat open={picking} onOpenChange={setPicking} onPick={startChat} />
    </div>
  )
}
