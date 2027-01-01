/** Shared CRM constants used by both API routes and UI. */
export const ROLES = ['ADMIN', 'SALES_MANAGER', 'SALES_REP'] as const
export type AppRole = (typeof ROLES)[number]

export const ROLE_LABELS: Record<AppRole, string> = {
  ADMIN: 'Admin',
  SALES_MANAGER: 'Sales Manager',
  SALES_REP: 'Sales Rep',
}

export const LEAD_STATUSES = ['New', 'Contacted', 'Qualified', 'Unqualified', 'Converted'] as const
export const LEAD_SOURCES = ['Website', 'Referral', 'Cold Call', 'Email Campaign', 'Social Media', 'Event', 'Zoom Phone', 'Zoom SMS', 'Zoom Meeting', 'Other'] as const

export const TASK_TYPES = ['Follow-up', 'Call', 'Email', 'Meeting', 'Other'] as const
export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const

export const DEFAULT_PIPELINE_STAGES = [
  { name: 'Prospecting', position: 1, probability: 10, isWon: false, isLost: false },
  { name: 'Qualification', position: 2, probability: 25, isWon: false, isLost: false },
  { name: 'Proposal', position: 3, probability: 50, isWon: false, isLost: false },
  { name: 'Negotiation', position: 4, probability: 75, isWon: false, isLost: false },
  { name: 'Closed Won', position: 5, probability: 100, isWon: true, isLost: false },
  { name: 'Closed Lost', position: 6, probability: 0, isWon: false, isLost: true },
]

export function formatMoney(value: number | null | undefined, currency = 'USD') {
  const n = Number(value ?? 0)
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n)
  } catch {
    return `${currency} ${n.toLocaleString()}`
  }
}

/** Texting several new numbers from Chats */
export const MAX_NEW_RECIPIENTS = 10
export const DAILY_NEW_TEXTS = 50
export const OPT_OUT_LINE = 'Reply STOP to opt out.'
