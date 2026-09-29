'use client'
// Polaris Classic: the origin/master version of components/dashboard/recent-activity.tsx, kept for the Classic theme.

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

// Timeline nodes stay neutral; only a violation is coloured, because it is
// the one entry that is itself a problem.
const kindMeta: Record<ActivityItem['kind'], { icon: LucideIcon; ring: string }> = {
  created: { icon: ConceptIcon.create, ring: 'text-muted-foreground' },
  approved: { icon: Check, ring: 'text-muted-foreground' },
  reviewed: { icon: ConceptIcon.accessReview, ring: 'text-muted-foreground' },
  violation: { icon: ConceptIcon.violation, ring: 'border-destructive/30 text-destructive' },
  migration: { icon: ConceptIcon.migration, ring: 'text-muted-foreground' },
  archived: { icon: ConceptIcon.archive, ring: 'text-muted-foreground' },
}

export function RecentActivity({
  onError,
}: {
  onError?: (message: string | null) => void
} = {}) {
  const { items, loading } = useSectionData(
    (signal) => getAudit(8, signal),
    toActivityItem,
    onError,
  )

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    )
  }

  if (items.length === 0) {
    return <EmptySection message="No recorded activity." />
  }

  return (
    <ol className="flex flex-col">
      {items.map((item, i) => {
        const m = kindMeta[item.kind] ?? kindMeta.reviewed
        const Icon = m.icon
        const isLast = i === items.length - 1
        return (
          <li key={item.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card',
                  m.ring,
                )}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              {!isLast && <span className="w-px flex-1 bg-border" />}
            </div>
            <div className={cn('flex flex-col gap-0.5 pb-5', isLast && 'pb-0')}>
              <p className="text-sm text-foreground">
                <span className="font-medium">{item.actor}</span>{' '}
                <span className="text-muted-foreground">{item.action}</span>{' '}
                <span className="font-medium">{item.target}</span>
              </p>
              <p className="text-xs text-muted-foreground">{item.meta}</p>
              <span className="text-xs text-muted-foreground/60">
                {item.time}
              </span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
