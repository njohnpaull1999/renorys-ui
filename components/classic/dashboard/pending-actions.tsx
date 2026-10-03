'use client'
// Polaris Classic: the origin/master version of components/dashboard/pending-actions.tsx, kept for the Classic theme.

import { ChevronRight } from 'lucide-react'

import { ConceptIcon } from '@/lib/icons'

import { cn } from '@/lib/utils'
import type { PendingAction } from '@/lib/view-models'
import { getPendingActions } from '@/lib/api/client'
import { toPendingAction } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { EmptySection } from '@/components/shared/data-source'
import { Skeleton } from '@/components/ui/skeleton'
import type { LucideIcon } from 'lucide-react'

const iconMap: Record<PendingAction['kind'], LucideIcon> = {
  ownership: ConceptIcon.approval,
  'access-review': ConceptIcon.accessReview,
  certification: ConceptIcon.certification,
  violation: ConceptIcon.violation,
  'archive-candidate': ConceptIcon.archive,
}

// The icon names the kind of task; only the count carries urgency.
const countTone: Record<PendingAction['emphasis'], string> = {
  neutral: 'text-foreground',
  governance: 'text-foreground',
  warning: 'text-warning-foreground',
  risk: 'text-destructive',
}

export function PendingActions({
  onSelect,
  onError,
}: {
  onSelect: (intent: string) => void
  onError?: (message: string | null) => void
}) {
  const { items, loading } = useSectionData(
    getPendingActions,
    toPendingAction,
    onError,
  )

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    )
  }

  if (items.length === 0) {
    return <EmptySection message="Nothing to show — no data from the service." />
  }

  return (
    <div className="flex flex-col divide-y divide-border">
      {items.map((action) => {
        // The service types `kind` as a plain string, so an unrecognised value
        // must degrade to a neutral icon rather than render `<undefined />`,
        // which React throws on.
        const Icon = iconMap[action.kind] ?? ConceptIcon.approval
        const count = countTone[action.emphasis] ?? countTone.neutral
        const intent =
          action.kind === 'access-review'
            ? 'review'
            : action.kind === 'violation' || action.kind === 'archive-candidate'
              ? 'manage'
              : 'review'
        return (
          <button
            key={action.id}
            onClick={() => onSelect(intent)}
            className="group flex items-center gap-3 py-3 text-left transition-colors first:pt-0 last:pb-0 hover:bg-transparent"
          >
            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium text-foreground">
                {action.title}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {action.description}
              </span>
            </div>
            <span
              className={cn('text-base font-semibold tabular-nums', count)}
            >
              {action.count}
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 group-hover:text-muted-foreground" aria-hidden />
          </button>
        )
      })}
    </div>
  )
}
