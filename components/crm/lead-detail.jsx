'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowRightLeft,
  Building2,
  CalendarClock,
  CalendarPlus,
  Check,
  Hash, Mail,
  Megaphone,
  Pencil,
  Phone,
  UserRound,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BackLink, ContactButtons, DeleteButton, InfoCard, InfoList, InfoRow, RecordAvatar, RecordHeader, linkClass } from './detail-layout'
import { api } from '@/lib/api-client'
import { formatMoney } from '@/lib/crm'
import { cn } from '@/lib/utils'
import ActivityPanel from './activity-panel'
import CallsPanel from './calls-panel'
import { formatPhone } from '@/lib/phone'
import SmsPanel from './sms-panel'
import FormDialog from './form-dialog'
import { ConfirmDialog, ErrorBlock, Pill } from './controls'
import { DetailSkeleton } from './skeletons'
import { leadFields } from './leads-page'
import { useAssignableUsers, useCurrentUser, useRecord } from './hooks'
import { formatDate, fromDateInput, personName, timeAgo } from './format'

const STEPS = ['New', 'Contacted', 'Qualified', 'Converted']


/** New → Contacted → Qualified → Converted. Clicking a step moves the lead there. */
function StatusStepper({ status, disabled, onPick }) {
  const unqualified = status === 'Unqualified'
  const current = STEPS.indexOf(status)
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <ol className="flex min-w-0 flex-1 items-center" aria-label="Lead status">
        {STEPS.map((step, i) => {
          const done = !unqualified && i < current
          const active = !unqualified && i === current
          const last = i === STEPS.length - 1
          return (
            <li key={step} className={cn('flex min-w-0 items-center', !last && 'flex-1')}>
              <button
                type="button"
                disabled={disabled || active}
                onClick={() => onPick(step)}
                aria-current={active ? 'step' : undefined}
                className={cn(
                  'group flex shrink-0 items-center gap-2 rounded-full py-1 pr-3 pl-1 text-xs font-semibold transition-colors',
                  !disabled && !active && 'hover:bg-muted cursor-pointer',
                  disabled && !active && 'cursor-default',
                )}
              >
                <span
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full border-2 text-[11px] transition-colors',
                    done && 'border-primary bg-primary text-primary-foreground',
                    active && 'border-primary bg-primary/10 text-primary ring-primary/15 ring-4 dark:text-[#a9c4d2]',
                    !done && !active && 'text-muted-foreground border-slate-300 bg-white dark:border-white/20 dark:bg-transparent',
                  )}
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <span className={cn(active || done ? 'text-foreground' : 'text-muted-foreground')}>{step}</span>
              </button>
              {!last && <span className={cn('mx-1 h-0.5 min-w-4 flex-1 rounded-full', done ? 'bg-primary' : 'bg-slate-200 dark:bg-white/10')} />}
            </li>
          )
        })}
      </ol>
      <button
        type="button"
        disabled={disabled || unqualified}
        onClick={() => onPick('Unqualified')}
        className={cn(
          'inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border px-3 py-1 text-xs font-semibold transition-colors sm:self-auto',
          unqualified
            ? 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/20 dark:bg-white/10 dark:text-slate-200'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground border-dashed disabled:hover:bg-transparent',
        )}
      >
        <XCircle className="size-3.5" /> {unqualified ? 'Unqualified' : 'Mark unqualified'}
      </button>
    </div>
  )
}


