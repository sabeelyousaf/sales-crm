'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowLeft, BellOff, ExternalLink, Info, Loader2, MessageSquare, Paperclip, Phone, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api-client'
import { formatPhone } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { ChatAvatar, chatName } from './chats-page'
import { ErrorBlock, Pill } from './controls'
import { formatDateTime } from './format'
import { RowsSkeleton } from './skeletons'
import { dayLabel, merge, time } from './sms-panel'
import { useZoomPhone } from './zoom-phone'

const MAX = 500
const REFRESH_MS = 8_000

/** One conversation: the latest 20 messages, older ones on scrolling up, and the reply box. */
export default function ChatThread({ chat, number, canSend, connect, onBack, onSent }) {
  const phone = useZoomPhone()
  const sessions = chat.sessions.join(',')
  const [state, setState] = useState({ loading: Boolean(sessions), error: null, messages: [], cursor: null, optedOut: false })
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef(null)
  const inputRef = useRef(null)
  const olderBusy = useRef(false)
  const olderLoaded = useRef(false)
  const atBottom = useRef(true)
  // Distance from the bottom to restore after older messages are added above
  const keepFromBottom = useRef(null)

  const load = useCallback(
    async ({ sync = false } = {}) => {
      if (!sessions) return
      try {
        const page = await api('/api/chats/messages', { query: { sessions, sync: sync ? 1 : undefined } })
        setState((s) => ({
          loading: false,
          error: null,
          optedOut: page.optedOut,
          // Once older pages are on screen they stay, and so does their cursor
          messages: olderLoaded.current ? merge(s.messages, page.messages) : merge(s.messages.filter((m) => m.pending), page.messages),
          cursor: olderLoaded.current ? s.cursor : page.cursor,
        }))
      } catch (err) {
        setState((s) => (s.messages.length ? s : { ...s, loading: false, error: err.message || 'Could not load messages' }))
      }
    },
    [sessions],
  )

  useEffect(() => {
    let stopped = false
    // Saved messages first, then whatever Zoom has that the CRM does not
    load().then(() => !stopped && load({ sync: true }))
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [load])

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    if (keepFromBottom.current !== null) el.scrollTop = el.scrollHeight - keepFromBottom.current
    else if (atBottom.current) el.scrollTop = el.scrollHeight
    keepFromBottom.current = null
  }, [state.messages])

  const loadOlder = async () => {
    const el = scrollRef.current
    if (!el || olderBusy.current || !state.cursor) return
    olderBusy.current = true
    setLoadingOlder(true)
    try {
      const page = await api('/api/chats/messages', { query: { sessions, beforeAt: state.cursor.at, beforeId: state.cursor.id } })
      olderLoaded.current = true
      keepFromBottom.current = el.scrollHeight - el.scrollTop
      setState((s) => ({ ...s, messages: merge(page.messages, s.messages), cursor: page.cursor }))
    } catch (err) {
      toast.error(err.message || 'Could not load older messages')
    } finally {
      olderBusy.current = false
      setLoadingOlder(false)
    }
  }

  const send = async (e) => {
    e?.preventDefault()
    const message = text.trim()
    if (!message || sending) return
    const id = `pending-${Date.now()}`
    atBottom.current = true
    setSending(true)
    setText('')
    setState((s) => ({ ...s, messages: [...s.messages, { id, pending: true, direction: 'out', body: message, at: new Date().toISOString(), attachments: 0 }] }))
    try {
      const sent = await api('/api/chats', { method: 'POST', body: { ...(sessions ? { sessions: chat.sessions } : { number }), leadId: chat.lead?.id, message } })
      setState((s) => ({
        ...s,
        messages: merge(s.messages.filter((m) => m.id !== id), [{ id: String(sent.message_id || `sent-${id}`), direction: 'out', body: message, at: sent.date_time || new Date().toISOString(), status: 'sent', attachments: 0 }]),
      }))
      onSent()
    } catch (err) {
      // Nothing typed is lost when a send fails
      setState((s) => ({ ...s, messages: s.messages.filter((m) => m.id !== id) }))
      setText((t) => t || message)
      toast.error(err.message || 'Could not send the message')
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  const name = chatName(chat)
  const pretty = formatPhone(chat.phone)
  let lastDay = null

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <Button variant="ghost" size="icon" className="md:hidden" onClick={onBack} aria-label="Back to chats">
          <ArrowLeft />
        </Button>
        <ChatAvatar chat={chat} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-semibold">{name}</h2>
            {chat.lead && <Pill value={chat.lead.status} />}
          </div>
          <p className="text-muted-foreground truncate text-xs">{chat.lead ? (name === pretty ? 'Lead' : pretty) : 'Not one of your leads'}</p>
        </div>
        {phone.enabled && (
          <Button variant="ghost" size="icon" onClick={() => phone.call(`+${chat.phone}`)} aria-label={`Call ${name}`} title="Call">
            <Phone />
          </Button>
        )}
        {chat.lead && (
          <Button variant="outline" size="sm" asChild>
            <Link href={`/leads/${chat.lead.id}`}>
              <ExternalLink /> <span className="hidden sm:inline">Open lead</span>
            </Link>
          </Button>
        )}
      </header>

      <div
        ref={scrollRef}
        data-chat-messages
        className="bg-muted/30 min-h-0 flex-1 overflow-y-auto px-4 py-4"
        onScroll={(e) => {
          const box = e.currentTarget
          atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40
          if (box.scrollTop < 60) loadOlder()
        }}
      >
        {state.loading ? (
          <RowsSkeleton rows={5} />
        ) : state.error ? (
          <ErrorBlock message={state.error} onRetry={() => load()} />
        ) : !state.messages.length ? (
          <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 text-sm">
            <MessageSquare className="size-7" aria-hidden="true" />
            {sessions ? 'No saved messages in this chat.' : `Write your first message to ${name}.`}
          </div>
        ) : (
          <>
            {state.cursor && (
              <button type="button" onClick={loadOlder} disabled={loadingOlder} className="text-muted-foreground hover:text-foreground mb-2 flex w-full cursor-pointer items-center justify-center gap-2 text-xs">
                {loadingOlder && <Loader2 className="size-3.5 animate-spin" />}
                {loadingOlder ? 'Loading older messages…' : 'Load older messages'}
              </button>
            )}
            <ol className="space-y-2.5">
              {state.messages.map((m) => {
                const day = dayLabel(m.at)
                const showDay = day !== lastDay
                lastDay = day
                const out = m.direction === 'out'
                return (
                  <li key={m.id}>
                    {showDay && (
                      <p className="my-3 text-center">
                        <span className="bg-card text-muted-foreground rounded-full border px-2.5 py-0.5 text-[11px] font-medium">{day}</span>
                      </p>
                    )}
                    <div className={cn('flex', out ? 'justify-end' : 'justify-start')}>
                      <div
                        className={cn(
                          'max-w-[80%] rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap shadow-xs lg:max-w-[65%]',
                          out ? 'rounded-br-sm bg-[#2f4058] text-white dark:bg-[#4f7489]' : 'bg-card rounded-bl-sm border',
                          m.pending && 'opacity-60',
                        )}
                        title={formatDateTime(m.at)}
                      >
                        {m.body}
                        {m.attachments > 0 && (
                          <span className={cn('mt-1 flex items-center gap-1 text-xs', out ? 'text-white/75' : 'text-muted-foreground')}>
                            <Paperclip className="size-3" /> {m.attachments} attachment{m.attachments > 1 ? 's' : ''} (open in Zoom)
                          </span>
                        )}
                        <span className={cn('mt-0.5 block text-right text-[10px]', out ? 'text-white/70' : 'text-muted-foreground')}>
                          {m.pending ? 'Sending…' : time(m.at)}
                          {out && m.status && !/^(sent|delivered)$/i.test(m.status) ? ` · ${m.status.replace(/_/g, ' ')}` : ''}
                        </span>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ol>
          </>
        )}
      </div>

      <footer className="border-t p-3">
        {state.optedOut ? (
          <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <BellOff className="mt-0.5 size-4 shrink-0" /> This person&apos;s last message was STOP, so they have opted out of texts. Call or email them instead.
          </p>
        ) : !canSend ? (
          <div className="bg-muted text-muted-foreground flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm">
            <Info className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              {connect ? `Connect this number's Zoom login to reply from here.` : `${formatPhone(number)} can only receive texts here. Reply from the Zoom app.`}
            </span>
            {connect}
          </div>
        ) : (
          <form onSubmit={send} className="bg-card focus-within:border-ring focus-within:ring-ring/30 flex items-end gap-2 rounded-2xl border p-2 shadow-xs transition-shadow focus-within:ring-[3px]">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e)
              }}
              rows={1}
              placeholder="Type a message…"
              aria-label="Message"
              className="placeholder:text-muted-foreground field-sizing-content max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none"
            />
            {text.length > MAX - 100 && <span className="text-muted-foreground pb-2.5 text-xs tabular-nums">{text.length}/{MAX}</span>}
            <Button type="submit" size="icon" className="rounded-full" disabled={sending || !text.trim()} aria-label="Send" title="Send (Enter). Shift+Enter for a new line">
              {sending ? <Loader2 className="animate-spin" /> : <Send />}
            </Button>
          </form>
        )}
      </footer>
    </div>
  )
}
