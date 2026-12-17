'use client'

import { Button } from '@/components/ui/button'

export default function EmptyState({ icon: Icon, title, description, actionLabel, onAction, className = '' }) {
  return (
    <div
      className={`flex flex-col items-center justify-center py-12 min-h-[220px] text-center gap-3 ${className}`}
    >
      {Icon && <Icon className="h-8 w-8 text-muted-foreground" />}
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground mt-1">{description}</p>
      </div>
      {onAction && actionLabel && (
        <Button size="sm" variant="outline" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  )
}

