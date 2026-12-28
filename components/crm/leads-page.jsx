'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Phone, Plus, Upload, UserCheck, UserPlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import EmptyState from '@/components/empty-state'
import { api } from '@/lib/api-client'
import { formatPhone } from '@/lib/phone'
import { LEAD_SOURCES, LEAD_STATUSES, formatMoney } from '@/lib/crm'
import FormDialog, { userOptions } from './form-dialog'
import ImportLeadsDialog from './import-leads-dialog'
import { ErrorBlock, NativeSelect, Pager, Pill, SearchInput } from './controls'
import { TableSkeleton } from './skeletons'
import { useAssignableUsers, useCurrentUser, useList } from './hooks'
import { formatDate, personName } from './format'

const PAGE_SIZE = 15

const pad = (n) => String(n).padStart(2, '0')
/** The last 12 months, newest first, each with its first and last day */
function recentMonths() {
  const now = new Date()
  return Array.from({ length: 12 }, (_, i) => {
    const first = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const prefix = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
    return { value: prefix, label: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), from: `${prefix}-01`, to: `${prefix}-${pad(days)}` }
  })
}

/** yyyy-mm-dd → the instant that local day starts, `plus` days later */
function dayStart(value, plus = 0) {
  if (!value) return ''
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(y, m - 1, d + plus)
  return isNaN(+date) ? '' : date.toISOString()
}

export function leadFields(users, { editing = false } = {}) {
  return [
    { name: 'name', label: 'Full name', required: true },
    { name: 'company', label: 'Company' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'source', label: 'Source', type: 'select', options: LEAD_SOURCES.map((s) => ({ value: s, label: s })) },
    { name: 'status', label: 'Status', type: 'select', required: true, options: LEAD_STATUSES.filter((s) => s !== 'Converted').map((s) => ({ value: s, label: s })) },
    { name: 'estimatedValue', label: 'Estimated value (USD)', type: 'number' },
    ...(users.length > 1 ? [{ name: 'ownerId', label: editing ? 'Owner' : 'Assign to', type: 'select', required: true, options: userOptions(users) }] : []),
  ]
}

function Filter({ label, children }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-muted-foreground text-xs font-medium">{label}</span>
      {children}
    </label>
  )
}

