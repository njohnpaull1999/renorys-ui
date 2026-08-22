import type * as React from 'react'
import { cn } from '@/lib/utils'

export function SectionHeader({
  title,
  description,
  action,
  className,
}: {
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-end justify-between gap-4', className)}>
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[0.72rem] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
          {title}
        </h2>
        {description && (
          <p className="text-sm text-muted-foreground/80">{description}</p>
        )}
      </div>
      {action}
    </div>
  )
}
