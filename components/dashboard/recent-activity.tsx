'use client'

import { Check } from 'lucide-react'

import { ConceptIcon } from '@/lib/icons'

import { cn } from '@/lib/utils'
import type { ActivityItem } from '@/lib/view-models'
import { getAudit } from '@/lib/api/client'
import { toActivityItem } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { EmptySection } from '@/components/shared/data-source'
import { Skeleton } from '@/components/ui/skeleton'
import type { LucideIcon } from 'lucide-react'

// Icons stay neutral; only a violation is coloured, because it is the one
// entry that is itself a problem.
const kindMeta: Record<ActivityItem['kind'], { icon: LucideIcon; tone: string }> = {
  created: { icon: ConceptIcon.create, tone: 'text-muted-foreground' },
  approved: { icon: Check, tone: 'text-muted-foreground' },
  reviewed: { icon: ConceptIcon.accessReview, tone: 'text-muted-foreground' },
  violation: { icon: ConceptIcon.violation, tone: 'text-destructive' },
  migration: { icon: ConceptIcon.migration, tone: 'text-muted-foreground' },
  archived: { icon: ConceptIcon.archive, tone: 'text-muted-foreground' },
}

/** What changed recently, from the audit log: one compact line per event. */
export function RecentActivity({
  onError,
  limit = 8,
}: {
  onError?: (message: string | null) => void
  limit?: number
} = {}) {
  const { items, loading } = useSectionData(
    (signal) => getAudit(limit, signal),
    toActivityItem,
    onError,
  )

  if (loading) {
    return (
      <div className="flex flex-col gap-2 px-4 pb-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-6 w-full" />
        ))}
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="px-4 pb-4">
        <EmptySection message="No recorded activity." />
      </div>
    )
  }

  return (
    <ol className="border-t border-border/70">
      {items.map((item) => {
        const m = kindMeta[item.kind] ?? kindMeta.reviewed
        const Icon = m.icon
        return (
          <li
            key={item.id}
            title={item.meta || undefined}
            className="flex items-center gap-2.5 border-b border-border/60 px-4 py-2 last:border-b-0"
          >
            <Icon className={cn('size-3.5 shrink-0', m.tone)} aria-hidden />
            <p className="min-w-0 flex-1 truncate text-[12.5px] text-foreground">
              <span className="font-medium">{item.actor}</span>{' '}
              <span className="text-muted-foreground">{item.action}</span>{' '}
              <span className="font-medium">{item.target}</span>
            </p>
            <span className="shrink-0 text-[11px] whitespace-nowrap text-muted-foreground">
              {item.time}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
