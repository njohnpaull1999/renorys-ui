'use client'
// Polaris Classic: the origin/master version of components/dashboard/governance-overview.tsx, kept for the Classic theme.

import type { GovernanceMetric } from '@/lib/view-models'
import { getMetrics } from '@/lib/api/client'
import { toMetric } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { Skeleton } from '@/components/ui/skeleton'
import { Stat } from '@/components/classic/shared/stat'
import type { Tone } from '@/components/classic/shared/status'

// Only numbers that are themselves a status get a tone; a count of active
// workspaces is just a count.
const tone: Record<string, Tone | undefined> = {
  'm-cert': 'warning',
  'm-violations': 'danger',
}

export function GovernanceOverview({
  onError,
}: {
  onError?: (message: string | null) => void
} = {}) {
  const { items, loading } = useSectionData(getMetrics, toMetric, onError)

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[7.5rem] w-full rounded-xl" />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {items.map((metric) => (
        <MetricCard key={metric.id} metric={metric} />
      ))}
    </div>
  )
}

function MetricCard({ metric }: { metric: GovernanceMetric }) {
  // Only non-zero counts are worth colouring; "0 open violations" is good news.
  const t = Number(metric.value) > 0 ? tone[metric.id] : undefined
  return <Stat label={metric.label} value={metric.value} hint={metric.hint} tone={t} />
}
