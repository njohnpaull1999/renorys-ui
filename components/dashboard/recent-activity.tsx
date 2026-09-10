'use client'

import {
  Archive,
  ArrowLeftRight,
  Check,
  Plus,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type { ActivityItem } from '@/lib/view-models'
import { getAudit } from '@/lib/api/client'
import { toActivityItem } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { EmptySection } from '@/components/shared/data-source'
import { Skeleton } from '@/components/ui/skeleton'
import type { LucideIcon } from 'lucide-react'

const kindMeta: Record<
  ActivityItem['kind'],
  { icon: LucideIcon; ring: string }
> = {
  created: { icon: Plus, ring: 'bg-brand-muted text-primary' },
  approved: { icon: Check, ring: 'bg-success-muted text-success' },
  reviewed: { icon: ShieldCheck, ring: 'bg-teal-muted text-teal-foreground' },
  violation: {
    icon: TriangleAlert,
    ring: 'bg-destructive/10 text-destructive',
  },
  migration: {
    icon: ArrowLeftRight,
    ring: 'bg-warning-muted text-warning-foreground',
  },
  archived: { icon: Archive, ring: 'bg-muted text-muted-foreground' },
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
                  'flex size-8 shrink-0 items-center justify-center rounded-full',
                  m.ring,
                )}
              >
                <Icon className="size-4" />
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
