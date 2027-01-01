'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, CircleAlert, Loader2, Send, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { api } from '@/lib/api-client'
import { MAX_NEW_RECIPIENTS, OPT_OUT_LINE } from '@/lib/crm'
import { formatPhone } from '@/lib/phone'
import { cn } from '@/lib/utils'

const MAX = 500 - OPT_OUT_LINE.length - 1
const US_NUMBER = /^1[2-9]\d{2}[2-9]\d{6}$/
// Problems that would stop every other text too
const STOPS = ['DAILY_LIMIT', 'ZOOM_SMS_SENDER', 'ZOOM_NOT_CONFIGURED', 'ZOOM_AUTH_FAILED', 'FORBIDDEN', 'VALIDATION_ERROR']

const toDigits = (value) => {
  const d = value.replace(/\D/g, '')
  return d.length === 10 ? `1${d}` : d
}

/** Text several new numbers: each gets a private message and becomes a lead. */
export default function ChatCompose({ number, onBack, onSent, onOpen }) {
  // people: { phone, state?: 'sending' | 'sent' | 'failed', note?, leadId? }
  const [people, setPeople] = useState([])
  const [draft, setDraft] = useState('')
  const [hint, setHint] = useState('')
  const [text, setText] = useState('')
  const [consent, setConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const inputRef = useRef(null)
  const gone = useRef(false)

  useEffect(() => {
    gone.current = false
    inputRef.current?.focus()
    return () => {
      // Leaving the screen stops the texts that have not gone out yet
      gone.current = true
    }
  }, [])

  const started = people.some((p) => p.state)
  const waiting = people.filter((p) => p.state !== 'sent')
  const sentCount = people.length - waiting.length

  /** Adds typed or pasted numbers; whatever is not a number stays in the box. Returns the new list. */
  const add = (value) => {
    const next = [...people]
    const bad = []
    let note = ''
    for (const part of value.split(/[\n\r,;\t]+/).map((s) => s.trim()).filter(Boolean)) {
      const phone = toDigits(part)
      if (!US_NUMBER.test(phone)) {
        bad.push(part)
        note = 'Enter a full US or Canada number, for example 954 361 9595.'
      } else if (next.some((p) => p.phone === phone)) {
        note ||= `${formatPhone(phone)} is already added.`
      } else if (next.length >= MAX_NEW_RECIPIENTS) {
        bad.push(part)
        note = `You can text up to ${MAX_NEW_RECIPIENTS} people at once.`
      } else {
        next.push({ phone })
      }
    }
    setPeople(next)
    setDraft(bad.join(', '))
    setHint(note)
    return bad.length ? null : next
  }

  const update = (phone, change) => setPeople((list) => list.map((p) => (p.phone === phone ? { ...p, ...change } : p)))

  const send = async () => {
    const message = text.trim()
    if (sending || !message || !consent) return
    // A number still in the box counts as added
    const list = draft.trim() ? add(draft) : people
    const queue = list?.filter((p) => p.state !== 'sent') ?? []
    if (!queue.length) return
    setSending(true)
    // One by one: gentler on Zoom's limits, and each result shows as it happens
    for (const { phone } of queue) {
      if (gone.current) break
      update(phone, { state: 'sending', note: '' })
      try {
        const res = await api('/api/chats/new', { method: 'POST', body: { number, phone, message, consent: true } })
        update(phone, { state: 'sent', leadId: res.leadId, note: res.created ? 'Sent · lead added' : 'Sent · already a lead' })
      } catch (err) {
        update(phone, { state: 'failed', note: err.code && err.code !== 'INVALID_JSON' ? err.message : 'No answer from the server. Check Chats before sending again.' })
        if (STOPS.includes(err.code) || /limit|too many/i.test(err.message)) {
          setHint('Sending stopped. The people without a tick did not get the text.')
          break
        }
      }
    }
    setSending(false)
    onSent()
  }

  const reset = () => {
    setPeople([])
    setText('')
    setHint('')
    setConsent(false)
    inputRef.current?.focus()
  }

  const done = started && !sending && !waiting.length
  const total = waiting.length + (draft.trim() ? 1 : 0)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <Button variant="ghost" size="icon" onClick={onBack} disabled={sending} aria-label="Back to chats">
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Text new numbers</h2>
          <p className="text-muted-foreground truncate text-xs">From {formatPhone(number)}</p>
        </div>
        <span className="text-muted-foreground text-xs tabular-nums">
          {people.length}/{MAX_NEW_RECIPIENTS}
        </span>
      </header>

      <div className="bg-muted/30 min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <div>
          <div className="bg-card focus-within:border-ring focus-within:ring-ring/30 flex items-center gap-2 rounded-xl border px-3 shadow-xs focus-within:ring-[3px]">
            <span className="text-muted-foreground text-sm">To</span>
            <input
              ref={inputRef}
              type="tel"
              value={draft}
              disabled={sending || done}
              onChange={(e) => {
                setDraft(e.target.value)
                setHint('')
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ',') return
                e.preventDefault()
                if (draft.trim()) add(draft)
              }}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text')
                if (!/[\n\r,;\t]/.test(pasted.trim())) return
                e.preventDefault()
                add(`${draft}\n${pasted}`)
              }}
              placeholder="Type a number and press Enter"
              aria-label="Phone number"
              className="placeholder:text-muted-foreground h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
            <Button size="sm" variant="ghost" disabled={!draft.trim() || sending} onClick={() => (add(draft), inputRef.current?.focus())}>
              Add
            </Button>
          </div>
          {hint && (
            <p role="alert" className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
              {hint}
            </p>
          )}
        </div>

        {people.length ? (
          <ul className="space-y-1.5">
            {people.map((p) => (
              <li key={p.phone} className="bg-card flex items-center gap-3 rounded-xl border px-3 py-2">
                <span
                  className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-full',
                    p.state === 'sent' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : p.state === 'failed' ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {p.state === 'sending' ? <Loader2 className="size-4 animate-spin" /> : p.state === 'sent' ? <Check className="size-4" /> : p.state === 'failed' ? <CircleAlert className="size-4" /> : <Users className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium tabular-nums">{formatPhone(p.phone)}</p>
                  {(p.note || p.state === 'sending') && <p className={cn('text-xs', p.state === 'failed' ? 'text-red-700 dark:text-red-300' : 'text-muted-foreground')}>{p.note || 'Sending…'}</p>}
                </div>
                {p.state === 'sent' ? (
                  <Button size="sm" variant="ghost" disabled={sending} onClick={() => onOpen({ id: p.leadId, phone: p.phone, name: formatPhone(p.phone), status: 'New' })}>
                    Open chat
                  </Button>
                ) : (
                  !sending && (
                    <Button size="icon-sm" variant="ghost" onClick={() => setPeople((l) => l.filter((x) => x.phone !== p.phone))} aria-label={`Remove ${formatPhone(p.phone)}`}>
                      <X />
                    </Button>
                  )
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-muted-foreground flex flex-col items-center gap-2 py-12 text-center text-sm">
            <Users className="size-7" aria-hidden="true" />
            <p className="max-w-72">Add up to {MAX_NEW_RECIPIENTS} numbers. Each person gets their own private text and is added to your leads.</p>
          </div>
        )}
      </div>

      <footer className="space-y-2.5 border-t p-3">
        {done ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">
              {sentCount} {sentCount === 1 ? 'text' : 'texts'} sent
            </p>
            <Button size="sm" variant="outline" onClick={reset}>
              Text more numbers
            </Button>
          </div>
        ) : (
          <>
            <label className="flex cursor-pointer items-start gap-2 px-1 text-xs">
              <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} disabled={sending} className="mt-px" />
              These people agreed to get texts from us.
            </label>
            <div className="bg-card focus-within:border-ring focus-within:ring-ring/30 flex items-end gap-2 rounded-2xl border p-2 shadow-xs transition-shadow focus-within:ring-[3px]">
              <textarea
                value={text}
                disabled={sending}
                onChange={(e) => setText(e.target.value.slice(0, MAX))}
                rows={2}
                placeholder="Type a message…"
                aria-label="Message"
                className="placeholder:text-muted-foreground field-sizing-content max-h-40 min-h-14 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none"
              />
              <Button onClick={send} disabled={sending || !text.trim() || !consent || !total} className="rounded-full">
                {sending ? <Loader2 className="animate-spin" /> : <Send />}
                {sending ? `${sentCount} of ${people.length} sent` : started ? `Try ${total} again` : total ? `Send to ${total}` : 'Send'}
              </Button>
            </div>
            <p className="text-muted-foreground flex justify-between gap-3 px-1 text-[11px]">
              <span>“{OPT_OUT_LINE}” is added to the end.</span>
              <span className="tabular-nums">
                {text.length}/{MAX}
              </span>
            </p>
          </>
        )}
      </footer>
    </div>
  )
}
