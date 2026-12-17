'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react'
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
import { personName } from './format'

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

  if (loading) return <ProfileSkeleton />
  if (error) return <ErrorBlock message={error} onRetry={reload} />

  const values = form ?? { displayName: profile.displayName ?? '', phone: profile.phone ?? '', jobTitle: profile.jobTitle ?? '' }
  const setValue = (key) => (e) => setForm({ ...values, [key]: e.target.value })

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
    <div className="mx-auto grid max-w-4xl gap-4 lg:grid-cols-2">
      <Card className="gap-0 p-5 lg:col-span-2">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-xl font-bold">{profile.displayName || profile.email}</h2>
            <p className="text-muted-foreground text-sm">{profile.email}</p>
          </div>
          <Pill value={profile.role} label={ROLE_LABELS[profile.role]} />
          {profile.manager && <p className="text-muted-foreground text-sm sm:ml-auto">Reports to {personName(profile.manager)}</p>}
        </div>
      </Card>

      <Card className="gap-0 p-5">
        <h3 className="mb-4 text-sm font-semibold">Your details</h3>
        <form onSubmit={saveProfile} className="space-y-4">
          <Field id="displayName" label="Full name" value={values.displayName} onChange={setValue('displayName')} />
          <Field id="jobTitle" label="Job title" value={values.jobTitle} onChange={setValue('jobTitle')} />
          <Field id="phone" label="Phone" type="tel" value={values.phone} onChange={setValue('phone')} />
          <Button type="submit" disabled={savingProfile || !form}>
            {savingProfile && <Loader2 className="animate-spin" />} Save details
          </Button>
        </form>
      </Card>

      <Card className="gap-0 p-5">
        <h3 className="mb-4 text-sm font-semibold">Change password</h3>
        <form onSubmit={changePassword} className="space-y-4">
          <Field id="currentPassword" label="Current password" type="password" required autoComplete="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
          <Field id="newPassword" label="New password (min. 8 characters)" type="password" required minLength={8} autoComplete="new-password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} />
          <Field id="confirmPassword" label="Confirm new password" type="password" required autoComplete="new-password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} />
          <Button type="submit" disabled={savingPassword}>
            {savingPassword && <Loader2 className="animate-spin" />} Change password
          </Button>
        </form>
      </Card>

      <Card className="gap-0 p-5 lg:col-span-2">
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
  )
}
