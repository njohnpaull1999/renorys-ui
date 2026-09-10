'use client'

import {
  ChevronRight,
  ClipboardCheck,
  ShieldCheck,
  BadgeCheck,
  TriangleAlert,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { pendingActions, type PendingAction } from '@/lib/mock-data'
import { getPendingActions } from '@/lib/api/client'
import { toPendingAction } from '@/lib/api/adapters'
import { useApi } from '@/hooks/use-api'
import type { LucideIcon } from 'lucide-react'

const iconMap: Record<PendingAction['kind'], LucideIcon> = {
  ownership: ClipboardCheck,
  'access-review': ShieldCheck,
  certification: BadgeCheck,
  violation: TriangleAlert,
}

const emphasisMap: Record<
  PendingAction['emphasis'],
  { chip: string; count: string }
> = {
  neutral: { chip: 'bg-muted text-muted-foreground', count: 'text-foreground' },
  governance: {
    chip: 'bg-teal-muted text-teal-foreground',
    count: 'text-teal-foreground',
  },
  warning: {
    chip: 'bg-warning-muted text-warning-foreground',
    count: 'text-warning-foreground',
  },
  risk: { chip: 'bg-destructive/10 text-destructive', count: 'text-destructive' },
}

export function PendingActions({
  onSelect,
}: {
  onSelect: (intent: string) => void
}) {
  const { data } = useApi(getPendingActions)
  const actions = data ? data.map(toPendingAction) : pendingActions

  return (
    <div className="flex flex-col divide-y divide-border">
      {actions.map((action) => {
        const Icon = iconMap[action.kind]
        const e = emphasisMap[action.emphasis]
        const intent =
          action.kind === 'access-review'
            ? 'review'
            : action.kind === 'violation'
              ? 'manage'
              : 'review'
        return (
          <button
            key={action.id}
            onClick={() => onSelect(intent)}
            className="group flex items-center gap-3 py-3 text-left transition-colors first:pt-0 last:pb-0 hover:bg-transparent"
          >
            <span
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-lg',
                e.chip,
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium text-foreground">
                {action.title}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {action.description}
              </span>
            </div>
            <span
              className={cn(
                'text-lg font-semibold tabular-nums',
                e.count,
              )}
            >
              {action.count}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
          </button>
        )
      })}
    </div>
  )
}
