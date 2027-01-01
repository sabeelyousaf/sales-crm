'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Activity, Pencil, Plus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import EmptyState from '@/components/empty-state'
import { api } from '@/lib/api-client'
import { ROLES, ROLE_LABELS } from '@/lib/crm'
import FormDialog, { userOptions } from './form-dialog'
import { ErrorBlock, NativeSelect, PageToolbar, Pager, Pill, SearchInput } from './controls'
import { TableSkeleton } from './skeletons'
import { invalidateUsersCache, useCurrentUser, useList } from './hooks'
import { formatDate, personName } from './format'

const PAGE_SIZE = 15
const roleOptions = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))

export default function UsersPage() {
  const router = useRouter()
  const me = useCurrentUser()
  const isAdmin = me?.role === 'ADMIN'
  const isManager = me?.role === 'SALES_MANAGER'
  // Managers add and edit their own reps; the server enforces the same rule
  const canEdit = (u) => isAdmin || (isManager && u.managerId === me.id && u.role === 'SALES_REP')
  const [filters, setFilters] = useState({ search: '', role: 'all', status: 'all', page: 1 })
  const set = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }))
  const { items, total, loading, error, reload } = useList('/api/users', { pageSize: PAGE_SIZE, ...filters })
  const managers = useList('/api/users', { status: 'active', pageSize: 200 })
  const managerOptions = userOptions(managers.items.filter((u) => u.role !== 'SALES_REP'))
  const [dialog, setDialog] = useState({ open: false, user: null })
  const [credentials, setCredentials] = useState(null)

  const fields = (editing) => [
    { name: 'displayName', label: 'Full name', required: true },
    ...(editing ? [] : [{ name: 'email', label: 'Email', type: 'email', required: true }]),
    ...(isAdmin
      ? [
          { name: 'role', label: 'Role', type: 'select', required: true, options: roleOptions, hint: 'Admins manage everything. Managers see their team. Reps see their own records.' },
          { name: 'managerId', label: 'Reports to', type: 'select', placeholder: 'No manager', options: managerOptions.filter((o) => o.value !== String(dialog.user?.id)), hint: 'Not used for Admins.' },
        ]
      : []),
    { name: 'jobTitle', label: 'Job title' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    {
      name: 'password',
      label: editing ? 'Reset password' : 'Password',
      type: 'password',
      full: true,
      hint: editing ? 'Leave blank to keep the current password. Minimum 8 characters.' : 'Leave blank to generate one automatically. Minimum 8 characters.',
    },
    ...(editing && dialog.user.id !== me.id ? [{ name: 'isActive', label: 'Account is active (can sign in)', type: 'checkbox', full: true }] : []),
  ]

  const save = async (values) => {
    // A manager's form has no role or manager; the server sets them
    const body = { ...values, managerId: isAdmin ? values.managerId || null : undefined, role: isAdmin ? values.role : undefined, password: values.password || undefined }
    if (dialog.user) {
      await api(`/api/users/${dialog.user.id}`, { method: 'PATCH', body })
      toast.success('User updated')
    } else {
      const result = await api('/api/users', { method: 'POST', body })
      if (result.temporaryPassword) setCredentials({ email: result.user.email, password: result.temporaryPassword })
      else toast.success(result.emailed ? 'User created and sign-in details emailed' : 'User created')
    }
    invalidateUsersCache()
    reload()
    managers.reload()
  }

  return (
    <>
      <PageToolbar
        actions={
          (isAdmin || isManager) && (
            <Button onClick={() => setDialog({ open: true, user: null })}>
              <Plus /> {isAdmin ? 'New user' : 'Add team member'}
            </Button>
          )
        }
      >
        <SearchInput value={filters.search} onChange={(search) => set({ search })} placeholder="Search by name or email…" />
        <NativeSelect className="sm:w-44" value={filters.role} onChange={(e) => set({ role: e.target.value })} aria-label="Filter by role">
          <option value="all">All roles</option>
          {roleOptions.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect className="sm:w-36" value={filters.status} onChange={(e) => set({ status: e.target.value })} aria-label="Filter by status">
          <option value="all">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </NativeSelect>
      </PageToolbar>

      {isManager && (
        <p className="text-muted-foreground mb-3 text-sm">
          People you add join your team as Sales Reps. Give them numbers under{' '}
          <Link href="/numbers" className="underline">Phone Numbers</Link>, or select leads under{' '}
          <Link href="/leads" className="underline">Leads</Link> to assign them.
        </p>
      )}

      <Card className="gap-0 p-2">
        {error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : loading && items.length === 0 ? (
          <TableSkeleton columns={6} label="Loading users" />
        ) : items.length === 0 ? (
          <EmptyState icon={Users} title="No users found" description="Try a different search or filter." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Reports to</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="w-20" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((u) => (
                <TableRow key={u.id} className={`cursor-pointer ${u.isActive ? '' : 'opacity-60'}`} onClick={() => router.push(`/users/${u.id}`)}>
                  <TableCell>
                    <p className="font-medium">
                      <Link href={`/users/${u.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>
                        {u.displayName || u.email}
                      </Link>
                      {u.id === me?.id && <span className="text-muted-foreground ml-1.5 text-xs font-normal">(you)</span>}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {u.email}
                      {u.jobTitle ? ` · ${u.jobTitle}` : ''}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Pill value={u.role} label={ROLE_LABELS[u.role] ?? u.role} />
                  </TableCell>
                  <TableCell>{u.manager ? personName(u.manager) : '—'}</TableCell>
                  <TableCell>
                    <Pill value={u.isActive ? 'Active' : 'Inactive'} />
                  </TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">{formatDate(u.createdAt)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="icon-sm" asChild title="View activity">
                      <Link href={`/users/${u.id}`} aria-label={`View activity for ${u.email}`}>
                        <Activity />
                      </Link>
                    </Button>
                    {canEdit(u) && (
                      <Button variant="ghost" size="icon-sm" onClick={() => setDialog({ open: true, user: u })} aria-label={`Edit ${u.email}`} title="Edit user">
                        <Pencil />
                      </Button>
                    )}
                  </TableCell>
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
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        title={dialog.user ? `Edit ${dialog.user.displayName || dialog.user.email}` : isAdmin ? 'New user' : 'Add team member'}
        fields={fields(Boolean(dialog.user))}
        initial={dialog.user ? { ...dialog.user, managerId: dialog.user.managerId ? String(dialog.user.managerId) : '', password: '' } : { role: 'SALES_REP', isActive: true }}
        submitLabel={dialog.user ? 'Save changes' : 'Create user'}
        onSubmit={save}
      />

      <Dialog open={Boolean(credentials)} onOpenChange={() => setCredentials(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>User created</DialogTitle>
            <DialogDescription>Email is not configured, so share these sign-in details yourself. The password is shown only once.</DialogDescription>
          </DialogHeader>
          <div className="bg-muted space-y-1 rounded-lg p-3 font-mono text-sm">
            <p>{credentials?.email}</p>
            <p>{credentials?.password}</p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => navigator.clipboard.writeText(`${credentials.email}\n${credentials.password}`).then(() => toast.success('Copied'))}
            >
              Copy
            </Button>
            <Button onClick={() => setCredentials(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
