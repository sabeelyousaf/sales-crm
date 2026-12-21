'use client'

import Link from 'next/link'
import { ArrowLeft, Mail, Phone, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { useZoomPhone } from './zoom-phone'

export function DetailHeader({ backHref, backLabel, title, subtitle, badges, actions }) {
  return (
    <div className="mb-4">
      <BackLink href={backHref}>{backLabel}</BackLink>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-bold break-words">{title}</h2>
            {badges}
          </div>
          {subtitle && <p className="text-muted-foreground mt-0.5 text-sm">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  )
}

/** items: [{ label, value }] - empty values render as a dash */
export function FieldGrid({ title, items, children }) {
  return (
    <Card className="mb-4 gap-0 p-4">
      {title && <h3 className="mb-3 text-sm font-semibold">{title}</h3>}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
        {items.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-muted-foreground text-xs">{item.label}</dt>
            <dd className="mt-0.5 text-sm font-medium break-words">{item.value || '—'}</dd>
          </div>
        ))}
      </dl>
      {children}
    </Card>
  )
}

export function BackLink({ href, children }) {
  return (
    <Link href={href} className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-sm">
      <ArrowLeft className="size-4" /> {children}
    </Link>
  )
}

export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

/** Brand-gradient square showing initials or an icon. */
export function RecordAvatar({ name, icon: Icon }) {
  return (
    <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,var(--primary),var(--primary-container))] text-lg font-bold text-white shadow-sm">
      {Icon ? <Icon className="size-6" /> : initials(name)}
    </span>
  )
}

/**
 * Header card for a lead / contact / deal.
 * meta: [{ icon, text }] shown under the title; children render as full-width bands below.
 */
export function RecordHeader({ avatar, title, badges, meta = [], actions, children }) {
  return (
    <Card className="mb-4 gap-0 overflow-hidden p-0">
      <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          {avatar}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold break-words">{title}</h2>
              {badges}
            </div>
            {meta.some((m) => m.text) && (
              <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                {meta
                  .filter((m) => m.text)
                  .map(({ icon: Icon, text }, i) => (
                    <span key={i} className="inline-flex items-center gap-1.5">
                      <Icon className="size-4 shrink-0" /> {text}
                    </span>
                  ))}
              </div>
            )}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </Card>
  )
}

/** Email / Call buttons, shown only for the details that exist. Calls go through Zoom Phone when it is enabled. */
export function ContactButtons({ email, phone }) {
  const zoom = useZoomPhone()
  return (
    <>
      {email && (
        <Button variant="outline" asChild>
          <a href={`mailto:${email}`}>
            <Mail /> Email
          </a>
        </Button>
      )}
      {phone && zoom.enabled && (
        <Button variant="outline" onClick={() => zoom.call(phone)}>
          <Phone /> Call
        </Button>
      )}
      {phone && !zoom.enabled && (
        <Button variant="outline" asChild>
          <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
            <Phone /> Call
          </a>
        </Button>
      )}
    </>
  )
}

export function DeleteButton({ onClick, label }) {
  return (
    <Button
      variant="outline"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="text-muted-foreground hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10 dark:hover:text-red-300"
    >
      <Trash2 />
    </Button>
  )
}

export function InfoCard({ title, action, children, className }) {
  return (
    <Card className={cn('gap-0 p-4', className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{title}</h3>
          {action}
        </div>
      )}
      {children}
    </Card>
  )
}

export function InfoRow({ icon: Icon, label, children }) {
  const empty = children === null || children === undefined || children === '' || children === false
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-lg">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0">
        <dt className="text-muted-foreground text-xs">{label}</dt>
        <dd className="mt-0.5 text-sm font-medium break-words">{empty ? <span className="text-muted-foreground font-normal">Not set</span> : children}</dd>
      </div>
    </div>
  )
}

export function InfoList({ children }) {
  return <dl className="divide-y">{children}</dl>
}

export const linkClass = 'text-accent hover:underline dark:text-[#a9c4d2]'
