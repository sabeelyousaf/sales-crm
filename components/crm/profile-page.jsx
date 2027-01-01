'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { BadgeCheck, Briefcase, CalendarDays, Camera, KeyRound, Loader2, Mail, Phone, ShieldCheck, ShieldOff, Trash2, UserRound, Users } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api-client'
import { ROLE_LABELS } from '@/lib/crm'
import { useAppDispatch, useAppSelector } from '@/lib/store'
import { setCredentials } from '@/lib/store/authSlice'
import { ErrorBlock, Pill } from './controls'
import { ProfileSkeleton } from './skeletons'
import { useRecord } from './hooks'
import { formatDate, personName } from './format'

/** Centre-crops a picture to a small square, so it is quick to save and load. */
async function toAvatar(file) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('That file is not a picture this browser can read')
  })
  const side = Math.min(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff' // JPEG has no transparency
  ctx.fillRect(0, 0, 256, 256)
  ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256)
  return canvas.toDataURL('image/jpeg', 0.85)
}

function Section({ icon: Icon, title, description, children }) {
  return (
    <Card className="gap-0 p-0">
      <div className="flex items-start gap-3 border-b px-5 py-4">
        <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
          <Icon className="size-4.5" aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-muted-foreground text-xs">{description}</p>
        </div>
      </div>
      <div className="p-5">{children}</div>
    </Card>
  )
}

function Detail({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3">
      <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-muted-foreground text-xs">{label}</dt>
        <dd className="truncate text-sm">{value || 'Not set'}</dd>
      </div>
    </div>
  )
}

function Field({ id, label, ...props }) {
  return (
    <div>
      <Label htmlFor={id} className="mb-1.5">{label}</Label>
      <Input id={id} {...props} />
    </div>
  )
}

