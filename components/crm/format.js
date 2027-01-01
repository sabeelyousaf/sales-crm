export function formatDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatDateTime(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** yyyy-mm-dd in local time, for <input type="date"> */
export function toDateInput(value) {
  if (!value) return ''
  const d = new Date(value)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Local noon avoids the date shifting by a day across time zones. */
export function fromDateInput(value) {
  return value ? new Date(`${value}T12:00:00`).toISOString() : null
}

export function timeAgo(value) {
  const mins = Math.round((Date.now() - new Date(value).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`
  if (mins < 43200) return `${Math.round(mins / 1440)}d ago`
  return formatDate(value)
}

export function personName(p) {
  if (!p) return '—'
  if (p.firstName) return `${p.firstName} ${p.lastName ?? ''}`.trim()
  return p.displayName || p.email || '—'
}

export function isOverdue(task) {
  if (!task.dueDate || task.status === 'DONE') return false
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  return new Date(task.dueDate) < start
}

const TONES = {
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  red: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200',
  violet: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200',
  gray: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-200',
}

const STATUS_TONE = {
  New: 'blue', Contacted: 'amber', Qualified: 'violet', Unqualified: 'gray', Converted: 'green',
  OPEN: 'blue', WON: 'green', LOST: 'red', DONE: 'green',
  high: 'red', medium: 'amber', low: 'gray',
  ADMIN: 'violet', SALES_MANAGER: 'blue', SALES_REP: 'gray',
  Active: 'green', Inactive: 'gray',
}

export function toneClass(value) {
  return TONES[STATUS_TONE[value] ?? 'gray']
}

const pad = (n) => String(n).padStart(2, '0')
/** The last 12 months, newest first, each with its first and last day */
export function recentMonths() {
  const now = new Date()
  return Array.from({ length: 12 }, (_, i) => {
    const first = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const prefix = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
    return { value: prefix, label: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), from: `${prefix}-01`, to: `${prefix}-${pad(days)}` }
  })
}

/** yyyy-mm-dd → the instant that local day starts, `plus` days later */
export function dayStart(value, plus = 0) {
  if (!value) return ''
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(y, m - 1, d + plus)
  return isNaN(+date) ? '' : date.toISOString()
}
