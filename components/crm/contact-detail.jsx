'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Briefcase, Building2, CalendarPlus, Handshake, Mail, MapPin, Pencil, Phone, Plus, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api-client'
import { formatMoney } from '@/lib/crm'
import ActivityPanel from './activity-panel'
import CallsPanel from './calls-panel'
import SmsPanel from './sms-panel'
import FormDialog from './form-dialog'
import { ConfirmDialog, ErrorBlock, Pill } from './controls'
import { DetailSkeleton } from './skeletons'
import { BackLink, ContactButtons, DeleteButton, InfoCard, InfoList, InfoRow, RecordAvatar, RecordHeader, linkClass } from './detail-layout'
import { contactFields } from './contacts-page'
import { DealDialog } from './deals-board'
import { useAssignableUsers, useCurrentUser, useRecord } from './hooks'
import { formatDate, personName } from './format'

const STATUS_LABEL = { OPEN: 'Open', WON: 'Won', LOST: 'Lost' }

function Stat({ label, value, tone }) {
  return (
    <div className="min-w-0 rounded-lg border px-3 py-2.5">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={`mt-0.5 truncate text-lg font-bold tabular-nums ${tone ?? ''}`}>{value}</p>
    </div>
  )
}

export default function ContactDetail({ id }) {
  const router = useRouter()
  const me = useCurrentUser()
  const users = useAssignableUsers()
  const { data: contact, loading, error, reload } = useRecord(`/api/contacts/${id}`)
  const [dialog, setDialog] = useState(null)

  if (loading) return <DetailSkeleton extraList />
  if (error) return <ErrorBlock message={error} onRetry={reload} />

  const name = personName(contact)
  const open = contact.deals.filter((d) => d.status === 'OPEN')
  const won = contact.deals.filter((d) => d.status === 'WON')
  const sum = (list) => list.reduce((t, d) => t + Number(d.value || 0), 0)

  return (
    <>
      <BackLink href="/contacts">All contacts</BackLink>

      <RecordHeader
        avatar={<RecordAvatar name={name} />}
        title={name}
        meta={[
          { icon: Briefcase, text: contact.jobTitle },
          { icon: Building2, text: contact.company },
          { icon: UserRound, text: personName(contact.owner) },
        ]}
        actions={
          <>
            <ContactButtons email={contact.email} phone={contact.phone} />
            <Button variant="outline" onClick={() => setDialog('edit')}>
              <Pencil /> Edit
            </Button>
            <Button onClick={() => setDialog('deal')}>
              <Plus /> New deal
            </Button>
            {me?.role !== 'SALES_REP' && <DeleteButton onClick={() => setDialog('delete')} label="Delete contact" />}
          </>
        }
      >
        <div className="bg-muted/50 grid grid-cols-3 gap-3 border-t px-5 py-3">
          <Stat label="Open deals" value={open.length} />
          <Stat label="Open pipeline" value={formatMoney(sum(open))} />
          <Stat label="Revenue won" value={formatMoney(sum(won))} tone="text-emerald-700 dark:text-emerald-300" />
        </div>
      </RecordHeader>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <InfoCard
            title={`Deals (${contact.deals.length})`}
            action={
              <Button variant="ghost" size="sm" onClick={() => setDialog('deal')}>
                <Plus /> Add deal
              </Button>
            }
          >
            {contact.deals.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <span className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-full">
                  <Handshake className="size-5" />
                </span>
                <p className="text-muted-foreground text-sm">No deals with this contact yet.</p>
              </div>
            ) : (
              <div className="mt-2">
                {contact.deals.map((d) => (
                  <Link
                    key={d.id}
                    href={`/deals/${d.id}`}
                    className="hover:bg-muted -mx-2 flex items-center gap-3 rounded-md border-b px-2 py-2.5 last:border-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{d.title}</p>
                      <p className="text-muted-foreground text-xs">
                        {d.stage.name}
                        {d.expectedCloseDate && d.status === 'OPEN' ? ` · closes ${formatDate(d.expectedCloseDate)}` : ''}
                      </p>
                    </div>
                    <Pill value={d.status} label={STATUS_LABEL[d.status]} />
                    <span className="w-24 text-right text-sm font-semibold tabular-nums">{formatMoney(d.value, d.currency)}</span>
                  </Link>
                ))}
              </div>
            )}
          </InfoCard>

          <CallsPanel link={{ contactId: contact.id }} phone={contact.phone} />

          <SmsPanel link={{ contactId: contact.id }} />

          <ActivityPanel link={{ contactId: contact.id }} stacked />
        </div>

        <InfoCard title="Contact details">
          <InfoList>
            <InfoRow icon={Mail} label="Email">
              {contact.email && (
                <a href={`mailto:${contact.email}`} className={linkClass}>
                  {contact.email}
                </a>
              )}
            </InfoRow>
            <InfoRow icon={Phone} label="Phone">
              {contact.phone}
            </InfoRow>
            <InfoRow icon={Building2} label="Company">
              {contact.company}
            </InfoRow>
            <InfoRow icon={Briefcase} label="Job title">
              {contact.jobTitle}
            </InfoRow>
            <InfoRow icon={MapPin} label="Address">
              {contact.address}
            </InfoRow>
            <InfoRow icon={UserRound} label="Owner">
              {personName(contact.owner)}
            </InfoRow>
            <InfoRow icon={CalendarPlus} label="Added">
              {formatDate(contact.createdAt)}
            </InfoRow>
          </InfoList>
        </InfoCard>
      </div>

      <FormDialog
        open={dialog === 'edit'}
        onOpenChange={() => setDialog(null)}
        title="Edit contact"
        fields={contactFields(users)}
        initial={{ ...contact, ownerId: String(contact.ownerId) }}
        onSubmit={async (values) => {
          await api(`/api/contacts/${id}`, { method: 'PATCH', body: values })
          toast.success('Contact updated')
          reload()
        }}
      />
      <DealDialog open={dialog === 'deal'} onOpenChange={() => setDialog(null)} contact={contact} onSaved={reload} />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={() => setDialog(null)}
        title="Delete this contact?"
        description={`${name} and their tasks and notes will be permanently removed. Their deals are kept without a contact.`}
        onConfirm={async () => {
          try {
            await api(`/api/contacts/${id}`, { method: 'DELETE' })
            toast.success('Contact deleted')
            router.push('/contacts')
          } catch (err) {
            toast.error(err.message)
          }
        }}
      />
    </>
  )
}
