'use client'

import { useState } from 'react'
import { ListFilter } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { Sensitivity, Workspace, WorkspaceStatus } from '@/lib/view-models'
import { listMyWorkspaces, resolveControlGap } from '@/lib/api/client'
import { toWorkspace } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { useOnWorkspacesRefreshed } from '@/components/shared/my-workspaces/inventory'
import { useCurrentUser } from '@/hooks/use-current-user'
import { Button } from '@/components/ui/button'
import { ToneBadge } from '@/components/shared/status'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SensitivityBadge, WorkspaceStatusIndicator } from '@/components/shared/status-badge'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { CountTabs, ExportButton, ListSearch } from '@/components/shared/list-page'
import { WorkspaceTypeChip, workspaceTypeLabel } from '@/components/shared/product-marks'
import { WorkspaceNameLink, WorkspaceRowActions, withArchive } from '@/components/shared/workspace-row-actions'
import { useArchiveConfigured } from '@/components/shared/workspace-archive'
import { PersonalDataBadge } from '@/components/shared/personal-data-field'

type Filter = 'all' | 'owned' | 'attention' | 'candidates'

const attentionStatuses: Workspace['status'][] = [
  'Certification Due',
  'Policy Violation',
  'Awaiting Approval',
]

const isOwned = (w: Workspace) => w.role === 'Owner' || w.role === 'Secondary Owner'

const sensitivityRank: Record<Sensitivity, number> = {
  Internal: 0,
  Confidential: 1,
  'External Limited': 1,
  'Strictly Confidential': 2,
}