function useSubmit() {
  const [busy, setBusy] = useState(false)
  const run = async (fn, success) => {
    setBusy(true)
    try {
      await fn()
      if (success) toast.success(success)
    } catch (err) {
      toast.error(err.message || 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }
  return [busy, run]
}

export default function ProfilePage() {
  const dispatch = useAppDispatch()
  const auth = useAppSelector((s) => s.auth)
  const { data: profile, loading, error, reload } = useRecord('/api/auth/profile')
  const [form, setForm] = useState(null)
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' })
  const [setup, setSetup] = useState(null) // { setupToken, qrDataUrl, manualKey }
  const [code, setCode] = useState('')
  const [disable, setDisable] = useState(null) // { password, code }
  const [savingProfile, runProfile] = useSubmit()
  const [savingPassword, runPassword] = useSubmit()
  const [saving2fa, run2fa] = useSubmit()
  const [savingPhoto, runPhoto] = useSubmit()
  const fileRef = useRef(null)

  // Kept on screen while it reloads after a save
  if (loading && !profile) return <ProfileSkeleton />
  if (error) return <ErrorBlock message={error} onRetry={reload} />

  const values = form ?? { displayName: profile.displayName ?? '', phone: profile.phone ?? '', jobTitle: profile.jobTitle ?? '' }
  const setValue = (key) => (e) => setForm({ ...values, [key]: e.target.value })

  const savePhoto = (avatarUrl) =>
    runPhoto(async () => {
      const updated = await api('/api/auth/profile', { method: 'PATCH', body: { avatarUrl } })
      // The top bar reads the picture from here
      dispatch(setCredentials({ token: auth.token, user: { ...auth.user, avatarUrl: updated.avatarUrl } }))
      await reload()
    }, avatarUrl ? 'Photo updated' : 'Photo removed')

  const choosePhoto = (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so the same file can be picked again
    if (!file) return
    if (file.size > 10_000_000) return toast.error('Choose a picture under 10 MB')
    runPhoto(async () => savePhoto(await toAvatar(file)))
  }

  const name = profile.displayName || profile.email

  const saveProfile = (e) => {
    e.preventDefault()
    runProfile(async () => {
      const updated = await api('/api/auth/profile', { method: 'PATCH', body: values })
      dispatch(setCredentials({ token: auth.token, user: { ...auth.user, displayName: updated.displayName } }))
      setForm(null)
      reload()
    }, 'Profile updated')
  }

  const changePassword = (e) => {
    e.preventDefault()
    if (passwords.newPassword !== passwords.confirm) return toast.error('The two new passwords do not match')
    runPassword(async () => {
      await api('/api/auth/change-password', { method: 'POST', body: passwords })
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' })
    }, 'Password changed')
  }

  return (
    <div className="mx-auto grid max-w-6xl items-start gap-5 lg:grid-cols-[20rem_1fr]">
      <Card className="gap-0 overflow-hidden p-0 lg:sticky lg:top-0">
        <div className="h-24 bg-linear-to-br from-[#2f4058] to-[#6f97ab]" />
        <div className="flex flex-col items-center px-5 pb-5 text-center">
          <div className="relative -mt-12">
            <Avatar className="border-card size-24 border-4 shadow-sm">
              {profile.avatarUrl && <AvatarImage src={profile.avatarUrl} alt={`Photo of ${name}`} className="object-cover" />}
              <AvatarFallback className="bg-primary text-primary-foreground text-2xl font-semibold">{name.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={savingPhoto}
              className="bg-card hover:bg-muted absolute right-0 bottom-0 flex size-8 cursor-pointer items-center justify-center rounded-full border shadow-sm disabled:cursor-wait"
              aria-label="Upload a photo"
              title="Upload a photo"
            >
              {savingPhoto ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={choosePhoto} />
          </div>
          <h2 className="mt-3 max-w-full truncate text-lg font-bold">{name}</h2>
          <p className="text-muted-foreground mb-2 max-w-full truncate text-sm">{profile.email}</p>
          <Pill value={profile.role} label={ROLE_LABELS[profile.role]} />
          {profile.avatarUrl && (
            <Button variant="ghost" size="sm" className="text-muted-foreground mt-2" disabled={savingPhoto} onClick={() => savePhoto(null)}>
              <Trash2 /> Remove photo
            </Button>
          )}
        </div>
        <dl className="space-y-3 border-t px-5 py-4">
          <Detail icon={Briefcase} label="Job title" value={profile.jobTitle} />
          <Detail icon={Phone} label="Phone" value={profile.phone} />
          {profile.manager && <Detail icon={Users} label="Reports to" value={personName(profile.manager)} />}
          <Detail icon={CalendarDays} label="Member since" value={formatDate(profile.createdAt)} />
          <Detail icon={BadgeCheck} label="Two-factor" value={profile.twoFactorEnabled ? 'On' : 'Off'} />
        </dl>
      </Card>

      <div className="space-y-5">
        <Section icon={UserRound} title="Personal information" description="Your name and contact details, as your team sees them.">
          <form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-2">
            <Field id="displayName" label="Full name" autoComplete="name" value={values.displayName} onChange={setValue('displayName')} />
            <div>
              <Label htmlFor="email" className="mb-1.5">
                <Mail className="size-3.5" /> Email
              </Label>
              <Input id="email" value={profile.email} disabled />
            </div>
            <Field id="jobTitle" label="Job title" placeholder="e.g. Business Development Manager" value={values.jobTitle} onChange={setValue('jobTitle')} />
            <Field id="phone" label="Phone" type="tel" autoComplete="tel" placeholder="+1 954 000 0000" value={values.phone} onChange={setValue('phone')} />
            <div className="flex justify-end gap-2 sm:col-span-2">
              {form && (
                <Button type="button" variant="outline" onClick={() => setForm(null)}>
                  Cancel
                </Button>
              )}
              <Button type="submit" disabled={savingProfile || !form}>
                {savingProfile && <Loader2 className="animate-spin" />} Save changes
              </Button>
            </div>
          </form>
        </Section>

        <Section icon={KeyRound} title="Password" description="Use at least 8 characters that you don't use anywhere else.">
          <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2 sm:w-[calc(50%-0.5rem)]">
              <Field id="currentPassword" label="Current password" type="password" required autoComplete="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
            </div>
            <Field id="newPassword" label="New password" type="password" required minLength={8} autoComplete="new-password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} />
            <Field id="confirmPassword" label="Confirm new password" type="password" required autoComplete="new-password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} />
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" disabled={savingPassword}>
                {savingPassword && <Loader2 className="animate-spin" />} Change password
              </Button>
            </div>
          </form>
        </Section>

      <Card className="gap-0 p-5">
        <div className="flex flex-wrap items-center gap-3">
          {profile.twoFactorEnabled ? <ShieldCheck className="size-6 text-emerald-600" /> : <ShieldOff className="text-muted-foreground size-6" />}
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">Two-factor authentication</h3>
            <p className="text-muted-foreground text-sm">
              {profile.twoFactorEnabled ? 'On. You are asked for a code from your authenticator app when you sign in.' : 'Off. Add a second step at sign-in using an authenticator app.'}
            </p>
          </div>
          {!profile.twoFactorEnabled && !setup && (
            <Button disabled={saving2fa} onClick={() => run2fa(async () => setSetup(await api('/api/auth/2fa/setup', { method: 'POST' })))}>
              Set up
            </Button>
          )}
          {profile.twoFactorEnabled && !disable && (
            <Button variant="outline" onClick={() => setDisable({ password: '', code: '' })}>
              Turn off
            </Button>
          )}
        </div>

        {setup && (
          <form
            className="mt-4 flex flex-col gap-4 border-t pt-4 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault()
              run2fa(async () => {
                await api('/api/auth/2fa/enable', { method: 'POST', body: { setupToken: setup.setupToken, code } })
                setSetup(null)
                setCode('')
                reload()
              }, 'Two-factor authentication is on')
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qrDataUrl} alt="QR code for your authenticator app" className="size-44 rounded-lg border bg-white p-1" />
            <div className="max-w-sm space-y-3">
              <p className="text-sm">Scan the QR code with your authenticator app, or enter this key manually:</p>
              <p className="bg-muted rounded-md px-3 py-2 font-mono text-xs break-all">{setup.manualKey}</p>
              <Field id="totp" label="6-digit code from the app" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
              <div className="flex gap-2">
                <Button type="submit" disabled={saving2fa || code.length !== 6}>
                  Turn on
                </Button>
                <Button type="button" variant="outline" onClick={() => setSetup(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          </form>
        )}

        {disable && (
          <form
            className="mt-4 grid max-w-md gap-3 border-t pt-4"
            onSubmit={(e) => {
              e.preventDefault()
              run2fa(async () => {
                await api('/api/auth/2fa/disable', { method: 'POST', body: disable })
                setDisable(null)
                reload()
              }, 'Two-factor authentication is off')
            }}
          >
            <Field id="disable-password" label="Your password" type="password" required autoComplete="current-password" value={disable.password} onChange={(e) => setDisable({ ...disable, password: e.target.value })} />
            <Field id="disable-code" label="6-digit code from the app" inputMode="numeric" maxLength={6} required value={disable.code} onChange={(e) => setDisable({ ...disable, code: e.target.value.replace(/\D/g, '') })} />
            <div className="flex gap-2">
              <Button type="submit" disabled={saving2fa}>
                Turn off two-factor
              </Button>
              <Button type="button" variant="outline" onClick={() => setDisable(null)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </Card>
      </div>
    </div>
  )
}
