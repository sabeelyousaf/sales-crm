'use client'

import { Card } from '@/components/ui/card'

export default function StatCard({ label, value, description, icon: Icon, tone = 'primary' }) {
  const toneClasses = {
    primary: { wrapper: 'bg-primary/10 dark:bg-[#6f97ab]/20', icon: 'text-primary dark:text-[#a9c4d2]' },
    accent: { wrapper: 'bg-accent/10 dark:bg-[#6f97ab]/20', icon: 'text-accent dark:text-[#a9c4d2]' },
    danger: { wrapper: 'bg-red-100 dark:bg-red-500/20', icon: 'text-red-700 dark:text-red-300' },
    money: { wrapper: 'bg-emerald-100 dark:bg-emerald-500/20', icon: 'text-emerald-700 dark:text-emerald-300' },
    info: { wrapper: 'bg-[#dde8ee] dark:bg-[#6f97ab]/20', icon: 'text-[#4f7489] dark:text-[#a9c4d2]' },
  }[tone] || { wrapper: 'bg-muted', icon: 'text-muted-foreground' }

  return (
    <Card className="border-border p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-semibold text-foreground">{value}</p>
          {description && (
            <p className="mt-2 text-xs text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {Icon && (
          <div className={`flex h-12 w-12 items-center justify-center rounded-lg ${toneClasses.wrapper}`}>
            <Icon className={`h-6 w-6 ${toneClasses.icon}`} />
          </div>
        )}
      </div>
    </Card>
  )
}

