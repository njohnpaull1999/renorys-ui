'use client'
// Polaris Classic: the origin/master version of components/dashboard/my-workspaces-table.tsx, kept for the Classic theme.

import { useState } from 'react'

import { cn } from '@/lib/utils'

import type { Workspace } from '@/lib/view-models'
import { listMyWorkspaces, resolveControlGap } from '@/lib/api/client'
import { toWorkspace } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { useOnWorkspacesRefreshed } from '@/components/shared/my-workspaces/inventory'
import { useCurrentUser } from '@/hooks/use-current-user'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToneBadge } from '@/components/classic/shared/status'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { SensitivityBadge, StatusBadge } from '@/components/classic/shared/status-badge'
import { WorkspaceNameLink, WorkspaceRowActions, withArchive } from '@/components/shared/workspace-row-actions'
import { useArchiveConfigured } from '@/components/shared/workspace-archive'
import { PersonalDataBadge } from '@/components/shared/personal-data-field'

type Filter = 'all' | 'owned' | 'attention' | 'candidates'

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Managed by RENORYS' },
  { id: 'owned', label: 'Owned by me' },
  { id: 'attention', label: 'Needs attention' },
]

const attentionStatuses: Workspace['status'][] = [
  'Certification Due',
  'Policy Violation',
  'Awaiting Approval',
]

export function MyWorkspacesTable({
  onManage,
  onError,
  compact = false,
}: {
  onManage: (intent: string) => void
  onError?: (message: string | null) => void
  /** Home's narrower card: name, status and actions (sensitivity when wide). */
  compact?: boolean
}) {
  // Breakpoints are the viewport's, and Home's card is two-thirds of it, so
  // the card shows fewer columns rather than clipping them under the actions.
  const col = {
    division: compact ? 'hidden' : 'hidden md:table-cell',
    sensitivity: compact ? 'hidden 2xl:table-cell' : 'hidden lg:table-cell',
    role: compact ? 'hidden' : 'hidden 2xl:table-cell',
    certification: compact ? 'hidden' : 'hidden lg:table-cell',
  }
  const [filter, setFilter] = useState<Filter>('all')
  const { items, loading, refresh } = useSectionData(listMyWorkspaces, toWorkspace, onError)
  useOnWorkspacesRefreshed(refresh)
  const { user } = useCurrentUser()
  const [overrides, setOverrides] = useState<Record<string, Workspace>>({})
  const [resolving, setResolving] = useState<string | null>(null)
  const archiveConfigured = useArchiveConfigured()

  const merged = items.map((w) => overrides[w.id] ?? w)

  async function markApplied(workspace: Workspace, stepKey: string) {
    const key = `${workspace.id}:${stepKey}`
    setResolving(key)
    try {
      const updated = await resolveControlGap(workspace.id, stepKey)
      setOverrides((prev) => ({
        ...prev,
        [workspace.id]: {
          ...workspace,
          status: updated.status as Workspace['status'],
          controlGaps: updated.controlGaps,
        },
      }))
    } catch {
      onError?.('Could not confirm this control. Try again from the workspace detail page.')
    } finally {
      setResolving(null)
    }
  }

  const rows = merged.filter((w) => {
    if (filter === 'owned') return w.role === 'Owner' || w.role === 'Secondary Owner'
    if (filter === 'attention') return w.needsAttention ?? attentionStatuses.includes(w.status)
    if (filter === 'candidates') return Boolean(w.archiveCandidate)
    return true
  })

  return (
    <div className="flex flex-col gap-4">
      <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
        <TabsList>
          {[
            ...filters,
            // Only when archiving is on and there's something to suggest.
            ...(archiveConfigured && merged.some((w) => w.archiveCandidate)
              ? [{ id: 'candidates' as const, label: 'Archive candidates' }]
              : []),
          ].map((f) => (
            <TabsTrigger key={f.id} value={f.id} className="px-3">
              {f.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Workspace</TableHead>
              <TableHead className={col.division}>Division</TableHead>
              <TableHead className={col.sensitivity}>Sensitivity</TableHead>
              <TableHead className={col.sensitivity}>PII/GDPR</TableHead>
              <TableHead className={col.role}>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className={col.certification}>
                Certification
              </TableHead>
              <TableHead className="sticky right-0 z-[1] w-32 bg-card pr-4">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading &&
              [0, 1, 2, 3].map((i) => (
                <TableRow key={`skeleton-${i}`}>
                  <TableCell colSpan={8} className="px-4">
                    <Skeleton className="h-9 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="px-4 py-8 text-center text-sm text-muted-foreground"
                >
                  No workspaces to show.
                </TableCell>
              </TableRow>
            )}
            {rows.map((w) => (
              <TableRow key={w.id} className="group">
                <TableCell className="pl-4">
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col">
                      <WorkspaceNameLink workspace={w} className="text-sm font-medium" />
                      <span className="text-xs text-muted-foreground">
                        {w.type}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className={cn('text-sm text-muted-foreground', col.division)}>
                  {w.division}
                </TableCell>
                <TableCell className={col.sensitivity}>
                  <SensitivityBadge sensitivity={w.sensitivity} />
                </TableCell>
                <TableCell className={col.sensitivity}>
                  <PersonalDataBadge value={w.personalData} label={false} />
                </TableCell>
                <TableCell className={cn('text-sm text-muted-foreground', col.role)}>
                  {w.role}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={w.status} />
                    {w.controlGaps.length > 0 && (
                      <span title={w.controlGaps.map((g) => g.label).join('; ')}>
                        <ToneBadge tone="danger">
                          {w.controlGaps.length} {w.controlGaps.length === 1 ? 'gap' : 'gaps'}
                        </ToneBadge>
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className={cn('text-sm tabular-nums text-muted-foreground', col.certification)}>
                  {w.certificationDue ?? '—'}
                </TableCell>
                <TableCell className="sticky right-0 z-[1] bg-card pr-4 group-hover:shadow-[inset_0_0_0_999px_color-mix(in_oklab,var(--color-muted)_50%,transparent)]">
                  <WorkspaceRowActions
                    workspace={w}
                    onMigrate={() => onManage('migrate')}
                    canResolve={Boolean(user) && (w.role === 'Owner' || w.role === 'Secondary Owner')}
                    resolvingKey={resolving}
                    onMarkApplied={(stepKey) => markApplied(w, stepKey)}
                    archiveConfigured={archiveConfigured}
                    onArchiveChange={(e) => setOverrides((prev) => ({ ...prev, [w.id]: withArchive(w, e) }))}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
