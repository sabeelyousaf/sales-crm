'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import ThemeToggle from '@/components/theme-toggle'

export default function ForgotPasswordPage() {
  const router = useRouter()
  const [step, setStep] = useState('email') // 'email' | 'reset'
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const post = async (url, body) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.message || json.error || 'Something went wrong. Please try again.')
    return json
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (step === 'reset') {
      if (newPassword.length < 8) return setError('Password must be at least 8 characters.')
      if (newPassword !== confirm) return setError('The two passwords do not match.')
    }
    setLoading(true)
    try {
      if (step === 'email') {
        await post('/api/auth/forgot', { email })
        setStep('reset')
      } else {
        await post('/api/auth/reset-password', { email, otp: otp.trim(), newPassword })
        toast.success('Password updated. You can sign in now.')
        router.replace('/login')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-background relative flex min-h-screen items-center justify-center p-4">
      <ThemeToggle className="absolute top-4 right-4" />
      <Card className="w-full max-w-md gap-0 p-6 sm:p-8">
        <Link href="/login" className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1 text-sm">
          <ArrowLeft className="size-4" /> Back to sign in
        </Link>
        <h1 className="text-2xl font-bold">{step === 'email' ? 'Reset your password' : 'Enter your reset code'}</h1>
        <p className="text-muted-foreground mt-1.5 mb-6 text-sm">
          {step === 'email'
            ? "Enter your account email and we'll send you a 6-digit code."
            : `If ${email} has an account, a code is on its way. It expires in 15 minutes.`}
        </p>
        <form onSubmit={submit} className="space-y-4">
          {step === 'email' ? (
            <div>
              <Label htmlFor="email" className="mb-1.5">Email</Label>
              <Input id="email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
            </div>
          ) : (
            <>
              <div>
                <Label htmlFor="otp" className="mb-1.5">6-digit code</Label>
                <Input id="otp" inputMode="numeric" maxLength={6} required autoFocus value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} />
              </div>
              <div>
                <Label htmlFor="new-password" className="mb-1.5">New password</Label>
                <Input id="new-password" type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
              </div>
              <div>
                <Label htmlFor="confirm-password" className="mb-1.5">Confirm new password</Label>
                <Input id="confirm-password" type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading && <Loader2 className="animate-spin" />}
            {step === 'email' ? 'Send reset code' : 'Update password'}
          </Button>
          {step === 'reset' && (
            <button type="button" className="text-accent w-full text-center text-sm hover:underline" onClick={() => setStep('email')}>
              Use a different email
            </button>
          )}
        </form>
      </Card>
    </div>
  )
}
