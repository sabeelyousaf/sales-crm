'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { CheckSquare, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import EmptyState from '@/components/empty-state'
import { api } from '@/lib/api-client'
import FormDialog from './form-dialog'
import { TaskRow, saveTask, taskFields, taskInitial } from './activity-panel'
import { ConfirmDialog, ErrorBlock, NativeSelect, PageToolbar, Pager } from './controls'
import { RowsSkeleton } from './skeletons'
import { useAssignableUsers, useCurrentUser, useList } from './hooks'
import { personName } from './format'

const PAGE_SIZE = 25
const VIEWS = [
  { id: 'open', label: 'All open', query: { status: 'OPEN' } },
  { id: 'overdue', label: 'Overdue', query: { due: 'overdue' } },
  { id: 'today', label: 'Due today', query: { due: 'today' } },
  { id: 'upcoming', label: 'Upcoming', query: { due: 'upcoming' } },
  { id: 'done', label: 'Completed', query: { status: 'DONE' } },
]

export default function TasksPage() {
  const me = useCurrentUser()
  const users = useAssignableUsers()
  const [view, setView] = useState('open')
  const [assigneeId, setAssigneeId] = useState(String(me?.id ?? 'all'))
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const query = { ...VIEWS.find((v) => v.id === view).query, assigneeId, page, pageSize }
  const { items, total, loading, error, reload } = useList('/api/tasks', query)
  const [dialog, setDialog] = useState({ open: false, task: null })
  const [deleting, setDeleting] = useState(null)

  // /tasks?new=1 (e.g. from the dashboard) opens the new-task form straight away
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('new') === '1') {
      setDialog({ open: true, task: null })
      window.history.replaceState(null, '', '/tasks')
    }
  }, [])

  const toggle = async (task) => {
    try {
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status: task.status === 'DONE' ? 'OPEN' : 'DONE' } })
      toast.success(task.status === 'DONE' ? 'Task reopened' : 'Task completed')
      reload()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <>
      <PageToolbar
        actions={
          <Button onClick={() => setDialog({ open: true, task: null })}>
            <Plus /> New task
          </Button>
        }
      >
        <div className="bg-muted flex flex-wrap gap-1 rounded-lg p-1" role="tablist" aria-label="Task views">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              role="tab"
              aria-selected={view === v.id}
              onClick={() => {
                setView(v.id)
                setPage(1)
              }}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${view === v.id ? 'bg-card shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        {users.length > 1 && (
          <NativeSelect
            className="sm:w-48"
            value={assigneeId}
            onChange={(e) => {
              setAssigneeId(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by assignee"
          >
            <option value="all">Everyone</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.id === me?.id ? 'My tasks' : personName(u)}
              </option>
            ))}
          </NativeSelect>
        )}
      </PageToolbar>

      <Card className="gap-0 px-4 py-1">
        {error ? (
          <ErrorBlock message={error} onRetry={reload} />
        ) : loading && items.length === 0 ? (
          <RowsSkeleton rows={6} withIcon />
        ) : items.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title={view === 'overdue' ? 'Nothing overdue' : view === 'done' ? 'No completed tasks yet' : 'No tasks here'}
            description={view === 'open' ? 'Create a follow-up task to keep deals moving.' : 'Switch views to see other tasks.'}
          />
        ) : (
          items.map((t) => (
            <TaskRow key={t.id} task={t} showLink onToggle={toggle} onEdit={(task) => setDialog({ open: true, task })} onDelete={setDeleting} />
          ))
        )}
      </Card>
      <Pager
        page={page}
        pageSize={pageSize}
        total={total}
        onPage={setPage}
        onPageSize={(n) => {
          setPageSize(n)
          setPage(1)
        }}
      />

      <FormDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        title={dialog.task ? 'Edit task' : 'New task'}
        fields={taskFields(users)}
        initial={taskInitial(dialog.task, me)}
        onSubmit={async (values) => {
          await saveTask(values, dialog.task)
          toast.success(dialog.task ? 'Task updated' : 'Task created')
          reload()
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={() => setDeleting(null)}
        title="Delete this task?"
        description={deleting?.title}
        onConfirm={async () => {
          try {
            await api(`/api/tasks/${deleting.id}`, { method: 'DELETE' })
            toast.success('Task deleted')
            setDeleting(null)
            reload()
          } catch (err) {
            toast.error(err.message)
          }
        }}
      />
    </>
  )
}
