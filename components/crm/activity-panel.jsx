'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { CalendarClock, CheckCircle2, Circle, Pencil, Plus, StickyNote, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api-client'
import { TASK_PRIORITIES, TASK_TYPES } from '@/lib/crm'
import FormDialog, { userOptions } from './form-dialog'
import { ConfirmDialog, Pill } from './controls'
import { RowsSkeleton } from './skeletons'
import { useAssignableUsers, useCurrentUser, useList } from './hooks'
import { formatDate, fromDateInput, isOverdue, personName, timeAgo, toDateInput } from './format'

export function taskFields(users) {
  return [
    { name: 'title', label: 'Title', required: true, full: true, placeholder: 'e.g. Call back about pricing' },
    { name: 'type', label: 'Type', type: 'select', required: true, options: TASK_TYPES.map((t) => ({ value: t, label: t })) },
    { name: 'priority', label: 'Priority', type: 'select', required: true, options: TASK_PRIORITIES.map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) })) },
    { name: 'dueDate', label: 'Due date', type: 'date' },
    { name: 'assigneeId', label: 'Assigned to', type: 'select', required: true, options: userOptions(users) },
    { name: 'description', label: 'Details', type: 'textarea' },
  ]
}

export function taskInitial(task, me) {
  return task
    ? { ...task, dueDate: toDateInput(task.dueDate), assigneeId: String(task.assigneeId), description: task.description ?? '' }
    : { type: 'Follow-up', priority: 'medium', assigneeId: String(me?.id ?? '') }
}

export async function saveTask(values, task, link = {}) {
  const body = { ...values, dueDate: fromDateInput(values.dueDate), ...link }
  return task ? api(`/api/tasks/${task.id}`, { method: 'PATCH', body }) : api('/api/tasks', { method: 'POST', body })
}