/** The governed site name, from its URL (…/sites/<name>), when it has one. */
function siteName(w: Workspace) {
  return w.siteUrl?.replace(/\/+$/, '').split('/').pop() || null
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function MyWorkspacesTable({
  onManage,
  onError,
}: {
  onManage: (intent: string) => void
  onError?: (message: string | null) => void
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [statuses, setStatuses] = useState<Set<WorkspaceStatus>>(new Set())
  const [sensitivities, setSensitivities] = useState<Set<Sensitivity>>(new Set())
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

  const counts: Record<Filter, number> = {
    all: merged.length,
    owned: merged.filter(isOwned).length,
    attention: merged.filter((w) => attentionStatuses.includes(w.status)).length,
    candidates: merged.filter((w) => w.archiveCandidate).length,
  }

  // Filter choices are the values actually present, never a fixed list.
  const presentStatuses = [...new Set(merged.map((w) => w.status))]
  const presentSensitivities = [...new Set(merged.map((w) => w.sensitivity))].sort(
    (a, b) => sensitivityRank[a] - sensitivityRank[b],
  )
  const activeFilters = statuses.size + sensitivities.size

  const needle = query.trim().toLowerCase()
  const rows = merged.filter((w) => {
    if (filter === 'owned' && !isOwned(w)) return false
    if (filter === 'attention' && !attentionStatuses.includes(w.status)) return false
    if (filter === 'candidates' && !w.archiveCandidate) return false
    if (statuses.size > 0 && !statuses.has(w.status)) return false
    if (sensitivities.size > 0 && !sensitivities.has(w.sensitivity)) return false
    if (!needle) return true
    return [w.name, w.code, w.division, w.type, w.role, w.status, w.sensitivity, ...(w.owners ?? [])].some((v) =>
      v.toLowerCase().includes(needle),
    )
  })

  function toggle<T>(set: Set<T>, value: T, update: (next: Set<T>) => void) {
    const next = new Set(set)
    if (!next.delete(value)) next.add(value)
    update(next)
  }

  const columns: DataTableColumn<Workspace>[] = [
    {
      id: 'workspace',
      header: 'Workspace',
      sortValue: (w) => w.name.toLowerCase(),
      className: 'min-w-[15rem]',
      cell: (w) => (
        <div className="flex min-w-0 flex-col py-1">
          <WorkspaceNameLink workspace={w} className="text-sm" />
          <span className="truncate text-xs text-muted-foreground">{siteName(w) ?? w.division}</span>
        </div>
      ),
    },
    {
      id: 'division',
      header: 'Division',
      sortValue: (w) => w.division,
      className: 'hidden 2xl:table-cell',
      cell: (w) => <span className="text-foreground/80">{w.division}</span>,
    },
    {
      id: 'type',
      header: 'Type',
      sortValue: (w) => workspaceTypeLabel(w.type),
      // The only place a row shows its type (and its mark).
      className: 'hidden xl:table-cell',
      cell: (w) => <WorkspaceTypeChip type={w.type} />,
    },
    {
      id: 'sensitivity',
      header: 'Sensitivity',
      sortValue: (w) => sensitivityRank[w.sensitivity],
      className: 'hidden lg:table-cell',
      cell: (w) => <SensitivityBadge sensitivity={w.sensitivity} />,
    },
    {
      id: 'personalData',
      header: 'PII/GDPR',
      sortValue: (w) => w.personalData ?? '',
      className: 'hidden xl:table-cell',
      cell: (w) => <PersonalDataBadge value={w.personalData} label={false} />,
    },
    {
      id: 'role',
      header: 'Role',
      sortValue: (w) => w.role,
      className: 'hidden 2xl:table-cell',
      cell: (w) => <span className="text-foreground/80">{w.role}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      sortValue: (w) => w.status,
      cell: (w) => (
        <div className="flex items-center gap-1.5">
          <WorkspaceStatusIndicator status={w.status} pill />
          {w.controlGaps.length > 0 && (
            <span title={w.controlGaps.map((g) => g.label).join('; ')}>
              <ToneBadge tone="danger">
                {w.controlGaps.length} {w.controlGaps.length === 1 ? 'gap' : 'gaps'}
              </ToneBadge>
            </span>
          )}
        </div>
      ),
    },
    {
      id: 'certification',
      header: 'Certification',
      sortValue: (w) => (w.certificationDue ? new Date(w.certificationDue).getTime() || w.certificationDue : null),
      className: 'hidden lg:table-cell',
      cell: (w) => <span className="tabular-nums text-foreground/80">{w.certificationDue ?? '—'}</span>,
    },
    {
      id: 'activity',
      header: 'Last activity',
      sortValue: (w) => (w.lastActivityAt ? new Date(w.lastActivityAt).getTime() : null),
      className: 'hidden 2xl:table-cell',
      cell: (w) => (
        <span className="tabular-nums text-foreground/80" title={w.lastActivityAt ? undefined : 'Not read from SharePoint yet'}>
          {formatDate(w.lastActivityAt) ?? '—'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'end',
      className: 'w-32',
      pinned: 'end',
      cell: (w) => (
        <WorkspaceRowActions
          workspace={w}
          onMigrate={() => onManage('migrate')}
          canResolve={Boolean(user) && isOwned(w)}
          resolvingKey={resolving}
          onMarkApplied={(stepKey) => markApplied(w, stepKey)}
          archiveConfigured={archiveConfigured}
          onArchiveChange={(e) => setOverrides((prev) => ({ ...prev, [w.id]: withArchive(w, e) }))}
        />
      ),
    },
  ]

  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border/70 px-3 pt-1">
        <CountTabs
          label="Filter workspaces"
          value={filter}
          onChange={setFilter}
          tabs={[
            { id: 'all', label: 'All', count: counts.all },
            { id: 'owned', label: 'Owned by me', count: counts.owned },
            { id: 'attention', label: 'Needs attention', count: counts.attention, tone: 'danger' },
            // Only when archiving is on and there's something to suggest.
            ...(archiveConfigured && counts.candidates > 0
              ? [{ id: 'candidates' as const, label: 'Archive candidates', count: counts.candidates }]
              : []),
          ]}
        />
        <div className="flex flex-wrap items-center gap-2 pb-2 sm:pb-0">
          <ListSearch value={query} onChange={setQuery} label="Search my workspaces" />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  className={cn('h-9 bg-card shadow-xs', activeFilters > 0 && 'border-primary/45 text-primary')}
                />
              }
            >
              <ListFilter data-icon="inline-start" className="text-primary" />
              Filter{activeFilters > 0 ? ` (${activeFilters})` : ''}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Status</DropdownMenuLabel>
                {presentStatuses.map((s) => (
                  <DropdownMenuCheckboxItem
                    key={s}
                    checked={statuses.has(s)}
                    onCheckedChange={() => toggle(statuses, s, setStatuses)}
                  >
                    {s}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Sensitivity</DropdownMenuLabel>
                {presentSensitivities.map((s) => (
                  <DropdownMenuCheckboxItem
                    key={s}
                    checked={sensitivities.has(s)}
                    onCheckedChange={() => toggle(sensitivities, s, setSensitivities)}
                  >
                    {s}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
              {activeFilters > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      setStatuses(new Set())
                      setSensitivities(new Set())
                    }}
                  >
                    Clear filters
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <ExportButton
            filename="my-workspaces.csv"
            header={['Workspace', 'Governed name', 'Type', 'Division', 'Sensitivity', 'Role', 'Status', 'Certification due', 'Last activity']}
            rows={rows.map((w) => [
              w.name,
              w.code,
              w.type,
              w.division,
              w.sensitivity,
              w.role,
              w.status,
              w.certificationDue,
              w.lastActivityAt,
            ])}
          />
        </div>
      </div>
      <DataTable
        ariaLabel="My workspaces"
        columns={columns}
        rows={rows}
        rowKey={(w) => w.id}
        loading={loading}
        rowTestId="my-workspace-row"
        alwaysShowCount
        countNoun="workspaces"
        empty={needle || filter !== 'all' || activeFilters > 0 ? 'No workspaces match.' : 'No workspaces to show.'}
      />
    </div>
  )
}