export default function LeadsPage() {
  const router = useRouter()
  const me = useCurrentUser()
  const users = useAssignableUsers()
  const [filters, setFilters] = useState({ search: '', status: 'all', source: 'all', ownerId: 'all', number: 'all', from: '', to: '', page: 1 })
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }))
  const { items, total, loading, error, reload } = useList('/api/leads', { pageSize: PAGE_SIZE, ...filters, from: dayStart(filters.from), to: dayStart(filters.to, 1) })
  const months = recentMonths()
  const month = months.find((m) => m.from === filters.from && m.to === filters.to)?.value ?? 'all'
  const [open, setOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [selected, setSelected] = useState(() => new Set())
  const [assignTo, setAssignTo] = useState('')
  const [assigning, setAssigning] = useState(false)
  const canAssign = me?.role !== 'SALES_REP' && users.length > 1
  const [zoomImporting, setZoomImporting] = useState(false)
  const [numbers, setNumbers] = useState([])

  // Company numbers this user can filter by (their own / their team's)
  useEffect(() => {
    api('/api/numbers')
      .then((d) => setNumbers(d.numbers))
      .catch(() => {})
  }, [])

  // Pulls Zoom calls and meetings and creates leads for new people
  const importFromZoom = async () => {
    setZoomImporting(true)
    const id = toast.loading('Importing leads from Zoom…')
    try {
      const r = await api('/api/zoom/import', { method: 'POST', body: { days: 30 } })
      const created = r.calls.created + (r.sms.created ?? 0) + (r.meetings.created ?? 0)
      toast.success(`Imported ${created} new lead(s) from Zoom`, {
        id,
        description: [r.sms.error && `SMS skipped: ${r.sms.error}`, r.meetings.error && `Meetings skipped: ${r.meetings.error}`].filter(Boolean).join(' ') || undefined,
      })
      reload()
    } catch (err) {
      toast.error(err.message, { id })
    } finally {
      setZoomImporting(false)
    }
  }

  // Links such as /leads?ownerId=3&status=New (from a member's activity page) pre-set the filters
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const patch = {}
    for (const key of ['search', 'status', 'source', 'ownerId', 'number', 'from', 'to']) if (sp.get(key)) patch[key] = sp.get(key)
    if (Object.keys(patch).length) set(patch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A selection only applies to the rows currently on screen
  useEffect(() => setSelected(new Set()), [items])

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  const allOnPage = items.length > 0 && items.every((l) => selected.has(l.id))
  const toggleAll = () => setSelected(allOnPage ? new Set() : new Set(items.map((l) => l.id)))

  const bulkAssign = async () => {
    if (!assignTo) return toast.error('Choose who to assign the leads to')
    setAssigning(true)
    try {
      const result = await api('/api/leads/bulk-assign', { method: 'POST', body: { ids: [...selected], ownerId: Number(assignTo) } })
      const who = personName(users.find((u) => String(u.id) === assignTo))
      toast.success(result.assigned ? `${result.assigned} lead(s) assigned to ${who}` : `Those leads already belong to ${who}`)
      setAssignTo('')
      reload()
    } catch (err) {
      toast.error(err.message || 'Could not reassign the leads')
    } finally {
      setAssigning(false)
    }
  }
  // `narrowed` is what "Clear filters" resets; the search box clears itself
  const narrowed = Boolean(filters.from || filters.to) || ['status', 'source', 'ownerId', 'number'].some((k) => filters[k] !== 'all')
  const filtered = narrowed || Boolean(filters.search)

  return (
    <>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <SearchInput value={filters.search} onChange={(search) => set({ search })} placeholder="Search leads…" className="sm:w-80" />
        <div className="flex flex-wrap items-center gap-2">
          {me && me.role !== 'SALES_REP' && (
            <Button variant="outline" onClick={importFromZoom} disabled={zoomImporting} title="Create leads from Zoom calls, texts and meetings">
              {zoomImporting ? <Loader2 className="animate-spin" /> : <Phone />} Import from Zoom
            </Button>
          )}
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <Upload /> Import
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus /> New lead
          </Button>
        </div>
      </div>

      <Card className="mb-3 gap-0 p-3">
        <div role="group" aria-label="Filters" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Filter label="Status">
            <NativeSelect value={filters.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="all">All statuses</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </NativeSelect>
          </Filter>
          <Filter label="Source">
            <NativeSelect value={filters.source} onChange={(e) => set({ source: e.target.value })}>
              <option value="all">All sources</option>
              {LEAD_SOURCES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </NativeSelect>
          </Filter>
          {numbers.length > 0 && (
            <Filter label="Company number">
              <NativeSelect value={filters.number} onChange={(e) => set({ number: e.target.value })}>
                <option value="all">All numbers</option>
                {numbers.map((n) => (
                  <option key={n.number} value={n.number}>
                    {formatPhone(n.number)}
                    {n.label ? ` · ${n.label}` : ''}
                  </option>
                ))}
              </NativeSelect>
            </Filter>
          )}
          {users.length > 1 && (
            <Filter label="Owner">
              <NativeSelect value={filters.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>
                <option value="all">All owners</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {personName(u)}
                  </option>
                ))}
              </NativeSelect>
            </Filter>
          )}
          <Filter label="Month">
            <NativeSelect
              value={month}
              onChange={(e) => {
                const m = months.find((x) => x.value === e.target.value)
                set({ from: m?.from ?? '', to: m?.to ?? '' })
              }}
            >
              <option value="all">{filters.from || filters.to ? 'Custom dates' : 'All months'}</option>
              {months.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </NativeSelect>
          </Filter>
          <Filter label="From date">
            <Input type="date" className="bg-white" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          </Filter>
          <Filter label="To date">
            <Input type="date" className="bg-white" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </Filter>
          <div className="flex items-end">
            <Button
              variant="ghost"
              className="w-full sm:w-auto"
              disabled={!narrowed}
              onClick={() => set({ status: 'all', source: 'all', ownerId: 'all', number: 'all', from: '', to: '' })}
            >
              <X /> Clear filters
            </Button>
          </div>
        </div>
      </Card>

      {canAssign && selected.size > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="border-accent/40 bg-accent/5 mb-3 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2"
        >
          <UserCheck className="text-accent size-4 dark:text-[#a9c4d2]" aria-hidden="true" />
          <span className="text-sm font-medium">{selected.size} selected</span>
          <span className="text-muted-foreground text-sm">· Assign to</span>
          <NativeSelect className="w-56" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} aria-label="Assign selected leads to">
            <option value="">Choose a team member…</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {personName(u)}
              </option>
            ))}
          </NativeSelect>
          <Button size="sm" onClick={bulkAssign} disabled={assigning || !assignTo}>
            {assigning && <Loader2 className="animate-spin" />}
            Assign
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} className="ml-auto">
            <X /> Clear
          </Button>
        </div>
      )}

      <Card className="gap-0 p-2">
        {error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : loading && items.length === 0 ? (
          <TableSkeleton columns={7} checkbox={canAssign} label="Loading leads" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title={filtered ? 'No leads match these filters' : 'No leads yet'}
            description={filtered ? 'Try clearing a filter or searching for something else.' : 'Add your first lead, or import a CSV file of leads.'}
            actionLabel={filtered ? undefined : 'New lead'}
            onAction={filtered ? undefined : () => setOpen(true)}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {canAssign && (
                  <TableHead className="w-10">
                    <input type="checkbox" className="size-4 align-middle" checked={allOnPage} onChange={toggleAll} aria-label="Select all leads on this page" />
                  </TableHead>
                )}
                <TableHead>Lead</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Est. value</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((lead) => (
                <TableRow
                  key={lead.id}
                  data-state={selected.has(lead.id) ? 'selected' : undefined}
                  className="cursor-pointer"
                  onClick={() => router.push(`/leads/${lead.id}`)}
                >
                  {canAssign && (
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" className="size-4 align-middle" checked={selected.has(lead.id)} onChange={() => toggle(lead.id)} aria-label={`Select ${lead.name}`} />
                    </TableCell>
                  )}
                  <TableCell>
                    <Link href={`/leads/${lead.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                      {lead.name}
                    </Link>
                    {lead.company && <p className="text-muted-foreground text-xs">{lead.company}</p>}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    <p>{lead.email || '—'}</p>
                    {lead.phone && <p>{lead.phone}</p>}
                  </TableCell>
                  <TableCell>
                    {lead.source || '—'}
                    {lead.companyNumber && <span className="text-muted-foreground block text-xs whitespace-nowrap">on {formatPhone(lead.companyNumber)}</span>}
                  </TableCell>
                  <TableCell>
                    <Pill value={lead.status} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{lead.estimatedValue != null ? formatMoney(lead.estimatedValue) : '—'}</TableCell>
                  <TableCell>{personName(lead.owner)}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">{formatDate(lead.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <Pager
        page={filters.page}
        pageSize={filters.pageSize ?? PAGE_SIZE}
        total={total}
        onPage={(page) => setFilters((f) => ({ ...f, page }))}
        onPageSize={(pageSize) => setFilters((f) => ({ ...f, pageSize, page: 1 }))}
      />

      <ImportLeadsDialog open={importOpen} onOpenChange={setImportOpen} onImported={reload} />
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="New lead"
        fields={leadFields(users)}
        initial={{ status: 'New', ownerId: String(me?.id ?? '') }}
        submitLabel="Create lead"
        onSubmit={async (values) => {
          await api('/api/leads', { method: 'POST', body: values })
          toast.success('Lead created')
          reload()
        }}
      />
    </>
  )
}
