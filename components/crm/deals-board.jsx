'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { CalendarClock, KanbanSquare, MoreHorizontal, Plus, StickyNote, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import EmptyState from '@/components/empty-state'
import { api } from '@/lib/api-client'
import { formatMoney } from '@/lib/crm'
import FormDialog, { userOptions } from './form-dialog'
import { ConfirmDialog, ErrorBlock, NativeSelect, PageToolbar, SearchInput } from './controls'
import { BoardSkeleton } from './skeletons'
import { useAssignableUsers, useCurrentUser, useList } from './hooks'
import { formatDate, fromDateInput, personName, toDateInput } from './format'

/** Create / edit deal dialog, shared by the board, the deal page and the contact page. */
export function DealDialog({ open, onOpenChange, deal, contact, stages: stagesProp, onSaved }) {
  const me = useCurrentUser()
  const users = useAssignableUsers()
  // Use the caller's stages once they have loaded; otherwise fetch our own.
  // (Copying the prop into state would freeze it at the empty list callers start with.)
  const [fetchedStages, setFetchedStages] = useState([])
  const stages = stagesProp?.length ? stagesProp : fetchedStages
  const [contacts, setContacts] = useState([])

  useEffect(() => {
    if (!open) return
    if (!stagesProp?.length) {
      api('/api/pipeline-stages')
        .then(setFetchedStages)
        .catch((err) => toast.error(err.message || 'Could not load pipeline stages'))
    }
    if (!contact) api('/api/contacts', { query: { pageSize: 200 } }).then(setContacts).catch(() => {})
  }, [open, stagesProp, contact])

  const fields = [
    { name: 'title', label: 'Deal title', required: true, full: true },
    { name: 'value', label: 'Value (USD)', type: 'number', required: true },
    { name: 'expectedCloseDate', label: 'Expected close', type: 'date' },
    { name: 'stageId', label: 'Stage', type: 'select', required: true, options: stages.map((s) => ({ value: String(s.id), label: s.name })) },
    ...(contact ? [] : [{ name: 'contactId', label: 'Contact', type: 'select', placeholder: 'No contact', options: contacts.map((c) => ({ value: String(c.id), label: `${personName(c)}${c.company ? ` · ${c.company}` : ''}` })) }]),
    ...(users.length > 1 ? [{ name: 'ownerId', label: 'Owner', type: 'select', required: true, options: userOptions(users) }] : []),
  ]
  const initial = deal
    ? { ...deal, stageId: String(deal.stageId), ownerId: String(deal.ownerId), contactId: deal.contactId ? String(deal.contactId) : '', expectedCloseDate: toDateInput(deal.expectedCloseDate) }
    : { stageId: String(stages[0]?.id ?? ''), ownerId: String(me?.id ?? ''), value: '' }

  // Wait for stages so the required stage select starts with a real value
  if (open && stages.length === 0) return null

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={deal ? 'Edit deal' : contact ? `New deal with ${personName(contact)}` : 'New deal'}
      fields={fields}
      initial={initial}
      submitLabel={deal ? 'Save' : 'Create deal'}
      onSubmit={async (values) => {
        const body = { ...values, expectedCloseDate: fromDateInput(values.expectedCloseDate), contactId: contact ? contact.id : values.contactId || null }
        if (deal) await api(`/api/deals/${deal.id}`, { method: 'PATCH', body })
        else await api('/api/deals', { method: 'POST', body })
        toast.success(deal ? 'Deal updated' : 'Deal created')
        onSaved?.()
      }}
    />
  )
}

