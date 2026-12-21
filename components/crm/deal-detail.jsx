'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Building2, CalendarCheck, CalendarClock, CalendarPlus, Check, Handshake, History, Pencil, Trophy, UserRound, Users, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api-client'
import { formatMoney } from '@/lib/crm'
import { cn } from '@/lib/utils'
import ActivityPanel from './activity-panel'
import CallsPanel from './calls-panel'
import SmsPanel from './sms-panel'
import FormDialog from './form-dialog'
import { ConfirmDialog, ErrorBlock, Pill } from './controls'
import { DetailSkeleton } from './skeletons'
import { BackLink, ContactButtons, DeleteButton, InfoCard, InfoList, InfoRow, RecordAvatar, RecordHeader, linkClass } from './detail-layout'
import { DealDialog } from './deals-board'
import { useCurrentUser, useRecord } from './hooks'
import { formatDate, formatDateTime, personName } from './format'

const STATUS_LABEL = { OPEN: 'Open', WON: 'Won', LOST: 'Lost' }

/** Open stages as connected steps, then Won / Lost as end buttons. */
function StageStepper({ stages, deal, disabled, onPick }) {
  const open = stages.filter((s) => !s.isWon && !s.isLost)
  const wonStage = stages.find((s) => s.isWon)
  const lostStage = stages.find((s) => s.isLost)
  const closed = deal.status !== 'OPEN'
  const reached = closed ? (deal.status === 'WON' ? Infinity : -1) : deal.stage.position

  return (
    <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
      <ol className="flex min-w-0 flex-1 items-center overflow-x-auto" aria-label="Deal stage">
        {open.map((s, i) => {
          const active = !closed && s.id === deal.stageId
          const done = s.position < reached
          const last = i === open.length - 1
          return (
            <li key={s.id} className={cn('flex min-w-0 items-center', !last && 'flex-1')}>
              <button
                type="button"
                disabled={disabled || active}
                onClick={() => onPick(s)}
                aria-current={active ? 'step' : undefined}
                title={`${s.name} · ${s.probability}% win probability`}
                className={cn(
                  'flex shrink-0 items-center gap-2 rounded-full py-1 pr-3 pl-1 text-xs font-semibold transition-colors',
                  !disabled && !active && 'hover:bg-muted cursor-pointer',
                )}
              >
                <span
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full border-2 text-[11px]',
                    done && 'border-primary bg-primary text-primary-foreground',
                    active && 'border-primary bg-primary/10 text-primary ring-primary/15 ring-4 dark:text-[#a9c4d2]',
                    !done && !active && 'text-muted-foreground border-slate-300 bg-white dark:border-white/20 dark:bg-transparent',
                  )}
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <span className={cn('whitespace-nowrap', active || done ? 'text-foreground' : 'text-muted-foreground')}>{s.name}</span>
              </button>
              {!last && <span className={cn('mx-1 h-0.5 min-w-4 flex-1 rounded-full', done ? 'bg-primary' : 'bg-slate-200 dark:bg-white/10')} />}
            </li>
          )
        })}
      </ol>
      <div className="flex shrink-0 gap-2">
        {wonStage && (
          <button
            type="button"
            disabled={disabled || deal.status === 'WON'}
            onClick={() => onPick(wonStage)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
              deal.status === 'WON'
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/10',
            )}
          >
            <Trophy className="size-3.5" /> {deal.status === 'WON' ? 'Won' : 'Mark won'}
          </button>
        )}
        {lostStage && (
          <button
            type="button"
            disabled={disabled || deal.status === 'LOST'}
            onClick={() => onPick(lostStage)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
              deal.status === 'LOST'
                ? 'border-red-600 bg-red-600 text-white'
                : 'border-red-200 text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10',
            )}
          >
            <XCircle className="size-3.5" /> {deal.status === 'LOST' ? 'Lost' : 'Mark lost'}
          </button>
        )}
      </div>
    </div>
  )
}

