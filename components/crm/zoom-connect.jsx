'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Link2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { api } from '@/lib/api-client'
import { formatPhone } from '@/lib/phone'

const RESULTS = {
  connected: ['success', 'Zoom is connected. You can now send from this number.'],
  other: ['warning', 'You signed in to a different Zoom account, so this number is still not connected. Sign out of Zoom in this browser, then try again.'],
  account: ['error', 'That Zoom login is not part of your company account.'],
  denied: ['error', 'Zoom was not connected because access was not allowed.'],
  expired: ['error', 'The sign-in took too long. Please try again.'],
  failed: ['error', 'Zoom could not be connected. Please try again.'],
}

/** Shows how the Zoom sign-in went when the browser comes back from it. */
export function useZoomResult() {
  useEffect(() => {
    const url = new URL(window.location.href)
    const result = RESULTS[url.searchParams.get('zoom')]
    if (!url.searchParams.has('zoom')) return
    url.searchParams.delete('zoom')
    window.history.replaceState(window.history.state, '', url)
    // The toaster mounts after this page's first effects
    if (result) setTimeout(() => toast[result[0]](result[1], { duration: 10_000 }), 100)
  }, [])
}

/** Opens Zoom's sign-in for the login a number belongs to. n: { number, email } */
export function ConnectZoom({ n, page, className }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      const { url } = await api('/api/zoom/oauth', { method: 'POST', body: { number: n.number, page } })
      window.location.assign(url)
    } catch (err) {
      toast.error(err.message || 'Could not open Zoom')
      setBusy(false)
    }
  }
  return (
    <>
      <Button size="sm" variant="outline" className={className} onClick={() => setOpen(true)}>
        <Link2 /> Connect Zoom
      </Button>
      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Connect {formatPhone(n.number)}</DialogTitle>
            <DialogDescription>You only need to do this once for this Zoom login.</DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            <li>
              Sign in to Zoom as <strong className="break-all">{n.email || n.label}</strong>.
            </li>
            <li>Click Allow. You will come back here.</li>
          </ol>
          <p className="text-muted-foreground text-xs">If Zoom opens with another account, sign out of Zoom in this browser first.</p>
          <DialogFooter>
            <Button onClick={go} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Continue to Zoom
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
