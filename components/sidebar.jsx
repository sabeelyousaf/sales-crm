'use client'

import Link from 'next/link'
import { LayoutDashboard, UserPlus, Contact, KanbanSquare, CheckSquare, Users, ScrollText, Hash, MessagesSquare } from 'lucide-react'
import { cn } from '@/lib/utils'

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', href: '/leads', icon: UserPlus },
  { id: 'chats', label: 'Chats', href: '/chats', icon: MessagesSquare },
  { id: 'contacts', label: 'Contacts', href: '/contacts', icon: Contact },
  { id: 'deals', label: 'Deal Pipeline', href: '/deals', icon: KanbanSquare },
  { id: 'tasks', label: 'Tasks', href: '/tasks', icon: CheckSquare },
  { id: 'numbers', label: 'Phone Numbers', href: '/numbers', icon: Hash },
  { id: 'users', label: 'User Management', href: '/users', icon: Users, roles: ['ADMIN', 'SALES_MANAGER'], section: 'Administration' },
  { id: 'audit-log', label: 'Audit Log', href: '/audit-log', icon: ScrollText, roles: ['ADMIN'], section: 'Administration' },
]

export default function Sidebar({ activeNavId, role, open, onNavigate }) {
  const items = NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role))
  let lastSection

  return (
    <aside
      className={cn(
        'bg-sidebar text-sidebar-foreground fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r transition-transform lg:static lg:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full',
      )}
    >
      <Link href="/dashboard" className="flex h-16 items-center px-5" aria-label="Insurance CareRCM home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo.png" alt="Insurance CareRCM" className="h-9 w-auto dark:hidden" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-white.png" alt="" className="hidden h-9 w-auto dark:block" />
      </Link>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {items.map((item) => {
          const showSection = item.section && item.section !== lastSection
          lastSection = item.section
          const active = item.id === activeNavId
          return (
            <div key={item.id}>
              {showSection && (
                <p className="text-muted-foreground px-3 pt-5 pb-1.5 text-[11px] font-semibold tracking-wider uppercase">{item.section}</p>
              )}
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-sidebar-foreground/80 hover:text-sidebar-foreground',
                )}
              >
                <item.icon className="size-4 shrink-0" />
                {item.label}
              </Link>
            </div>
          )
        })}
      </nav>
    </aside>
  )
}
