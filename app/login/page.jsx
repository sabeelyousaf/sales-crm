'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { useAppDispatch } from '@/lib/store'
import { setCredentials, clearCredentials } from '@/lib/store/authSlice'
import { setAuthToken, clearAuthToken } from '@/lib/client-auth'
import { readJsonEnvelope } from '@/lib/api-envelope'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import ThemeToggle from '@/components/theme-toggle'
import {
  ArrowRight,
  
  Clock3,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Mail,
  ShieldCheck,
  Shield,
} from 'lucide-react'

const loginPageStyles = `
  input:-webkit-autofill,
  input:-webkit-autofill:hover,
  input:-webkit-autofill:focus {
    -webkit-box-shadow: 0 0 0 1000px white inset !important;
    -webkit-text-fill-color: black !important;
    caret-color: black !important;
  }

  .dark input:-webkit-autofill,
  .dark input:-webkit-autofill:hover,
  .dark input:-webkit-autofill:focus {
    -webkit-box-shadow: 0 0 0 1000px #0f172a inset !important;
    -webkit-text-fill-color: #fff !important;
    caret-color: #fff !important;
  }

  input::placeholder {
    color: #999 !important;
    -webkit-text-fill-color: #999 !important;
  }
`

export default function LoginPage() {
  const router = useRouter()
  const dispatch = useAppDispatch()
  const [phase, setPhase] = useState('credentials')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [loading, setLoading] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [pendingToken, setPendingToken] = useState('')
  const [otp, setOtp] = useState('')

  const finishSignIn = (payload) => {
    if (payload.token && payload.user) {
      dispatch(setCredentials({ token: payload.token, user: payload.user }))
      setAuthToken(payload.token)
    }
    toast.success('Signed in successfully.')
    const redirect = new URLSearchParams(window.location.search).get('redirect')
    // Only follow same-site paths so the login link cannot be used to bounce users elsewhere
    router.replace(redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/dashboard')
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    setLoginError('')
    if (!email || !password) {
      setLoginError('Please enter email and password.')
      return
    }
    try {
      setLoading(true)
      dispatch(clearCredentials())
      clearAuthToken()
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const { data } = await readJsonEnvelope(res)
      if (data.twoFactorRequired && data.pendingToken) {
        setPendingToken(data.pendingToken)
        setOtp('')
        setPhase('2fa')
        toast.message('Enter the 6-digit code from your authenticator app.')
        return
      }
      finishSignIn(data)
    } catch (err) {
      setLoginError(err.message ?? 'Invalid email or password.')
    } finally {
      setLoading(false)
    }
  }

  const handleVerify2fa = async (e) => {
    e?.preventDefault?.()
    setLoginError('')
    if (!pendingToken || otp.length !== 6) {
      setLoginError('Enter the 6-digit code from your authenticator app.')
      return
    }
    try {
      setLoading(true)
      const res = await fetch('/api/auth/verify-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pendingToken, code: otp }),
      })
      const { data } = await readJsonEnvelope(res)
      finishSignIn(data)
    } catch (err) {
      setLoginError(err.message ?? 'Invalid code. Try again.')
    } finally {
      setLoading(false)
    }
  }

  const backToCredentials = () => {
    setPhase('credentials')
    setPendingToken('')
    setOtp('')
    setLoginError('')
  }

  return (
    <div className="relative h-screen overflow-hidden bg-background p-3 md:p-4 dark:bg-slate-950">
      <style dangerouslySetInnerHTML={{ __html: loginPageStyles }} />
      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle className="border border-slate-200 bg-white/80 backdrop-blur dark:border-border dark:bg-card/80" />
      </div>
      <main className="mx-auto grid h-full w-full max-w-6xl overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-2xl md:grid-cols-2 dark:border-border dark:bg-card">
        <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#2f4058] to-[#4f7489] p-8 text-white md:flex lg:p-10">
          <div className="relative z-10 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-white.png" alt="Insurance CareRCM" className="h-14 w-auto" />
          </div>
          <div className="relative z-10 mt-12">
            <h2 className="text-2xl font-extrabold leading-tight">
              Your leads, deals,
              <br />
              and follow-ups—
              <br />
              in one clear view.
            </h2>
            <p className="mt-3 max-w-sm text-sm text-slate-200 lg:text-base">
              Capture leads, move deals through the pipeline, never miss a follow-up, and see how the
              whole team is performing—all built for sales teams.
            </p>
          </div>
          <div className="relative z-10 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-200">
            <span className="flex items-center gap-1.5">
              <FileText className="h-4 w-4 shrink-0" /> Leads &amp; contacts
            </span>
            <span className="flex items-center gap-1.5">
              <Clock3 className="h-4 w-4 shrink-0" /> Pipeline &amp; follow-ups
            </span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 shrink-0" /> Secure roles
            </span>
          </div>
          <div className="absolute -bottom-20 -right-20 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
        </section>

        <section className="flex flex-col justify-center bg-white p-5 md:p-8 lg:p-10 dark:bg-card">
          <div className="mb-6 md:hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.png" alt="Insurance CareRCM" className="h-12 w-auto dark:hidden" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-white.png" alt="" className="hidden h-12 w-auto dark:block" />
          </div>

          <div className="mx-auto w-full max-w-md">
            <div className="mb-6">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-foreground">
                {phase === '2fa' ? 'Two-factor authentication' : 'Welcome Back'}
              </h1>
              <p className="mt-1.5 text-xs font-medium text-slate-500 dark:text-muted-foreground">
                {phase === '2fa'
                  ? 'Enter the code from your authenticator app to finish signing in.'
                  : 'Sign in to your sales dashboard.'}
              </p>
            </div>

            {phase === '2fa' ? (
              <form onSubmit={handleVerify2fa} className="space-y-5">
                <div className="flex justify-center">
                  <div className="rounded-full bg-primary/10 p-3">
                    <Shield className="h-8 w-8 text-primary" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="mb-2 block text-center text-[11px] font-bold uppercase tracking-widest text-slate-600 dark:text-muted-foreground">
                    Authentication code
                  </Label>
                  <div className="flex justify-center">
                    <InputOTP maxLength={6} value={otp} onChange={setOtp}>
                      <InputOTPGroup>
                        <InputOTPSlot index={0} />
                        <InputOTPSlot index={1} />
                        <InputOTPSlot index={2} />
                        <InputOTPSlot index={3} />
                        <InputOTPSlot index={4} />
                        <InputOTPSlot index={5} />
                      </InputOTPGroup>
                    </InputOTP>
                  </div>
                </div>
                {loginError && (
                  <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-center text-xs font-medium text-red-700">
                    {loginError}
                  </p>
                )}
                <Button
                  type="submit"
                  className="h-10 w-full rounded-lg bg-gradient-to-r from-primary to-primary-container text-sm text-primary-foreground hover:opacity-95 disabled:opacity-60"
                  disabled={loading || otp.length !== 6}
                >
                  {loading ? 'Verifying…' : 'Verify & continue'}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
                <Button
                  type="button"
                variant="ghost"
                className="h-9 w-full text-xs font-semibold text-slate-600 dark:text-muted-foreground"
                onClick={backToCredentials}
                  disabled={loading}
                >
                  Back to sign in
                </Button>
              </form>
            ) : null}

            {phase === 'credentials' ? (
            <form onSubmit={handleLogin} className="space-y-4.5">
              <div>
                <Label className="mb-2 block text-[11px] font-bold uppercase tracking-widest text-slate-600 dark:text-muted-foreground">
                  Email Address
                </Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      if (loginError) setLoginError('')
                    }}
                    placeholder="Enter email address"
                    className="h-10 rounded-lg !border !border-slate-300 !bg-white pl-11 text-sm !text-black focus-visible:ring-2 focus-visible:ring-[#a9c4d2] dark:!border-slate-700 dark:!bg-slate-900 dark:!text-white dark:focus-visible:ring-sky-800"
                    required
                  />
                </div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <Label className="block text-[11px] font-bold uppercase tracking-widest text-slate-600 dark:text-muted-foreground">
                    Password
                  </Label>
                  <Link href="/forgot-password" className="text-xs font-bold text-primary hover:underline dark:text-[#a9c4d2]">
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (loginError) setLoginError('')
                    }}
                    placeholder="••••••••"
                    className="h-10 rounded-lg !border !border-slate-300 !bg-white pl-11 pr-11 text-sm !text-black focus-visible:ring-2 focus-visible:ring-[#a9c4d2] dark:!border-slate-700 dark:!bg-slate-900 dark:!text-white dark:focus-visible:ring-sky-800"
                    required
                  />
                  <button
                    type="button"
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-primary dark:text-slate-400 dark:hover:text-[#a9c4d2]"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="remember"
                  checked={rememberMe}
                  onCheckedChange={(value) => setRememberMe(Boolean(value))}
                />
                <Label htmlFor="remember" className="text-xs font-normal text-slate-600 dark:text-muted-foreground">
                  Keep me signed in on this device
                </Label>
              </div>
              {loginError && (
                <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {loginError}
                </p>
              )}
              <Button
                type="submit"
                className="h-10 w-full rounded-lg bg-gradient-to-r from-primary to-primary-container text-sm text-primary-foreground hover:opacity-95 disabled:opacity-60"
                disabled={loading}
              >
                {loading ? 'Signing in...' : 'Sign In'}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </form>
            ) : null}

         
          </div>
        </section>
      </main>
      <footer className="pointer-events-none fixed bottom-2 left-1/2 w-full -translate-x-1/2 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500/70 md:bottom-4 dark:text-slate-400/70">
        © 2026 Insurance CareRCM. All Rights Reserved.
      </footer>
    </div>
  )
}
