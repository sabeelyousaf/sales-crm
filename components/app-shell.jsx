'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Bell, LogOut, Menu, Moon, Sun, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { useTheme } from '@/components/theme-provider'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import Sidebar, { NAV_ITEMS } from '@/components/sidebar'
import { useAppDispatch, useAppSelector } from '@/lib/store'
import { clearCredentials, setCredentials } from '@/lib/store/authSlice'
import { clearAuthToken } from '@/lib/client-auth'
import { api } from '@/lib/api-client'
import { ROLE_LABELS } from '@/lib/crm'
import { timeAgo } from '@/components/crm/format'
import { ShellSkeleton } from '@/components/crm/skeletons'
import { ZoomPhoneButton, ZoomPhoneProvider } from '@/components/crm/zoom-phone'

/** Chrome's own notification, so alerts show while another tab or app is in front. */
function desktopAlert(id, message, onOpen) {
  if (window.Notification?.permission !== 'granted') return
  try {
    // The tag stops several open CRM tabs showing the same alert more than once
    const alert = new window.Notification('Insurance CareRCM', { body: message, tag: `crm-${id}`, icon: '/icon.png' })
    alert.onclick = () => {
      window.focus()
      alert.close()
      onOpen()
    }
  } catch {
    // Some mobile browsers only allow these from a service worker
  }
}