export default function LeadDetail({ id }) {
  const router = useRouter()
  const me = useCurrentUser()
  const users = useAssignableUsers()
  const { data: lead, loading, error, reload } = useRecord(`/api/leads/${id}`)
  const [dialog, setDialog] = useState(null) // 'edit' | 'convert' | 'delete'
  const [savingStatus, setSavingStatus] = useState(false)

  if (loading) return <DetailSkeleton />
  if (error) return <ErrorBlock message={error} onRetry={reload} />

  const converted = lead.status === 'Converted'
  const canDelete = me?.role !== 'SALES_REP'

  const changeStatus = async (status) => {
    if (status === 'Converted') return setDialog('convert')
    setSavingStatus(true)
    try {
      await api(`/api/leads/${id}`, { method: 'PATCH', body: { status } })
      toast.success(`Marked as ${status}`)
      reload()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSavingStatus(false)
    }
  }

  return (
    <>
      <BackLink href="/leads">All leads</BackLink>

      <RecordHeader
        avatar={<RecordAvatar name={lead.name} />}
        title={lead.name}
        badges={<Pill value={lead.status} />}
        meta={[
          { icon: Building2, text: lead.company },
          { icon: UserRound, text: personName(lead.owner) },
          { icon: CalendarClock, text: `Updated ${timeAgo(lead.updatedAt)}` },
        ]}
        actions={
          <>
            <ContactButtons email={lead.email} phone={lead.phone} />
            {!converted && (
              <Button variant="outline" onClick={() => setDialog('edit')}>
                <Pencil /> Edit
              </Button>
            )}
            {!converted && (
              <Button onClick={() => setDialog('convert')}>
                <ArrowRightLeft /> Convert
              </Button>
            )}
            {canDelete && <DeleteButton onClick={() => setDialog('delete')} label="Delete lead" />}
          </>
        }
      >
        <div className="bg-muted/50 border-t px-5 py-3">
          <StatusStepper status={lead.status} disabled={converted || savingStatus} onPick={changeStatus} />
        </div>

        {converted && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t bg-emerald-50 px-5 py-3 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
            <Check className="size-4" /> Converted on {formatDate(lead.convertedAt)}.
            {lead.convertedContact && (
              <Link className="font-semibold underline-offset-2 hover:underline" href={`/contacts/${lead.convertedContact.id}`}>
                View contact →
              </Link>
            )}
            {lead.convertedDeal && (
              <Link className="font-semibold underline-offset-2 hover:underline" href={`/deals/${lead.convertedDeal.id}`}>
                View deal →
              </Link>
            )}
          </div>
        )}
      </RecordHeader>

      {/* Body */}
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="space-y-4">
            <CallsPanel link={{ leadId: lead.id }} phone={lead.phone} />
            <SmsPanel link={{ leadId: lead.id }} />
            <ActivityPanel link={{ leadId: lead.id }} stacked />
          </div>
        </div>

        <div className="space-y-4">
          <InfoCard title="Estimated value">
            <p className="text-3xl font-bold tracking-tight">
              {lead.estimatedValue != null ? formatMoney(lead.estimatedValue) : <span className="text-muted-foreground text-xl font-medium">Not set</span>}
            </p>
          </InfoCard>

          <InfoCard title="Lead details">
            <InfoList>
              <InfoRow icon={Mail} label="Email">
                {lead.email && (
                  <a href={`mailto:${lead.email}`} className={linkClass}>
                    {lead.email}
                  </a>
                )}
              </InfoRow>
              <InfoRow icon={Phone} label="Phone">
                {lead.phone}
              </InfoRow>
              <InfoRow icon={Hash} label="Company number">
                {formatPhone(lead.companyNumber)}
              </InfoRow>
              <InfoRow icon={Megaphone} label="Source">
                {lead.source}
              </InfoRow>
              <InfoRow icon={UserRound} label="Owner">
                {personName(lead.owner)}
              </InfoRow>
              <InfoRow icon={CalendarPlus} label="Created">
                {formatDate(lead.createdAt)}
              </InfoRow>
              <InfoRow icon={CalendarClock} label="Last updated">
                {formatDate(lead.updatedAt)}
              </InfoRow>
            </InfoList>
          </InfoCard>
        </div>
      </div>

      <FormDialog
        open={dialog === 'edit'}
        onOpenChange={() => setDialog(null)}
        title="Edit lead"
        fields={leadFields(users, { editing: true })}
        initial={{ ...lead, ownerId: String(lead.ownerId), estimatedValue: lead.estimatedValue ?? '' }}
        onSubmit={async (values) => {
          await api(`/api/leads/${id}`, { method: 'PATCH', body: values })
          toast.success('Lead updated')
          reload()
        }}
      />
      <FormDialog
        open={dialog === 'convert'}
        onOpenChange={() => setDialog(null)}
        title="Convert lead"
        description="Creates a contact from this lead. Notes and open tasks move with it."
        submitLabel="Convert lead"
        fields={[
          { name: 'createDeal', label: 'Also open a deal in the pipeline', type: 'checkbox', full: true },
          { name: 'dealTitle', label: 'Deal title', full: true },
          { name: 'dealValue', label: 'Deal value (USD)', type: 'number' },
          { name: 'expectedCloseDate', label: 'Expected close', type: 'date' },
        ]}
        initial={{ createDeal: true, dealTitle: `${lead.company ?? lead.name} deal`, dealValue: lead.estimatedValue ?? '' }}
        onSubmit={async (values) => {
          const result = await api(`/api/leads/${id}/convert`, {
            method: 'POST',
            body: { ...values, expectedCloseDate: fromDateInput(values.expectedCloseDate) },
          })
          toast.success('Lead converted')
          router.push(result.deal ? `/deals/${result.deal.id}` : `/contacts/${result.contact.id}`)
        }}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={() => setDialog(null)}
        title="Delete this lead?"
        description={`${lead.name} and its tasks and notes will be permanently removed.`}
        onConfirm={async () => {
          try {
            await api(`/api/leads/${id}`, { method: 'DELETE' })
            toast.success('Lead deleted')
            router.push('/leads')
          } catch (err) {
            toast.error(err.message)
          }
        }}
      />
    </>
  )
}