function DealCard({ deal, onDragStart, onAddNote, onDelete, canDelete }) {
  const late = deal.status === 'OPEN' && deal.expectedCloseDate && new Date(deal.expectedCloseDate) < new Date()
  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, deal)}
      className="group bg-card hover:border-accent relative cursor-grab rounded-lg border shadow-xs transition-colors active:cursor-grabbing"
    >
      {/* draggable={false} lets a drag that starts on the link move the whole card */}
      <Link href={`/deals/${deal.id}`} draggable={false} className="block rounded-lg p-3">
        <p className="pr-7 text-sm leading-snug font-semibold">{deal.title}</p>
        {deal.contact && <p className="text-muted-foreground mt-0.5 truncate text-xs">{deal.contact.company || personName(deal.contact)}</p>}
        <p className="mt-2 text-base font-bold tabular-nums">{formatMoney(deal.value, deal.currency)}</p>
        <div className="text-muted-foreground mt-2 flex items-center justify-between gap-2 text-xs">
          <span className="truncate">{personName(deal.owner)}</span>
          {deal.expectedCloseDate && deal.status === 'OPEN' && (
            <span className={`inline-flex shrink-0 items-center gap-1 ${late ? 'font-semibold text-red-700 dark:text-red-300' : ''}`}>
              <CalendarClock className="size-3.5" />
              {formatDate(deal.expectedCloseDate)}
            </span>
          )}
        </div>
      </Link>

      {/* modal={false}: opening a dialog from a modal menu can leave the page unclickable (Radix issue) */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${deal.title}`}
            className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onSelect={() => onAddNote(deal)}>
            <StickyNote /> Add note
          </DropdownMenuItem>
          {canDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => onDelete(deal)}
                className="text-red-700 focus:bg-red-50 focus:text-red-700 dark:text-red-300 dark:focus:bg-red-500/15 dark:focus:text-red-300 [&_svg]:!text-current"
              >
                <Trash2 /> Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export default function DealsBoard() {
  const me = useCurrentUser()
  const users = useAssignableUsers()
  const [filters, setFilters] = useState({ search: '', ownerId: 'all' })
  const { items, loading, error, reload } = useList('/api/deals', { ...filters, pageSize: 200 })
  const [stages, setStages] = useState([])
  const [deals, setDeals] = useState([])
  const [open, setOpen] = useState(false)
  const [dragOver, setDragOver] = useState(null)
  const [lost, setLost] = useState(null) // { deal, stage } awaiting a lost reason
  const [noteFor, setNoteFor] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const canDelete = me?.role === 'ADMIN' || me?.role === 'SALES_MANAGER'

  const deleteDeal = async () => {
    const deal = deleting
    setDeleting(null)
    try {
      await api(`/api/deals/${deal.id}`, { method: 'DELETE' })
      setDeals((list) => list.filter((d) => d.id !== deal.id))
      toast.success('Deal deleted')
      reload()
    } catch (err) {
      toast.error(err.message || 'Could not delete the deal')
    }
  }

  const [stagesLoaded, setStagesLoaded] = useState(false)
  useEffect(() => {
    api('/api/pipeline-stages')
      .then(setStages)
      .catch((err) => toast.error(err.message))
      .finally(() => setStagesLoaded(true))
  }, [])
  useEffect(() => setDeals(items), [items])

  const columns = useMemo(
    () => stages.map((stage) => ({ stage, deals: deals.filter((d) => d.stageId === stage.id) })),
    [stages, deals],
  )

  const moveDeal = async (deal, stage, extra = {}) => {
    const previous = deals
    // Optimistic move; rolled back if the server rejects it
    setDeals((list) => list.map((d) => (d.id === deal.id ? { ...d, stageId: stage.id, stage, status: stage.isWon ? 'WON' : stage.isLost ? 'LOST' : 'OPEN' } : d)))
    try {
      await api(`/api/deals/${deal.id}`, { method: 'PATCH', body: { stageId: stage.id, ...extra } })
      toast.success(`Moved to ${stage.name}`)
      reload()
    } catch (err) {
      setDeals(previous)
      toast.error(err.message || 'Could not move the deal')
    }
  }

  const onDrop = (e, stage) => {
    e.preventDefault()
    setDragOver(null)
    const deal = deals.find((d) => d.id === Number(e.dataTransfer.getData('text/deal-id')))
    if (!deal || deal.stageId === stage.id) return
    if (stage.isLost) setLost({ deal, stage })
    else moveDeal(deal, stage)
  }

  if (error) return <ErrorBlock message={error} onRetry={reload} />

  return (
    <div className="flex h-full flex-col">
      <PageToolbar
        actions={
          <Button onClick={() => setOpen(true)} disabled={stages.length === 0}>
            <Plus /> New deal
          </Button>
        }
      >
        <SearchInput value={filters.search} onChange={(search) => setFilters((f) => ({ ...f, search }))} placeholder="Search deals…" />
        {users.length > 1 && (
          <NativeSelect className="sm:w-44" value={filters.ownerId} onChange={(e) => setFilters((f) => ({ ...f, ownerId: e.target.value }))} aria-label="Filter by owner">
            <option value="all">All owners</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {personName(u)}
              </option>
            ))}
          </NativeSelect>
        )}
        <p className="text-muted-foreground text-xs sm:ml-2">Drag a card to another column to change its stage.</p>
      </PageToolbar>

      {(loading && deals.length === 0) || !stagesLoaded ? (
        <BoardSkeleton />
      ) : stages.length === 0 ? (
        <EmptyState icon={KanbanSquare} title="No pipeline stages" description="Run the database seed to create the default stages." />
      ) : (
        <div className="-mx-4 flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-2 lg:-mx-6 lg:px-6">
          {columns.map(({ stage, deals: stageDeals }) => (
            <section
              key={stage.id}
              aria-label={stage.name}
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(stage.id)
              }}
              onDragLeave={() => setDragOver((id) => (id === stage.id ? null : id))}
              onDrop={(e) => onDrop(e, stage)}
              className={`flex w-72 shrink-0 flex-col rounded-xl border p-2 transition-colors ${dragOver === stage.id ? 'border-accent bg-accent/10' : 'bg-muted/60'}`}
            >
              <header className="px-1.5 pt-1 pb-2">
                <div className="flex items-center gap-2">
                  <span className={`size-2 rounded-full ${stage.isWon ? 'bg-emerald-500' : stage.isLost ? 'bg-red-500' : 'bg-accent'}`} />
                  <h3 className="text-sm font-semibold">{stage.name}</h3>
                  <span className="text-muted-foreground ml-auto text-xs">{stageDeals.length}</span>
                </div>
                <p className="text-muted-foreground mt-0.5 pl-4 text-xs tabular-nums">
                  {formatMoney(stageDeals.reduce((t, d) => t + d.value, 0))}
                  {!stage.isWon && !stage.isLost && ` · ${stage.probability}%`}
                </p>
              </header>
              <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto">
                {stageDeals.map((deal) => (
                  <DealCard
                    key={deal.id}
                    deal={deal}
                    canDelete={canDelete}
                    onAddNote={setNoteFor}
                    onDelete={setDeleting}
                    onDragStart={(e, d) => e.dataTransfer.setData('text/deal-id', String(d.id))}
                  />
                ))}
                {stageDeals.length === 0 && <p className="text-muted-foreground px-2 py-6 text-center text-xs">No deals</p>}
              </div>
            </section>
          ))}
        </div>
      )}

      <DealDialog open={open} onOpenChange={setOpen} stages={stages} onSaved={reload} />
      <FormDialog
        open={Boolean(lost)}
        onOpenChange={() => setLost(null)}
        title="Mark deal as lost"
        description={lost?.deal.title}
        submitLabel="Mark as lost"
        fields={[{ name: 'lostReason', label: 'Why was it lost?', type: 'textarea', placeholder: 'e.g. Went with a competitor, budget cut…' }]}
        onSubmit={async (values) => moveDeal(lost.deal, lost.stage, values)}
      />
      <FormDialog
        open={Boolean(noteFor)}
        onOpenChange={() => setNoteFor(null)}
        title="Add note"
        description={noteFor?.title}
        submitLabel="Add note"
        fields={[{ name: 'content', label: 'Note', type: 'textarea', required: true, placeholder: 'Log a call, meeting outcome or next step…' }]}
        onSubmit={async (values) => {
          await api('/api/notes', { method: 'POST', body: { content: values.content, dealId: noteFor.id } })
          toast.success('Note added')
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={() => setDeleting(null)}
        title="Delete this deal?"
        description={deleting ? `${deleting.title} and its tasks, notes and history will be permanently removed.` : ''}
        onConfirm={deleteDeal}
      />
    </div>
  )
}
