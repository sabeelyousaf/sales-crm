'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Play, Voicemail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { authFetch } from '@/lib/client-auth'
import { formatDateTime, timeAgo } from './format'

function VoicemailRow({ item }) {
  const [audio, setAudio] = useState({ loading: false, src: null })
  useEffect(() => () => audio.src && URL.revokeObjectURL(audio.src), [audio.src])

  const play = async () => {
    setAudio({ loading: true, src: null })
    try {
      const res = await authFetch(`/api/voicemails/${encodeURIComponent(item.id)}/audio`)
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Could not load voicemail (${res.status})`)
      setAudio({ loading: false, src: URL.createObjectURL(await res.blob()) })
    } catch (err) {
      toast.error(err.message)
      setAudio({ loading: false, src: null })
    }
  }

  return (
    <li className="border-b py-3 last:border-0">
      <div className="flex items-center gap-3">
        <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full">
          <Voicemail className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Voicemail · {item.duration}s</p>
          <p className="text-muted-foreground text-xs" title={formatDateTime(item.at)}>
            {timeAgo(item.at)} · {item.from}
          </p>
        </div>
        {!audio.src && (
          <Button variant="outline" size="sm" onClick={play} disabled={audio.loading}>
            {audio.loading ? <Loader2 className="animate-spin" /> : <Play />} Play
          </Button>
        )}
      </div>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      {audio.src && <audio src={audio.src} controls autoPlay className="mt-2 h-9 w-full" />}
    </li>
  )
}

export default function VoicemailList({ items = [] }) {
  if (!items.length) return null
  return (
    <ul className="mt-1 border-b">
      {items.map((v) => (
        <VoicemailRow key={v.id} item={v} />
      ))}
    </ul>
  )
}
