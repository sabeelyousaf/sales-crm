'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Minus, Phone, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api-client'
import { cn } from '@/lib/utils'

/**
 * Zoom Phone Smart Embed: Zoom's softphone in an iframe, used for click-to-call.
 * Docs: https://developers.zoom.us/docs/phone/smart-embed-guide/
 * Needs a Zoom admin to install the "Zoom Phone Smart Embed" app and add this
 * site to its approved domains; enable here with NEXT_PUBLIC_ZOOM_PHONE_EMBED=1.
 */
const ZOOM_ORIGIN = 'https://applications.zoom.us'
const EMBED_URL = `${ZOOM_ORIGIN}/integration/phone/embeddablephone/home`
const ENABLED = process.env.NEXT_PUBLIC_ZOOM_PHONE_EMBED === '1'
// Set once the user opens the phone, so later visits load it hidden and can announce incoming calls
const USED_KEY = 'zoomPhoneUsed'

const noop = () => () => {}
const ZoomPhoneContext = createContext({ enabled: false, call: () => {}, open: () => {}, onCallLogged: noop })

export function useZoomPhone() {
  return useContext(ZoomPhoneContext)
}

export function ZoomPhoneProvider({ children }) {
  const iframeRef = useRef(null)
  const [mounted, setMounted] = useState(false) // iframe is created on first open, then kept
  const [visible, setVisible] = useState(false)
  const ready = useRef(false)
  const pending = useRef(null)
  const seen = useRef(new Set())
  const listeners = useRef(new Set())
  const router = useRouter()

  const post = useCallback((type, data) => {
    iframeRef.current?.contentWindow?.postMessage({ type, data }, ZOOM_ORIGIN)
  }, [])

  useEffect(() => {
    if (ENABLED && localStorage.getItem(USED_KEY)) setMounted(true)
  }, [])

  const open = useCallback(() => {
    localStorage.setItem(USED_KEY, '1')
    setMounted(true)
    setVisible(true)
  }, [])

  const call = useCallback(
    (number) => {
      if (!number) return
      open()
      if (ready.current) post('zp-make-call', { number: String(number), autoDial: true })
      else pending.current = String(number)
    },
    [open, post],
  )

  const onLoad = () => {
    // Give the softphone a moment to initialise before sending it commands
    setTimeout(() => {
      ready.current = true
      if (pending.current) {
        post('zp-make-call', { number: pending.current, autoDial: true })
        pending.current = null
      }
    }, 1500)
  }

  useEffect(() => {
    if (!ENABLED) return
    const onMessage = async (e) => {
      if (e.origin !== ZOOM_ORIGIN || e.source !== iframeRef.current?.contentWindow) return
      const { id, type, data } = e.data || {}
      if (!data) return
      if (type === 'zp-call-ringing-event' && data.direction === 'inbound') {
        setVisible(true)
        const number = data.caller?.phoneNumber || data.caller?.number || ''
        const { match } = await api('/api/calls/caller', { query: { phone: number } }).catch(() => ({ match: null }))
        toast(`Incoming call: ${match?.name || data.caller?.name || number || 'Unknown caller'}`, {
          id: data.callId,
          description: match ? number : 'Not in your leads or contacts',
          duration: 30_000,
          action: match ? { label: 'Open', onClick: () => router.push(match.url) } : undefined,
        })
        return
      }
      if (type !== 'zp-call-log-completed-event') return
      const key = id || data.callLogId || data.callId
      if (key && seen.current.has(key)) return
      if (key) seen.current.add(key)
      try {
        await api('/api/calls', { method: 'POST', body: data })
        listeners.current.forEach((fn) => fn(data))
      } catch (err) {
        toast.error(`Call not saved to the CRM: ${err.message}`)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [router])

  const onCallLogged = useCallback((fn) => {
    listeners.current.add(fn)
    return () => listeners.current.delete(fn)
  }, [])

  const value = useMemo(() => ({ enabled: ENABLED, call, open, onCallLogged }), [call, open, onCallLogged])

  return (
    <ZoomPhoneContext.Provider value={value}>
      {children}
      {ENABLED && mounted && (
        <div
          className={cn(
            'bg-card fixed right-4 bottom-4 z-50 flex w-[360px] flex-col overflow-hidden rounded-xl border shadow-2xl',
            !visible && 'pointer-events-none invisible',
          )}
          role="dialog"
          aria-label="Zoom Phone"
        >
          <div className="flex items-center gap-2 border-b px-3 py-2">
            <Phone className="text-muted-foreground size-4" />
            <span className="flex-1 text-sm font-semibold">Zoom Phone</span>
            <Button variant="ghost" size="icon-sm" onClick={() => setVisible(false)} aria-label="Minimise Zoom Phone" title="Minimise (calls continue)">
              <Minus />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                localStorage.removeItem(USED_KEY)
                setVisible(false)
                setMounted(false)
                ready.current = false
              }}
              aria-label="Close Zoom Phone"
              title="Close (ends the softphone session)"
            >
              <X />
            </Button>
          </div>
          <iframe
            ref={iframeRef}
            id="zoom-embeddable-phone-iframe"
            title="Zoom Phone"
            src={EMBED_URL}
            onLoad={onLoad}
            allow="clipboard-read; clipboard-write https://applications.zoom.us; microphone; autoplay"
            className="h-[580px] w-full border-0"
          />
        </div>
      )}
    </ZoomPhoneContext.Provider>
  )
}

/** Header button that shows the softphone. */
export function ZoomPhoneButton() {
  const { enabled, open } = useZoomPhone()
  if (!enabled) return null
  return (
    <Button variant="ghost" size="icon" onClick={open} aria-label="Open Zoom Phone" title="Zoom Phone">
      <Phone className="size-5" />
    </Button>
  )
}