export default function AppShell({ children }) {
  const router = useRouter()
  const pathname = usePathname()
  const activeNavId = pathname?.split('/')[1] || 'dashboard'
  const mainRef = useRef(null)
  // The frame stays mounted between pages, so start each new page at the top
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0)
  }, [pathname])
  const dispatch = useAppDispatch()
  const { isDark, toggleTheme } = useTheme()
  const user = useAppSelector((s) => s.auth.user)
  const token = useAppSelector((s) => s.auth.token)
  const [mounted, setMounted] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [notifications, setNotifications] = useState({ items: [], unread: 0 })
  const [bellOpen, setBellOpen] = useState(false)
  // 'default' (not asked yet), 'granted', 'denied', or null where unsupported
  const [permission, setPermission] = useState(null)
  useEffect(() => {
    setPermission(window.Notification?.permission ?? null)
  }, [])
  // Chrome only shows its permission prompt in answer to a click
  const enableDesktopAlerts = async () => {
    const result = await window.Notification.requestPermission()
    setPermission(result)
    if (result === 'granted') desktopAlert('enabled', 'Desktop alerts are on', () => {})
  }

  const signOut = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // the local session is cleared regardless
    }
    dispatch(clearCredentials())
    clearAuthToken()
    router.replace('/login')
  }, [dispatch, router])

  // Newest notification already seen; null until the first load, so old ones don't pop up
  const lastSeenId = useRef(null)
  const loadNotifications = useCallback(() => {
    api('/api/notifications')
      .then((data) => {
        setNotifications(data)
        const seen = lastSeenId.current
        lastSeenId.current = Math.max(seen ?? 0, ...data.items.map((n) => n.id))
        if (seen === null) return
        const fresh = data.items.filter((n) => n.id > seen && !n.readAt)
        for (const n of fresh.slice(0, 3)) {
          const open = () => {
            api(`/api/notifications/${n.id}/read`, { method: 'POST' }).then(loadNotifications).catch(() => {})
            if (n.linkUrl) router.push(n.linkUrl)
          }
          desktopAlert(n.id, n.message, open)
          toast(n.message, {
            id: `notification-${n.id}`,
            icon: <Bell className="size-4" />,
            duration: 10_000,
            closeButton: true,
            action: { label: 'Open', onClick: open },
          })
        }
        if (fresh.length > 3) toast(`${fresh.length - 3} more new notifications in the bell`)
      })
      .catch(() => {})
  }, [router])

  useEffect(() => {
    setMounted(true)
    if (!token) {
      signOut()
      return
    }
    // Re-validate the session: picks up role changes and deactivated accounts.
    api('/api/auth/me')
      .then(({ user: fresh }) => {
        if (!fresh) return signOut()
        if (['role', 'displayName', 'avatarUrl'].some((k) => (fresh[k] ?? null) !== (user?.[k] ?? null))) dispatch(setCredentials({ token, user: { ...user, ...fresh } }))
      })
      .catch(() => {})
    loadNotifications()
    const timer = setInterval(loadNotifications, 15_000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const nav = NAV_ITEMS.find((n) => n.id === activeNavId)
  const forbidden = user && nav?.roles && !nav.roles.includes(user.role)
  useEffect(() => {
    if (forbidden) router.replace('/dashboard')
  }, [forbidden, router])

  if (!mounted || !user || forbidden) return <ShellSkeleton />

  const name = user.displayName || user.email
  const openNotification = async (n) => {
    setBellOpen(false) // closes at once, not after the read mark is saved
    if (!n.readAt) await api(`/api/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {})
    loadNotifications()
    if (n.linkUrl) router.push(n.linkUrl)
  }

  return (
    <ZoomPhoneProvider>
    <div className="bg-background flex h-screen overflow-hidden">
      <Sidebar activeNavId={activeNavId} role={user.role} open={sidebarOpen} onNavigate={() => setSidebarOpen(false)} />
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-card flex h-16 shrink-0 items-center gap-3 border-b px-4 lg:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </Button>
          <h1 className="truncate text-lg font-bold">{nav?.label ?? (activeNavId === 'profile' ? 'Profile & security' : 'Insurance CareRCM')}</h1>
          <div className="ml-auto flex items-center gap-1">
            <ZoomPhoneButton />
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle color theme">
              {isDark ? <Sun className="size-5" /> : <Moon className="size-5" />}
            </Button>

            <Popover open={bellOpen} onOpenChange={setBellOpen}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications (${notifications.unread} unread)`}>
                  <Bell className="size-5" />
                  {notifications.unread > 0 && (
                    <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {notifications.unread > 9 ? '9+' : notifications.unread}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <div className="flex items-center justify-between border-b px-4 py-2.5">
                  <p className="text-sm font-semibold">Notifications</p>
                  {notifications.unread > 0 && (
                    <button
                      className="text-accent text-xs font-medium hover:underline"
                      onClick={() => api('/api/notifications/read-all', { method: 'POST' }).then(loadNotifications)}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                {permission === 'default' && (
                  <button className="text-accent hover:bg-muted w-full border-b px-4 py-2.5 text-left text-xs font-medium dark:text-[#a9c4d2]" onClick={enableDesktopAlerts}>
                    Turn on desktop alerts
                  </button>
                )}
                {permission === 'denied' && (
                  <p className="text-muted-foreground border-b px-4 py-2.5 text-xs">Desktop alerts are blocked. Allow notifications for this site in your browser settings, then reload.</p>
                )}
                <div className="max-h-80 overflow-y-auto">
                  {notifications.items.length === 0 && <p className="text-muted-foreground px-4 py-8 text-center text-sm">You're all caught up.</p>}
                  {notifications.items.map((n) => (
                    <button key={n.id} onClick={() => openNotification(n)} className="hover:bg-muted flex w-full gap-2.5 border-b px-4 py-2.5 text-left last:border-0">
                      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-accent'}`} />
                      <span className="min-w-0">
                        <span className="block text-sm">{n.message}</span>
                        <span className="text-muted-foreground text-xs">{timeAgo(n.createdAt)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="hover:bg-muted ml-1 flex items-center gap-2.5 rounded-lg py-1 pr-2 pl-1" aria-label="Account menu">
                  <Avatar className="size-8">
                    {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" className="object-cover" />}
                    <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">{name.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="hidden text-left sm:block">
                    <span className="block max-w-40 truncate text-sm leading-tight font-medium">{name}</span>
                    <span className="text-muted-foreground block text-xs leading-tight">{ROLE_LABELS[user.role] ?? user.role}</span>
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="truncate font-normal">{user.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/profile">
                    <UserRound /> Profile &amp; security
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={signOut}>
                  <LogOut /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main ref={mainRef} className="flex-1 overflow-y-auto p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
    </ZoomPhoneProvider>
  )
}
