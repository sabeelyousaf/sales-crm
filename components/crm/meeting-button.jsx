'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api-client'
import FormDialog from './form-dialog'

const fields = [
  { name: 'topic', label: 'Topic', required: true, full: true },
  { name: 'startTime', label: 'Date and time', type: 'datetime-local', required: true },
  { name: 'duration', label: 'Minutes', type: 'number', required: true },
]

/** Schedules a Zoom meeting for a lead / contact / deal. `link` is e.g. { leadId: 4 }. */
export default function MeetingButton({ link }) {
  const [open, setOpen] = useState(false)

  const submit = async (values) => {
    const { joinUrl } = await api('/api/meetings', {
      method: 'POST',
      body: { ...link, ...values, startTime: new Date(values.startTime).toISOString() },
    })
    window.dispatchEvent(new Event('crm:tasks-changed'))
    const copy = () => navigator.clipboard.writeText(joinUrl).then(() => toast.success('Link copied'), () => toast.error('Could not copy'))
    toast.success('Meeting scheduled. The join link is saved in the follow-up tasks.', { duration: 15_000, action: { label: 'Copy link', onClick: copy } })
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Video /> Meeting
      </Button>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Schedule Zoom meeting"
        fields={fields}
        initial={{ topic: 'Follow-up call', duration: 30 }}
        submitLabel="Schedule"
        onSubmit={submit}
      />
    </>
  )
}
