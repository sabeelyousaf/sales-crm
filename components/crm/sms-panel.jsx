'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { BellOff, Loader2, MessageSquare, Paperclip, RefreshCw, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api-client'
import { cn } from '@/lib/utils'
import { InfoCard } from './detail-layout'
import { NativeSelect } from './controls'
import { RowsSkeleton } from './skeletons'
import { formatDateTime } from './format'

const MAX = 500
/** Messages shown at first, and added each time the reader scrolls to the top */
const STEP = 30

/** One list, oldest first; a message seen again replaces the earlier copy. */
export const merge = (current, incoming) =>
  [...new Map([...current, ...incoming].map((m) => [m.id, m])).values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))

export function dayLabel(iso) {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date(Date.now() - 86_400_000)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

export const time = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** Zoom Phone SMS with this record's phone number. link: { leadId } | { contactId } | { dealId } */
export default function SmsPanel({ link }) {
  const key = JSON.stringify(link)
  const [state, setState] = useState({ loading: true, error: null, messages: [], senders: [], hasPhone: true, zoomConfigured: true })
  const [from, setFrom] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const scrollRef = useRef(null)
  const [visible, setVisible] = useState(STEP)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const olderBusy = useRef(false)
  // Distance from the bottom to restore after older messages are added above
  const keepFromBottom = useRef(null)
  // `cursor` marks where the saved history continues; null once it is all here
  const apply = useCallback((data) => {
    setState((s) => ({
      loading: false,
      error: null,
      hasPhone: true,
      ...data,
      messages: merge(s.messages, data.messages),
      // Older pages already fetched must not be asked for again
      cursor: s.olderLoaded ? s.cursor : data.cursor,
      olderLoaded: s.olderLoaded,
    }))
  }, [])

  const load = useCallback(async ({ savedFirst = false } = {}) => {
    try {
      if (savedFirst) {
        // Saved history shows at once; Zoom is then asked for anything newer
        const saved = await api('/api/sms', { query: { ...JSON.parse(key), saved: 1 } })
        if (saved.messages.length) apply(saved)
      }
      const data = await api('/api/sms', { query: JSON.parse(key) })
      apply(data)
      setFrom((f) => f || data.defaultFrom || '')
    } catch (err) {
      // Saved messages already on screen stay there
      setState((s) => (s.partial ? { ...s, partial: false, zoomFailed: true } : { ...s, loading: false, error: err.message || 'Could not load messages' }))
    }
  }, [key, apply])

  useEffect(() => {
    load({ savedFirst: true })
  }, [load])

  const shown = state.messages.slice(-visible)
  const hasOlder = state.messages.length > visible || Boolean(state.cursor)
  const newestId = state.messages.at(-1)?.id

  // The box opens at the latest message and stays there, whatever loads around
  // it, until the reader scrolls up
  const atBottom = useRef(true)
  useLayoutEffect(() => {
    atBottom.current = true // a new latest message is always brought into view
  }, [newestId])
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && atBottom.current && keepFromBottom.current === null) el.scrollTop = el.scrollHeight
  }, [state.messages, visible])

  // After adding older messages, stay on the ones being read
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && keepFromBottom.current !== null) el.scrollTop = el.scrollHeight - keepFromBottom.current
    keepFromBottom.current = null
  }, [visible, state.messages.length])

  const showOlder = async () => {
    const el = scrollRef.current
    if (!el || olderBusy.current || !hasOlder) return
    // Messages already fetched are shown before asking the server for more
    if (state.messages.length > visible) {
      keepFromBottom.current = el.scrollHeight - el.scrollTop
      setVisible((v) => v + STEP)
      return
    }
    olderBusy.current = true
    setLoadingOlder(true)
    try {
      const page = await api('/api/sms', { query: { ...JSON.parse(key), beforeAt: state.cursor.at, beforeId: state.cursor.id } })
      keepFromBottom.current = el.scrollHeight - el.scrollTop
      setState((s) => ({ ...s, messages: merge(page.messages, s.messages), cursor: page.cursor, olderLoaded: true }))
      setVisible((v) => v + page.messages.length)
    } catch (err) {
      toast.error(err.message || 'Could not load older messages')
    } finally {
      olderBusy.current = false
      setLoadingOlder(false)
    }
  }

  const refresh = async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }

  const send = async (e) => {
    e.preventDefault()
    if (!text.trim() || !from) return
    setSending(true)
    try {
      const r = await api('/api/sms', { method: 'POST', body: { ...JSON.parse(key), from, message: text } })
      // Show it straight away; Zoom's history catches up on the next refresh
      setState((s) => ({
        ...s,
        messages: [
          ...s.messages,
          { id: r.message_id || `local-${Date.now()}`, direction: 'out', body: text.trim(), at: r.date_time || new Date().toISOString(), companyNumber: from, senderName: 'You', status: 'sent', attachments: 0 },
        ],
      }))
      setText('')
      toast.success('SMS sent')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSending(false)
    }
  }

  const canSend = state.zoomConfigured && state.hasPhone && state.senders.length > 0

  let lastDay = null
  return (
    <InfoCard
      title="Text messages"
      action={
        state.hasPhone &&
        state.zoomConfigured && (
          <Button variant="ghost" size="sm" onClick={refresh} disabled={refreshing || state.loading} title="Check Zoom for new messages">
            <RefreshCw className={cn(refreshing && 'animate-spin')} /> Refresh
          </Button>
        )
      }
    >
      {state.loading ? (
        <RowsSkeleton rows={3} className="mt-2" />
      ) : state.error ? (
        <p className="text-muted-foreground py-4 text-sm">Couldn&apos;t load messages: {state.error}</p>
      ) : !state.zoomConfigured ? (
        <p className="text-muted-foreground py-4 text-sm">Zoom isn&apos;t connected. Add the ZOOM_* settings to text from here.</p>
      ) : !state.hasPhone ? (
        <p className="text-muted-foreground py-4 text-sm">Add a phone number to text this person.</p>
      ) : (
        <>
          <div
            ref={scrollRef}
            onScroll={(e) => {
              const box = e.currentTarget
              atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40
              if (box.scrollTop < 40) showOlder()
            }}
            className="bg-muted/30 mt-2 max-h-96 overflow-y-auto rounded-md border p-3"
          >
            {hasOlder && (
              <button type="button" onClick={showOlder} disabled={loadingOlder} className="text-muted-foreground hover:text-foreground mb-2 flex w-full items-center justify-center gap-2 text-xs">
                {loadingOlder ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {loadingOlder ? 'Loading older messages…' : 'Load older messages'}
              </button>
            )}
            {state.messages.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <span className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-full">
                  <MessageSquare className="size-5" />
                </span>
                <p className="text-muted-foreground text-sm">No texts with this number yet.</p>
              </div>
            ) : (
              <ol className="space-y-2">
                {shown.map((m) => {
                  const day = dayLabel(m.at)
                  const showDay = day !== lastDay
                  lastDay = day
                  const out = m.direction === 'out'
                  return (
                    <li key={m.id}>
                      {showDay && <p className="text-muted-foreground my-2 text-center text-[11px] font-medium">{day}</p>}
                      <div className={cn('flex', out ? 'justify-end' : 'justify-start')}>
                        <div
                          className={cn(
                            'max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words',
                            out ? 'rounded-br-sm bg-[#2f4058] text-white dark:bg-[#4f7489]' : 'bg-card rounded-bl-sm border',
                          )}
                          title={formatDateTime(m.at)}
                        >
                          {m.body}
                          {m.attachments > 0 && (
                            <span className={cn('mt-1 flex items-center gap-1 text-xs', out ? 'text-white/75' : 'text-muted-foreground')}>
                              <Paperclip className="size-3" /> {m.attachments} attachment{m.attachments > 1 ? 's' : ''} (open in Zoom)
                            </span>
                          )}
                        </div>
                      </div>
                      <p className={cn('text-muted-foreground mt-0.5 px-1 text-[11px]', out ? 'text-right' : 'text-left')}>
                        {time(m.at)}
                        {out && m.senderName ? ` · ${m.senderName}` : ''}
                        {out && m.status && m.status !== 'sent' && m.status !== 'delivered' ? ` · ${m.status}` : ''}
                      </p>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>

          {state.partial ? (
            <p className="text-muted-foreground mt-2 flex items-center gap-2 text-xs">
              <Loader2 className="size-3.5 animate-spin" /> Checking Zoom for newer messages…
            </p>
          ) : state.zoomFailed ? (
            <p className="text-muted-foreground mt-2 text-xs">Showing saved messages. Zoom could not be reached; use Refresh to try again.</p>
          ) : state.optedOut ? (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <BellOff className="mt-0.5 size-4 shrink-0" />
              <span>
                This person replied <strong>STOP</strong> and has opted out of texts. Carriers block messages to them until they text{' '}
                <strong>START</strong>. Call or email them instead.
              </span>
            </div>
          ) : canSend ? (
            <form onSubmit={send} className="mt-3 space-y-2">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e)
                }}
                rows={2}
                placeholder="Write a text message…"
                aria-label="Message"
                className="border-input dark:bg-input/30 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 w-full resize-y rounded-md border bg-white px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <NativeSelect className="h-8 min-w-0 flex-1 text-xs sm:max-w-72" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Send from">
                  {state.senders.map((s) => (
                    <option key={s.number} value={s.number}>
                      From {s.label}
                    </option>
                  ))}
                </NativeSelect>
                <span className={cn('text-muted-foreground ml-auto text-xs tabular-nums', text.length > MAX - 40 && 'text-amber-600')}>
                  {text.length}/{MAX}
                </span>
                <Button type="submit" size="sm" disabled={sending || !text.trim() || !from}>
                  {sending ? <Loader2 className="animate-spin" /> : <Send />} Send
                </Button>
              </div>
            </form>
          ) : (
            <p className="text-muted-foreground mt-2 text-xs">No company number can send texts from the CRM. The Zoom account owner needs an SMS-enabled number.</p>
          )}
        </>
      )}
    </InfoCard>
  )
}
