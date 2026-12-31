'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Copy, FileText, Loader2, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Play, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api-client'
import { authFetch } from '@/lib/client-auth'
import { cn } from '@/lib/utils'
import { InfoCard } from './detail-layout'
import { RowsSkeleton } from './skeletons'
import { useCurrentUser } from './hooks'
import { formatDateTime, personName, timeAgo } from './format'
import { useZoomPhone } from './zoom-phone'
import VoicemailList from './voicemail-list'
import MeetingButton from './meeting-button'

const MISSED = /miss|no answer|busy|reject|cancel|voicemail|abandon|hang up/i
// Zoom reports results like "no_answer"; show them as "No answer"
const resultLabel = (r) => (r ? r.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '')

function formatDuration(sec) {
  if (!sec) return '0:00'
  const m = Math.floor(sec / 60)
  const s = String(sec % 60).padStart(2, '0')
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${s}` : `${m}:${s}`
}

function clock(sec) {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Recording player + Zoom transcript for one call. The audio is fetched with the
 * session token; clicking a transcript line jumps the audio to that moment and
 * the line being spoken is highlighted while it plays.
 */
function CallMedia({ callId }) {
  const audioRef = useRef(null)
  const pendingSeek = useRef(null)
  const [audio, setAudio] = useState({ state: 'idle', src: null }) // idle | loading | ready
  const [transcript, setTranscript] = useState({ state: 'idle', segments: [], error: null, open: false })
  const [now, setNow] = useState(0)

  useEffect(() => () => audio.src && URL.revokeObjectURL(audio.src), [audio.src])

  const loadAudio = async () => {
    if (audio.state !== 'idle') return
    setAudio({ state: 'loading', src: null })
    try {
      const res = await authFetch(`/api/calls/${callId}/recording`)
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.message || `Could not load recording (${res.status})`)
      }
      setAudio({ state: 'ready', src: URL.createObjectURL(await res.blob()) })
    } catch (err) {
      toast.error(err.message)
      setAudio({ state: 'idle', src: null })
    }
  }

  const toggleTranscript = async () => {
    if (transcript.state === 'ready' || transcript.state === 'error') {
      setTranscript((t) => ({ ...t, open: !t.open }))
      return
    }
    setTranscript({ state: 'loading', segments: [], error: null, open: true })
    try {
      const data = await api(`/api/calls/${callId}/transcript`)
      setTranscript({ state: 'ready', segments: data.segments, error: null, open: true })
    } catch (err) {
      setTranscript({ state: 'error', segments: [], error: err.message, open: true })
    }
  }

  const seek = (sec) => {
    const el = audioRef.current
    if (el) {
      el.currentTime = sec
      el.play().catch(() => {})
    } else {
      pendingSeek.current = sec
      loadAudio()
    }
  }

  const copy = async () => {
    const text = transcript.segments.map((s) => `[${clock(s.start)}] ${s.speaker}: ${s.text}`).join('\n')
    await navigator.clipboard.writeText(text).then(() => toast.success('Transcript copied'), () => toast.error('Could not copy'))
  }

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        {audio.state !== 'ready' && (
          <Button variant="outline" size="sm" onClick={loadAudio} disabled={audio.state === 'loading'}>
            {audio.state === 'loading' ? <Loader2 className="animate-spin" /> : <Play />} Recording
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={toggleTranscript} disabled={transcript.state === 'loading'} aria-expanded={transcript.open}>
          {transcript.state === 'loading' ? <Loader2 className="animate-spin" /> : <FileText />}
          {transcript.open && transcript.state !== 'loading' ? 'Hide transcript' : 'Transcript'}
        </Button>
      </div>

      {audio.state === 'ready' && (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio
          ref={audioRef}
          src={audio.src}
          controls
          autoPlay
          className="h-9 w-full"
          onLoadedMetadata={(e) => {
            if (pendingSeek.current != null) {
              e.currentTarget.currentTime = pendingSeek.current
              pendingSeek.current = null
            }
          }}
          onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
        />
      )}

      {transcript.open && (
        <div className="bg-muted/40 rounded-md border">
          {transcript.state === 'loading' ? (
            <RowsSkeleton rows={3} className="p-3" />
          ) : transcript.state === 'error' ? (
            <p className="text-muted-foreground p-3 text-sm">{transcript.error}</p>
          ) : transcript.segments.length === 0 ? (
            <p className="text-muted-foreground p-3 text-sm">The transcript is empty.</p>
          ) : (
            <>
              <div className="flex items-center justify-between border-b px-3 py-1.5">
                <span className="text-muted-foreground text-xs">Transcript by Zoom · click a line to play from there</span>
                <Button variant="ghost" size="sm" className="h-7" onClick={copy}>
                  <Copy /> Copy
                </Button>
              </div>
              <ol className="max-h-80 space-y-0.5 overflow-y-auto p-2">
                {transcript.segments.map((s, i) => {
                  const active = audio.state === 'ready' && now >= s.start && now < (transcript.segments[i + 1]?.start ?? s.end + 1)
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => seek(s.start)}
                        className={cn(
                          'hover:bg-background flex w-full gap-3 rounded px-2 py-1.5 text-left text-sm transition-colors',
                          active && 'bg-[#dde8ee] dark:bg-[#6f97ab]/20',
                        )}
                      >
                        <span className="text-muted-foreground w-10 shrink-0 pt-px font-mono text-xs tabular-nums">{clock(s.start)}</span>
                        <span className="min-w-0">
                          <span className={cn('mr-1.5 font-semibold', s.customer ? 'text-emerald-700 dark:text-emerald-300' : 'text-[#2f4058] dark:text-[#a9c4d2]')}>
                            {s.speaker}:
                          </span>
                          {s.text}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function CallRow({ call }) {
  const outbound = call.direction === 'outbound'
  const result = resultLabel(call.result)
  const missed = Boolean(result) && MISSED.test(result) && !/connected|answered/i.test(result)
  const Icon = missed ? PhoneMissed : outbound ? PhoneOutgoing : PhoneIncoming
  const who = call.user ? personName(call.user) : outbound ? call.fromName : call.toName
  return (
    <li className="border-b py-3 last:border-0">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-full',
            missed
              ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300'
              : outbound
                ? 'bg-[#dde8ee] text-[#2f4058] dark:bg-[#6f97ab]/20 dark:text-[#a9c4d2]'
                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
          )}
        >
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-sm font-medium">
              {outbound ? 'Outgoing call' : 'Incoming call'}
              {result && <span className="text-muted-foreground font-normal"> · {result}</span>}
            </p>
            <span className="text-sm font-semibold tabular-nums">{formatDuration(call.duration)}</span>
          </div>
          <p className="text-muted-foreground text-xs" title={formatDateTime(call.startedAt)}>
            {timeAgo(call.startedAt)}
            {who ? ` · ${outbound ? 'by' : 'answered by'} ${who}` : ''}
            {` · ${outbound ? call.toNumber || '' : call.fromNumber || ''}`}
          </p>
          {call.recordingId && <CallMedia callId={call.id} />}
        </div>
      </div>
    </li>
  )
}

/**
 * Zoom Phone calls with this record's phone number.
 * link: { leadId } | { contactId } | { dealId }; phone: the number to dial.
 */
export default function CallsPanel({ link, phone }) {
  const me = useCurrentUser()
  const zoom = useZoomPhone()
  const [state, setState] = useState({ loading: true, error: null, items: [], hasPhone: true, zoomConfigured: true, lastSyncAt: null })
  const [syncing, setSyncing] = useState(false)
  const key = JSON.stringify(link)

  const load = useCallback(async () => {
    try {
      const data = await api('/api/calls', { query: JSON.parse(key) })
      setState({ loading: false, error: null, ...data })
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message || 'Could not load calls' }))
    }
  }, [key])

  useEffect(() => {
    load()
  }, [load])

  // Refresh when the embedded Zoom phone reports a finished call
  useEffect(() => zoom.onCallLogged(load), [zoom, load])

  const sync = async () => {
    setSyncing(true)
    try {
      const r = await api('/api/calls/sync', { method: 'POST', body: { days: 30 } })
      toast.success(`Synced ${r.saved} call(s) from Zoom`)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSyncing(false)
    }
  }

  const canSync = me && me.role !== 'SALES_REP' && state.zoomConfigured

  return (
    <InfoCard
      title={`Calls${state.items.length ? ` (${state.items.length})` : ''}`}
      action={
        <div className="flex items-center gap-1">
          {state.zoomConfigured && <MeetingButton link={link} />}
          {canSync && (
            <Button variant="ghost" size="sm" onClick={sync} disabled={syncing} title="Pull the latest calls from Zoom">
              <RefreshCw className={cn(syncing && 'animate-spin')} /> Sync
            </Button>
          )}
          {phone && zoom.enabled && (
            <Button variant="ghost" size="sm" onClick={() => zoom.call(phone)}>
              <Phone /> Call
            </Button>
          )}
        </div>
      }
    >
      {state.loading ? (
        <RowsSkeleton rows={2} withIcon className="mt-2" />
      ) : state.error ? (
        <p className="text-muted-foreground py-4 text-sm">Couldn&apos;t load calls: {state.error}</p>
      ) : !state.zoomConfigured ? (
        <p className="text-muted-foreground py-4 text-sm">Zoom isn&apos;t connected. Add the ZOOM_* settings to show calls here.</p>
      ) : !state.hasPhone ? (
        <p className="text-muted-foreground py-4 text-sm">Add a phone number to see calls with this person.</p>
      ) : state.items.length === 0 && !state.voicemails?.length ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <span className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-full">
            <Phone className="size-5" />
          </span>
          <p className="text-muted-foreground text-sm">No Zoom calls with this number yet.</p>
        </div>
      ) : (
        <>
          <VoicemailList items={state.voicemails} />
          <ul className="mt-1">
            {state.items.map((c) => (
              <CallRow key={c.id} call={c} />
            ))}
          </ul>
        </>
      )}
      {state.lastSyncAt && <p className="text-muted-foreground mt-2 text-[11px]">Zoom synced {timeAgo(state.lastSyncAt)}</p>}
    </InfoCard>
  )
}
