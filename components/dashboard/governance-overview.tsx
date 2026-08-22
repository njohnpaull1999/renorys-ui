import { LayoutGrid, BadgeCheck, TriangleAlert, ClipboardCheck } from 'lucide-react'

import { cn } from '@/lib/utils'
import { governanceMetrics, type GovernanceMetric } from '@/lib/mock-data'
import type { LucideIcon } from 'lucide-react'

const meta: Record<
  string,
  { icon: LucideIcon; ring: string; text: string }
> = {
  'm-active': {
    icon: LayoutGrid,
    ring: 'bg-brand-muted text-primary',
    text: 'text-foreground',
  },
  'm-cert': {
    icon: BadgeCheck,
    ring: 'bg-warning-muted text-warning-foreground',
    text: 'text-warning-foreground',
  },
  'm-violations': {
    icon: TriangleAlert,
    ring: 'bg-destructive/10 text-destructive',
    text: 'text-destructive',
  },
  'm-approvals': {
    icon: ClipboardCheck,
    ring: 'bg-teal-muted text-teal-foreground',
    text: 'text-teal-foreground',
  },
}

export function GovernanceOverview() {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {governanceMetrics.map((metric) => (
        <MetricCard key={metric.id} metric={metric} />
      ))}
    </div>
  )
}

function MetricCard({ metric }: { metric: GovernanceMetric }) {
  const m = meta[metric.id]
  const Icon = m.icon
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-lg',
            m.ring,
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <div className="flex flex-col gap-0.5">
        <span
          className={cn('text-2xl font-semibold tabular-nums', m.text)}
        >
          {metric.value}
        </span>
        <span className="text-sm font-medium text-foreground">
          {metric.label}
        </span>
        <span className="text-xs text-muted-foreground">{metric.hint}</span>
      </div>
    </div>
  )
}
