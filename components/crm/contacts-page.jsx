'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Contact, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import EmptyState from '@/components/empty-state'
import { api } from '@/lib/api-client'
import FormDialog, { userOptions } from './form-dialog'
import { ErrorBlock, NativeSelect, PageToolbar, Pager, SearchInput } from './controls'
import { TableSkeleton } from './skeletons'
import { useAssignableUsers, useCurrentUser, useList } from './hooks'
import { formatDate, personName } from './format'

const PAGE_SIZE = 15

export function contactFields(users) {
  return [
    { name: 'firstName', label: 'First name', required: true },
    { name: 'lastName', label: 'Last name' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'company', label: 'Company' },
    { name: 'jobTitle', label: 'Job title' },
    { name: 'address', label: 'Address', full: true },
    ...(users.length > 1 ? [{ name: 'ownerId', label: 'Owner', type: 'select', required: true, options: userOptions(users) }] : []),
  ]
}

export default function ContactsPage() {
  const router = useRouter()
  const me = useCurrentUser()
  const users = useAssignableUsers()
  const [filters, setFilters] = useState({ search: '', ownerId: 'all', page: 1 })
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }))
  const { items, total, loading, error, reload } = useList('/api/contacts', { pageSize: PAGE_SIZE, ...filters })
  const [open, setOpen] = useState(false)
  const filtered = filters.search || filters.ownerId !== 'all'

  return (
    <>
      <PageToolbar
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus /> New contact
          </Button>
        }
      >
        <SearchInput value={filters.search} onChange={(search) => set({ search })} placeholder="Search contacts…" />
        {users.length > 1 && (
          <NativeSelect className="sm:w-44" value={filters.ownerId} onChange={(e) => set({ ownerId: e.target.value })} aria-label="Filter by owner">
            <option value="all">All owners</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {personName(u)}
              </option>
            ))}
          </NativeSelect>
        )}
      </PageToolbar>

      <Card className="gap-0 p-2">
        {error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : loading && items.length === 0 ? (
          <TableSkeleton columns={7} label="Loading contacts" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Contact}
            title={filtered ? 'No contacts match your search' : 'No contacts yet'}
            description={filtered ? 'Try a different name, company or owner.' : 'Add a contact, or convert a lead to create one automatically.'}
            actionLabel={filtered ? undefined : 'New contact'}
            onAction={filtered ? undefined : () => setOpen(true)}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead className="text-right">Deals</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((c) => (
                <TableRow key={c.id} className="cursor-pointer" onClick={() => router.push(`/contacts/${c.id}`)}>
                  <TableCell>
                    <Link href={`/contacts/${c.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                      {personName(c)}
                    </Link>
                    {c.jobTitle && <p className="text-muted-foreground text-xs">{c.jobTitle}</p>}
                  </TableCell>
                  <TableCell>{c.company || '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{c.email || '—'}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">{c.phone || '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{c._count?.deals ?? 0}</TableCell>
                  <TableCell>{personName(c.owner)}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">{formatDate(c.createdAt)}</TableCell>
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

      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="New contact"
        fields={contactFields(users)}
        initial={{ ownerId: String(me?.id ?? '') }}
        submitLabel="Create contact"
        onSubmit={async (values) => {
          await api('/api/contacts', { method: 'POST', body: values })
          toast.success('Contact created')
          reload()
        }}
      />
    </>
  )
}
