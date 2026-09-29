'use client'

import { useState } from 'react'
import { ListFilter, MoreHorizontal, SlidersHorizontal, TriangleAlert } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { Sensitivity, Workspace, WorkspaceStatus } from '@/lib/view-models'
import { listMyWorkspaces, resolveControlGap } from '@/lib/api/client'
import { toWorkspace } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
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
import { Chip, CountTabs, ExportButton, ListSearch } from '@/components/shared/list-page'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import {
  FiveArrowsMark,
  GaddMark,
  TeamsLogo,
  WorkspaceTypeMark,
} from '@/components/shared/product-marks'

type Filter = 'all' | 'owned' | 'attention'

const attentionStatuses: Workspace['status'][] = [
  'Certification Due',
  'Policy Violation',
  'Awaiting Approval',
]

const isOwned = (w: Workspace) => w.role === 'Owner' || w.role === 'Secondary Owner'

const sensitivityRank: Record<Sensitivity, number> = {
  Internal: 0,
  Confidential: 1,
  'Strictly Confidential': 2,
}

/** Where the workspace lives, from its type: every type is a SharePoint site, Teams adds a Team. */
function platform(type: Workspace['type']) {
  switch (type) {
    case 'Microsoft Team':
      return { label: 'Teams', mark: TeamsLogo, tint: 'bg-governance-muted text-governance' }
    case 'GADD Deal Site':
      return { label: 'Deal site', mark: GaddMark, tint: 'bg-mark-rose-muted text-mark-rose' }
    case 'Five Arrows Deal Site':
      return { label: 'Deal site', mark: FiveArrowsMark, tint: 'bg-brand-muted text-primary' }
    default:
      return { label: 'SharePoint', mark: SharePointLogo, tint: 'bg-teal-muted text-teal' }
  }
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
  const { items, loading } = useSectionData(listMyWorkspaces, toWorkspace, onError)
  const { user } = useCurrentUser()
  const [overrides, setOverrides] = useState<Record<string, Workspace>>({})
  const [resolving, setResolving] = useState<string | null>(null)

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
        <div className="flex items-center gap-3 py-1">
          <WorkspaceTypeMark type={w.type} className="size-9 shrink-0" aria-hidden /> {/* design-ok: workspace type mark */}
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold text-foreground">{w.name}</span>
            <span className="truncate text-xs text-muted-foreground">{w.type}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'division',
      header: 'Division',
      sortValue: (w) => w.division,
      className: 'hidden md:table-cell',
      cell: (w) => <span className="text-foreground/80">{w.division}</span>,
    },
    {
      id: 'type',
      header: 'Type',
      sortValue: (w) => platform(w.type).label,
      // The type is already under each name; the platform chip is extra, for wide screens.
      className: 'hidden 2xl:table-cell',
      cell: (w) => {
        const p = platform(w.type)
        const Mark = p.mark
        return (
          <Chip className={cn('h-7 px-2.5 text-[13px] font-semibold', p.tint)} mark={<Mark className="size-4" aria-hidden />}>
            {p.label}
          </Chip>
        )
      },
    },
    {
      id: 'sensitivity',
      header: 'Sensitivity',
      sortValue: (w) => sensitivityRank[w.sensitivity],
      className: 'hidden lg:table-cell',
      cell: (w) => <SensitivityBadge sensitivity={w.sensitivity} />,
    },
    {
      id: 'role',
      header: 'Role',
      sortValue: (w) => w.role,
      className: 'hidden xl:table-cell',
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
      className: 'hidden xl:table-cell',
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
      className: 'w-12',
      cell: (w) => (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${w.name}`}
                className="text-muted-foreground"
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => onManage('manage')}>
              <SlidersHorizontal />
              Manage
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onManage('review')}>Review access</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onManage('migrate')}>Migrate content</DropdownMenuItem>
            {w.controlGaps.map((gap) => {
              const key = `${w.id}:${gap.stepKey}`
              const canResolve = Boolean(user && (w.role === 'Owner' || w.role === 'Secondary Owner'))
              return (
                <DropdownMenuItem
                  key={gap.stepKey}
                  disabled={!canResolve || resolving === key}
                  onClick={() => markApplied(w, gap.stepKey)}
                >
                  <TriangleAlert />
                  {resolving === key ? 'Confirming…' : `Mark "${gap.label}" applied`}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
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