export default function DealDetail({ id }) {
  const router = useRouter()
  const me = useCurrentUser()
  const { data: deal, loading, error, reload } = useRecord(`/api/deals/${id}`)
  const [stages, setStages] = useState([])
  const [dialog, setDialog] = useState(null)
  const [pendingLost, setPendingLost] = useState(null)
  const [moving, setMoving] = useState(false)

  useEffect(() => {
    api('/api/pipeline-stages').then(setStages).catch(() => {})
  }, [])

  if (loading) return <DetailSkeleton stages />
  if (error) return <ErrorBlock message={error} onRetry={reload} />

  const moveTo = async (stage, extra = {}) => {
    setMoving(true)
    try {
      await api(`/api/deals/${id}`, { method: 'PATCH', body: { stageId: stage.id, ...extra } })
      toast.success(stage.isWon ? 'Deal won 🎉' : stage.isLost ? 'Deal marked as lost' : `Moved to ${stage.name}`)
      reload()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setMoving(false)
    }
  }

  const value = Number(deal.value || 0)
  const probability = deal.status === 'WON' ? 100 : deal.status === 'LOST' ? 0 : deal.stage.probability
  const contactName = deal.contact ? personName(deal.contact) : null

  return (
    <>
      <BackLink href="/deals">Deal pipeline</BackLink>

      <RecordHeader
        avatar={<RecordAvatar icon={Handshake} />}
        title={deal.title}
        badges={<Pill value={deal.status} label={STATUS_LABEL[deal.status]} />}
        meta={[
          { icon: Users, text: contactName },
          { icon: Building2, text: deal.contact?.company },
          { icon: UserRound, text: personName(deal.owner) },
          {
            icon: deal.status === 'OPEN' ? CalendarClock : CalendarCheck,
            text:
              deal.status === 'OPEN'
                ? deal.expectedCloseDate && `Closes ${formatDate(deal.expectedCloseDate)}`
                : deal.closedAt && `Closed ${formatDate(deal.closedAt)}`,
          },
        ]}
        actions={
          <>
            <ContactButtons email={deal.contact?.email} phone={deal.contact?.phone} />
            <Button variant="outline" onClick={() => setDialog('edit')}>
              <Pencil /> Edit
            </Button>
            {me?.role !== 'SALES_REP' && <DeleteButton onClick={() => setDialog('delete')} label="Delete deal" />}
          </>
        }
      >
        <div className="bg-muted/50 border-t px-5 py-3">
          {stages.length ? (
            <StageStepper stages={stages} deal={deal} disabled={moving} onPick={(s) => (s.isLost ? setPendingLost(s) : moveTo(s))} />
          ) : (
            <div className="bg-muted h-8 animate-pulse rounded-full" />
          )}
        </div>
        {deal.status === 'LOST' && deal.lostReason && (
          <div className="border-t bg-red-50 px-5 py-3 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-200">
            <span className="font-semibold">Lost reason:</span> {deal.lostReason}
          </div>
        )}
      </RecordHeader>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="space-y-4">
            {deal.contact && <CallsPanel link={{ dealId: deal.id }} phone={deal.contact.phone} />}
            {deal.contact && <SmsPanel link={{ dealId: deal.id }} />}
            <ActivityPanel link={{ dealId: deal.id }} stacked />
          </div>
        </div>

        <div className="space-y-4">
          <InfoCard title="Deal value">
            <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{formatMoney(value, deal.currency)}</p>
            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="text-muted-foreground">Win probability</span>
                <span className="font-semibold">{probability}%</span>
              </div>
              <div className="bg-muted h-2 overflow-hidden rounded-full" role="progressbar" aria-valuenow={probability} aria-valuemin={0} aria-valuemax={100}>
                <div
                  className={cn('h-full rounded-full', deal.status === 'WON' ? 'bg-emerald-600' : 'bg-[linear-gradient(90deg,var(--primary),var(--accent))]')}
                  style={{ width: `${probability}%` }}
                />
              </div>
              {deal.status === 'OPEN' && (
                <p className="text-muted-foreground mt-2 text-xs">
                  Weighted value <span className="text-foreground font-semibold">{formatMoney((value * probability) / 100, deal.currency)}</span>
                </p>
              )}
            </div>
          </InfoCard>

          <InfoCard title="Deal details">
            <InfoList>
              <InfoRow icon={Users} label="Contact">
                {deal.contact && (
                  <Link href={`/contacts/${deal.contact.id}`} className={linkClass}>
                    {contactName}
                  </Link>
                )}
              </InfoRow>
              <InfoRow icon={Building2} label="Company">
                {deal.contact?.company}
              </InfoRow>
              <InfoRow icon={UserRound} label="Owner">
                {personName(deal.owner)}
              </InfoRow>
              <InfoRow icon={deal.status === 'OPEN' ? CalendarClock : CalendarCheck} label={deal.status === 'OPEN' ? 'Expected close' : 'Closed on'}>
                {formatDate(deal.status === 'OPEN' ? deal.expectedCloseDate : deal.closedAt)}
              </InfoRow>
              {deal.sourceLead && (
                <InfoRow icon={History} label="Source lead">
                  <Link href={`/leads/${deal.sourceLead.id}`} className={linkClass}>
                    {deal.sourceLead.name}
                  </Link>
                </InfoRow>
              )}
              <InfoRow icon={CalendarPlus} label="Created">
                {formatDate(deal.createdAt)}
              </InfoRow>
            </InfoList>
          </InfoCard>

          <InfoCard title="Stage history">
            <ol className="relative mt-3 ml-1 space-y-4 border-l pl-5">
              {deal.stageHistory.map((h) => (
                <li key={h.id} className="relative">
                  <span className="border-card bg-primary absolute top-1 -left-[25px] size-2.5 rounded-full border-2" />
                  <p className="text-sm font-medium">{h.fromStage ? `${h.fromStage.name} → ${h.toStage.name}` : `Created in ${h.toStage.name}`}</p>
                  <p className="text-muted-foreground text-xs">
                    {personName(h.changedBy)} · {formatDateTime(h.changedAt)}
                  </p>
                </li>
              ))}
            </ol>
          </InfoCard>
        </div>
      </div>

      <DealDialog open={dialog === 'edit'} onOpenChange={() => setDialog(null)} deal={deal} stages={stages} onSaved={reload} />
      <FormDialog
        open={Boolean(pendingLost)}
        onOpenChange={() => setPendingLost(null)}
        title="Mark deal as lost"
        submitLabel="Mark as lost"
        fields={[{ name: 'lostReason', label: 'Why was it lost?', type: 'textarea' }]}
        onSubmit={async (values) => moveTo(pendingLost, values)}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={() => setDialog(null)}
        title="Delete this deal?"
        description={`${deal.title} and its tasks, notes and history will be permanently removed.`}
        onConfirm={async () => {
          try {
            await api(`/api/deals/${id}`, { method: 'DELETE' })
            toast.success('Deal deleted')
            router.push('/deals')
          } catch (err) {
            toast.error(err.message)
          }
        }}
      />
    </>
  )
}