export function TaskRow({ task, onToggle, onEdit, onDelete, showLink = false }) {
  const done = task.status === 'DONE'
  const overdue = isOverdue(task)
  const link = task.deal
    ? { href: `/deals/${task.deal.id}`, label: task.deal.title }
    : task.contact
      ? { href: `/contacts/${task.contact.id}`, label: personName(task.contact) }
      : task.lead
        ? { href: `/leads/${task.lead.id}`, label: task.lead.name }
        : null
  return (
    <div className="flex items-start gap-3 border-b py-2.5 last:border-0">
      <button onClick={() => onToggle(task)} className="mt-0.5 shrink-0" aria-label={done ? 'Mark as open' : 'Mark as done'}>
        {done ? <CheckCircle2 className="size-5 text-emerald-600" /> : <Circle className="text-muted-foreground hover:text-foreground size-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium ${done ? 'text-muted-foreground line-through' : ''}`}>{task.title}</p>
        {task.description && <p className="text-muted-foreground mt-0.5 text-xs whitespace-pre-wrap">{task.description}</p>}
        <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span>{task.type}</span>
          <Pill value={task.priority} label={`${task.priority} priority`} />
          {task.dueDate && (
            <span className={`inline-flex items-center gap-1 ${overdue ? 'font-semibold text-red-700 dark:text-red-300' : ''}`}>
              <CalendarClock className="size-3.5" />
              {overdue ? 'Overdue · ' : ''}
              {formatDate(task.dueDate)}
            </span>
          )}
          <span>{personName(task.assignee)}</span>
          {showLink && link && (
            <Link href={link.href} className="text-accent hover:underline">
              {link.label}
            </Link>
          )}
        </div>
      </div>
      <Button variant="ghost" size="icon-sm" onClick={() => onEdit(task)} aria-label="Edit task">
        <Pencil />
      </Button>
      <Button variant="ghost" size="icon-sm" onClick={() => onDelete(task)} aria-label="Delete task">
        <Trash2 />
      </Button>
    </div>
  )
}

/** Follow-up tasks and notes for one lead, contact or deal. `link` is e.g. { dealId: 4 }. */
export default function ActivityPanel({ link, stacked = false }) {
  const me = useCurrentUser()
  const users = useAssignableUsers()
  const tasks = useList('/api/tasks', { ...link, pageSize: 100 })
  const notes = useList('/api/notes', link)
  const [taskDialog, setTaskDialog] = useState({ open: false, task: null })
  const [deleting, setDeleting] = useState(null)
  const [noteText, setNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)

  // A meeting scheduled elsewhere on the page adds a task
  const reloadTasks = tasks.reload
  useEffect(() => {
    window.addEventListener('crm:tasks-changed', reloadTasks)
    return () => window.removeEventListener('crm:tasks-changed', reloadTasks)
  }, [reloadTasks])

  const run = async (fn, success) => {
    try {
      await fn()
      if (success) toast.success(success)
    } catch (err) {
      toast.error(err.message || 'Something went wrong')
    }
  }

  const toggle = (task) =>
    run(async () => {
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status: task.status === 'DONE' ? 'OPEN' : 'DONE' } })
      tasks.reload()
    })

  const addNote = async (e) => {
    e.preventDefault()
    if (!noteText.trim()) return
    setSavingNote(true)
    await run(async () => {
      await api('/api/notes', { method: 'POST', body: { content: noteText, ...link } })
      setNoteText('')
      notes.reload()
    })
    setSavingNote(false)
  }

  return (
    <div className={stacked ? 'grid gap-4' : 'grid gap-4 xl:grid-cols-2'}>
      <Card className="gap-0 p-4">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Follow-up tasks</h3>
          <Button size="sm" variant="outline" onClick={() => setTaskDialog({ open: true, task: null })}>
            <Plus /> Add task
          </Button>
        </div>
        {tasks.error && <p className="py-4 text-sm text-red-700">{tasks.error}</p>}
        {tasks.loading && tasks.items.length === 0 && <RowsSkeleton rows={2} withIcon />}
        {!tasks.loading && !tasks.error && tasks.items.length === 0 && (
          <p className="text-muted-foreground py-6 text-center text-sm">No tasks yet. Add one so the next step is never missed.</p>
        )}
        {tasks.items.map((t) => (
          <TaskRow key={t.id} task={t} onToggle={toggle} onEdit={(task) => setTaskDialog({ open: true, task })} onDelete={setDeleting} />
        ))}
      </Card>

      <Card className="gap-0 p-4">
        <h3 className="mb-2 text-sm font-semibold">Notes</h3>
        <form onSubmit={addNote} className="mb-3 space-y-2">
          <Textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={2} placeholder="Log a call, meeting outcome or anything worth remembering…" aria-label="New note" />
          <div className="flex justify-end">
            <Button size="sm" type="submit" disabled={savingNote || !noteText.trim()}>
              <StickyNote /> Add note
            </Button>
          </div>
        </form>
        {notes.error && <p className="py-4 text-sm text-red-700">{notes.error}</p>}
        {notes.loading && notes.items.length === 0 && <RowsSkeleton rows={2} />}
        {!notes.loading && !notes.error && notes.items.length === 0 && <p className="text-muted-foreground py-4 text-center text-sm">No notes yet.</p>}
        {notes.items.map((n) => (
          <div key={n.id} className="group border-b py-2.5 last:border-0">
            <p className="text-sm whitespace-pre-wrap">{n.content}</p>
            <div className="text-muted-foreground mt-1 flex items-center gap-2 text-xs">
              <span>{personName(n.author)}</span>
              <span>·</span>
              <span>{timeAgo(n.createdAt)}</span>
              {(n.authorId === me?.id || me?.role === 'ADMIN') && (
                <button
                  className="ml-auto hover:text-red-700"
                  aria-label="Delete note"
                  onClick={() => run(async () => { await api(`/api/notes/${n.id}`, { method: 'DELETE' }); notes.reload() })}
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </Card>

      <FormDialog
        open={taskDialog.open}
        onOpenChange={(open) => setTaskDialog((d) => ({ ...d, open }))}
        title={taskDialog.task ? 'Edit task' : 'New follow-up task'}
        fields={taskFields(users)}
        initial={taskInitial(taskDialog.task, me)}
        onSubmit={async (values) => {
          await saveTask(values, taskDialog.task, link)
          toast.success(taskDialog.task ? 'Task updated' : 'Task added')
          tasks.reload()
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={() => setDeleting(null)}
        title="Delete this task?"
        description={deleting?.title}
        onConfirm={() => run(async () => { await api(`/api/tasks/${deleting.id}`, { method: 'DELETE' }); setDeleting(null); tasks.reload() }, 'Task deleted')}
      />
    </div>
  )
}
