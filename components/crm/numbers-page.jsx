'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Hash, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import EmptyState from '@/components/empty-state'
import { api } from '@/lib/api-client'
import { formatPhone } from '@/lib/phone'
import { ConfirmDialog, ErrorBlock, NativeSelect, PageToolbar, Pill, SearchInput } from './controls'
import { TableSkeleton } from './skeletons'
import { useCurrentUser } from './hooks'
import { personName } from './format'
import { ConnectZoom, useZoomResult } from './zoom-connect'

const HELP = {
  ADMIN: 'Give each number to a sales manager (or straight to a rep). Leads on the number move to whoever holds it.',
  SALES_MANAGER: 'These numbers are yours. Give any of them to a team member; its leads move to them, and you still see them.',
  SALES_REP: 'You see the leads for the numbers given to you.',
}

export default function NumbersPage() {
  const me = useCurrentUser()
  useZoomResult()
  const [state, setState] = useState({ loading: true, error: null, numbers: [], assignable: [] })
  const [search, setSearch] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [savingId, setSavingId] = useState(null)
  const [sending, setSending] = useState({}) // number → { email, canSend, connected, canConnect }
  const [disconnecting, setDisconnecting] = useState(null)
  const [pending, setPending] = useState(null) // { number, userId } awaiting confirmation

  const load = useCallback(async (sync) => {
    try {
      const data = await api('/api/numbers', sync ? { query: { sync: 1 } } : {})
      setState({ loading: false, error: null, ...data })
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message || 'Could not load numbers' }))
    }
  }, [])

  const loadSending = useCallback(
    () =>
      api('/api/chats/numbers')
        .then((list) => setSending(Object.fromEntries(list.map((n) => [n.number, n]))))
        .catch(() => {}), // the column stays empty; the numbers are still useful
    [],
  )

  useEffect(() => {
    load()
    loadSending()
  }, [load, loadSending])

  const disconnect = async () => {
    try {
      await api('/api/zoom/oauth', { method: 'DELETE', query: { number: disconnecting } })
      toast.success('Zoom disconnected')
      await loadSending()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDisconnecting(null)
    }
  }

  const sync = async () => {
    setSyncing(true)
    await load(true)
    setSyncing(false)
  }

  const assign = async ({ number, userId }) => {
    setSavingId(number.id)
    try {
      const r = await api(`/api/numbers/${number.id}`, { method: 'PATCH', body: { userId } })
      toast.success(`${formatPhone(number.number)} updated${r.moved ? ` · ${r.moved} lead(s) moved` : ''}`)
      await load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingId(null)
    }
  }

  if (!me) return <TableSkeleton columns={6} />
  const isAdmin = me.role === 'ADMIN'
  const canAssign = me.role !== 'SALES_REP'
  const q = search.trim().toLowerCase()
  const digits = q.replace(/\D/g, '')
  const rows = state.numbers.filter(
    (n) => !q || [n.label, n.manager && personName(n.manager), n.user && personName(n.user)].some((v) => v?.toLowerCase().includes(q)) || (digits && n.number.includes(digits)),
  )

  /** The select's current value: admins see the deepest holder, managers their rep (or themselves). */
  const valueFor = (n) => (isAdmin ? (n.userId ?? n.managerId ?? '') : (n.userId ?? me.id))

  const change = (number, value) => {
    const userId = value ? Number(value) : null
    if (number.leadCount) setPending({ number, userId })
    else assign({ number, userId })
  }

  const pendingName = pending?.userId
    ? pending.userId === me.id
      ? 'you'
      : personName(state.assignable.find((u) => u.id === pending.userId))
    : 'the admin'

  return (
    <>
      <p className="text-muted-foreground mb-3 text-sm">{HELP[me.role]}</p>
      <PageToolbar
        actions={
          isAdmin && (
            <Button variant="outline" onClick={sync} disabled={syncing}>
              {syncing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Sync from Zoom
            </Button>
          )
        }
      >
        <SearchInput value={search} onChange={setSearch} placeholder="Search numbers or people…" />
      </PageToolbar>

      <Card className="p-4">
        {state.loading ? (
          <TableSkeleton columns={6} />
        ) : state.error ? (
          <ErrorBlock message={state.error} onRetry={() => load()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Hash}
            title={q ? 'No numbers match' : 'No phone numbers yet'}
            description={q ? 'Try another search.' : isAdmin ? 'Use “Sync from Zoom” to load your company numbers.' : 'Ask your admin to assign you a number.'}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Zoom login</TableHead>
                <TableHead>Texting</TableHead>
                {isAdmin && <TableHead>Manager</TableHead>}
                <TableHead>{canAssign ? 'Assigned to' : 'Holder'}</TableHead>
                <TableHead className="text-right">Leads</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((n) => (
                <TableRow key={n.id}>
                  <TableCell className="font-medium whitespace-nowrap tabular-nums">{formatPhone(n.number)}</TableCell>
                  <TableCell>
                    {n.label || '—'}
                    {sending[n.number]?.email && <span className="text-muted-foreground block text-xs">{sending[n.number].email}</span>}
                  </TableCell>
                  <TableCell>
                    {sending[n.number]?.canSend ? (
                      <span className="flex items-center gap-1">
                        <Pill value="Active" label="Can send" />
                        {isAdmin && sending[n.number].connected && (
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setDisconnecting(n.number)}>
                            Disconnect
                          </Button>
                        )}
                      </span>
                    ) : sending[n.number]?.canConnect ? (
                      <ConnectZoom n={sending[n.number]} page="numbers" />
                    ) : (
                      <span className="text-muted-foreground text-xs">{sending[n.number] ? 'Receive only' : '—'}</span>
                    )}
                  </TableCell>
                  {isAdmin && <TableCell>{n.manager ? personName(n.manager) : '—'}</TableCell>}
                  <TableCell>
                    {canAssign ? (
                      <NativeSelect
                        className="h-8 sm:w-60"
                        value={valueFor(n)}
                        disabled={savingId === n.id}
                        onChange={(e) => change(n, e.target.value)}
                        aria-label={`Assign ${formatPhone(n.number)}`}
                      >
                        {isAdmin ? <option value="">Unassigned (admin)</option> : <option value={me.id}>Me (not given out)</option>}
                        {state.assignable.map((u) => (
                          <option key={u.id} value={u.id}>
                            {personName(u)}
                            {isAdmin ? (u.role === 'SALES_MANAGER' ? ' · Manager' : ' · Rep') : ''}
                          </option>
                        ))}
                      </NativeSelect>
                    ) : (
                      personName(n.user)
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {n.leadCount ? (
                      <Link href={`/leads?number=${n.number}`} className="font-semibold underline-offset-2 hover:underline">
                        {n.leadCount.toLocaleString()}
                      </Link>
                    ) : (
                      0
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(disconnecting)}
        onOpenChange={(open) => !open && setDisconnecting(null)}
        title="Disconnect this number from Zoom?"
        description="The CRM will stop sending texts from it until someone connects it again. Chats stay."
        confirmLabel="Disconnect"
        onConfirm={disconnect}
      />

      <AlertDialog open={Boolean(pending)} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move this number&apos;s leads?</AlertDialogTitle>
            <AlertDialogDescription>
              {pending && `${formatPhone(pending.number.number)} has ${pending.number.leadCount.toLocaleString()} lead(s). Those not yet converted will be owned by ${pendingName}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                assign(pending)
                setPending(null)
              }}
            >
              Assign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
