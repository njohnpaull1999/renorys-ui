'use client'

import type { LucideIcon } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'
import { getMetrics, listWorkspaces } from '@/lib/api/client'
import { toMetric, toWorkspace } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { MetricTile } from '@/components/shared/metric-tile'
import type { Tone } from '@/components/shared/status'

/**
 * The four Home KPIs, in this order, from `GET /dashboard/metrics`. Only the
 * presentation lives here; every number is the service's. A metric with a page
 * behind it opens that page.
 */
const tiles: { id: string; label: string; icon: LucideIcon; tone: Tone; page?: string }[] = [
  { id: 'm-active', label: 'Active workspaces', icon: I.workspaces, tone: 'info', page: 'my-workspaces' },
  { id: 'm-violations', label: 'Policy violations', icon: I.violation, tone: 'danger' },
  { id: 'm-approvals', label: 'Pending approvals', icon: I.approval, tone: 'warning' },
  { id: 'm-cert', label: 'Certifications due', icon: I.certification, tone: 'governance', page: 'certifications' },
]

export function HomeMetrics({ onError }: { onError?: (message: string | null) => void }) {
  const { items, loading } = useSectionData(getMetrics, toMetric, onError)
  // Every workspace in the tenant, not just the user's, so the trend counts
  // the same population as the "Active workspaces" metric: anything that is
  // not still awaiting approval. Derived from each workspace's creation date.
  const { items: all, loading: allLoading } = useSectionData(listWorkspaces, toWorkspace, undefined)
  const now = new Date()
  const createdThisMonth = all.filter((w) => {
    if (!w.createdAt || w.status === 'Awaiting Approval') return false
    const created = new Date(w.createdAt)
    return created.getFullYear() === now.getFullYear() && created.getMonth() === now.getMonth()
  }).length
  const navigate = useShellNavigation()

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="home-metrics">
      {tiles.map((tile) => {
        const metric = items.find((m) => m.id === tile.id)
        return (
          <MetricTile
            key={tile.id}
            testId={`metric-${tile.id}`}
            icon={tile.icon}
            tone={tile.tone}
            label={tile.label}
            value={metric ? metric.value : null}
            hint={
              tile.id === 'm-active' && !allLoading && createdThisMonth > 0
                ? `↑ ${createdThisMonth} this month`
                : metric
                  ? metric.hint
                  : loading
                    ? undefined
                    : 'Not reported by the service'
            }
            hintTone={tile.id === 'm-active' && !allLoading && createdThisMonth > 0 ? 'success' : undefined}
            loading={loading}
            onSelect={tile.page ? () => navigate(tile.page!) : undefined}
          />
        )
      })}
    </div>
  )
}
