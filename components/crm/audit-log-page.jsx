'use client'

import { useState } from 'react'
import { ScrollText } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import EmptyState from '@/components/empty-state'
import { ErrorBlock, NativeSelect, PageToolbar, Pager, SearchInput } from './controls'
import { TableSkeleton } from './skeletons'
import { useList } from './hooks'
import { formatDateTime } from './format'

const PAGE_SIZE = 10

export default function AuditLogPage() {
  const [filters, setFilters] = useState({ search: '', entity: 'all', page: 1 })
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }))
  const { items, total, loading, error, reload } = useList('/api/audit-log', { pageSize: PAGE_SIZE, ...filters })

  return (
    <>
      <PageToolbar>
        <SearchInput value={filters.search} onChange={(search) => set({ search })} placeholder="Search activity or user…" />
        <NativeSelect className="sm:w-40" value={filters.entity} onChange={(e) => set({ entity: e.target.value })} aria-label="Filter by record type">
          <option value="all">All records</option>
          {['User', 'Lead', 'Contact', 'Deal'].map((e) => (
            <option key={e}>{e}</option>
          ))}
        </NativeSelect>
      </PageToolbar>
      <Card className="gap-0 p-2">
        {error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : loading && items.length === 0 ? (
          <TableSkeleton columns={5} label="Loading activity" />
        ) : items.length === 0 ? (
          <EmptyState icon={ScrollText} title="No activity recorded" description="Changes to users, leads, contacts and deals appear here." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Record</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="text-muted-foreground whitespace-nowrap">{formatDateTime(row.createdAt)}</TableCell>
                  <TableCell>{row.userEmail || 'System'}</TableCell>
                  <TableCell className="capitalize">{row.action}</TableCell>
                  <TableCell>
                    {row.entity}
                    {row.entityId ? ` #${row.entityId}` : ''}
                  </TableCell>
                  <TableCell>{row.summary}</TableCell>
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
    </>
  )
}
