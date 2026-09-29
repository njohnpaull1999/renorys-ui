'use client'

import { useMemo, useState } from 'react'
import {
  ArrowRight,
  ExternalLink,
  ListFilter,
  MoreHorizontal,
  RefreshCcw,
  Search,
  Star,
  TriangleAlert,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { ConceptIcon as I } from '@/lib/icons'
import type { Sensitivity, Workspace, WorkspaceStatus } from '@/lib/view-models'
import { resolveControlGap, setFavourite } from '@/lib/api/client'
import { useCurrentUser } from '@/hooks/use-current-user'
import { Button } from '@/components/ui/button'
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
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { Panel } from '@/components/shared/panel'
import { SensitivityBadge, WorkspaceStatusIndicator } from '@/components/shared/status-badge'

type Tab = 'all' | 'owned' | 'attention'

const attentionStatuses: Workspace['status'][] = [
  'Certification Due',
  'Policy Violation',
  'Awaiting Approval',
]

const needsAttention = (w: Workspace) =>
  attentionStatuses.includes(w.status) || w.controlGaps.length > 0
const isOwner = (w: Workspace) => w.role === 'Owner' || w.role === 'Secondary Owner'

const sensitivityRank: Record<string, number> = {
  Internal: 0,
  Confidential: 1,
  'Strictly Confidential': 2,
}

const statusLabel: Record<WorkspaceStatus, string> = {
  Active: 'Active',
  'Awaiting Approval': 'Pending approval',
  'Certification Due': 'Certification due',
  'Policy Violation': 'Policy violation',
  'Migration In Progress': 'Migration in progress',
}

/**
 * My workspaces on Home: the user's own workspaces in the PolarisX table.
 * Same data and the same row actions as before (manage, review, migrate, and
 * owners confirming a control they applied by hand). Search, the filter and
 * row selection are client-side over that data.
 */
export function HomeWorkspacesTable({
  workspaces,
  loading,
  onStart,
  onViewAll,
  onRefresh,
  onError,
}: {
  workspaces: Workspace[]
  loading: boolean
  onStart: (intent: string) => void
  onViewAll: () => void
  onRefresh: () => void
  onError?: (message: string | null) => void
}) {
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [statuses, setStatuses] = useState<Set<WorkspaceStatus>>(new Set())
  const [sensitivities, setSensitivities] = useState<Set<Sensitivity>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const { user } = useCurrentUser()
  const [overrides, setOverrides] = useState<Record<string, Workspace>>({})
  const [resolving, setResolving] = useState<string | null>(null)

  const merged = useMemo(() => workspaces.map((w) => overrides[w.id] ?? w), [workspaces, overrides])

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

  const counts = {
    all: merged.length,
    owned: merged.filter(isOwner).length,
    attention: merged.filter(needsAttention).length,
  }

  // Filter choices are the values actually present, never a fixed list.
  const presentStatuses = [...new Set(merged.map((w) => w.status))]
  const presentSensitivities = [...new Set(merged.map((w) => w.sensitivity))].sort(
    (a, b) => (sensitivityRank[a] ?? 0) - (sensitivityRank[b] ?? 0),
  )
  const activeFilters = statuses.size + sensitivities.size

  const needle = query.trim().toLowerCase()
  const rows = merged.filter((w) => {
    if (tab === 'owned' && !isOwner(w)) return false
    if (tab === 'attention' && !needsAttention(w)) return false
    if (statuses.size > 0 && !statuses.has(w.status)) return false
    if (sensitivities.size > 0 && !sensitivities.has(w.sensitivity)) return false
    if (!needle) return true
    return [w.name, w.division, w.type, w.role, w.sensitivity, ...(w.owners ?? [])].some((v) =>
      v.toLowerCase().includes(needle),
    )
  })

  // Optimistic: the star changes at once, and goes back if the service
  // refuses. Favourites are saved per user by the service.
  async function toggleFavourite(workspace: Workspace) {
    const next = !workspace.isFavourite
    setOverrides((prev) => ({ ...prev, [workspace.id]: { ...workspace, isFavourite: next } }))
    try {
      await setFavourite(workspace.id, next)
    } catch {
      setOverrides((prev) => ({ ...prev, [workspace.id]: { ...workspace, isFavourite: !next } }))
      onError?.('Could not update your favourites. Try again.')
    }
  }

  function toggle<T>(set: Set<T>, value: T, apply: (next: Set<T>) => void) {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    apply(next)
  }

  const columns: DataTableColumn<Workspace>[] = [
    {
      id: 'favourite',
      header: <span className="sr-only">Favourite</span>,
      className: 'w-8 pr-0',
      sortValue: (w) => (w.isFavourite ? 0 : 1),
      cell: (w) => (
        <button
          type="button"
          onClick={() => toggleFavourite(w)}
          aria-pressed={Boolean(w.isFavourite)}
          aria-label={w.isFavourite ? `Remove ${w.name} from favourites` : `Add ${w.name} to favourites`}
          title={w.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
          className="flex size-6 items-center justify-center rounded-sm text-muted-foreground/60 transition-colors hover:text-warning focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Star
            className={cn('size-4', w.isFavourite && 'fill-warning text-warning')}
            aria-hidden
          />
        </button>
      ),
    },
    {
      id: 'name',
      header: 'Name',
      sortValue: (w) => w.name.toLowerCase(),
      cell: (w) => (
        <div className="flex min-w-0 flex-col">
          {w.siteUrl ? (
            <a
              href={w.siteUrl}
              target="_blank"
              rel="noreferrer"
              title={`Open ${w.name} in SharePoint`}
              className="inline-flex max-w-full items-center gap-1 truncate font-medium text-primary hover:underline"
            >
              <span className="truncate">{w.name}</span>
              <ExternalLink className="size-3.5 shrink-0 opacity-0 group-hover:opacity-70" aria-hidden />
            </a>
          ) : (
            <span className="truncate font-medium text-foreground">{w.name}</span>
          )}
          <span className="text-[11.5px] text-muted-foreground">{w.type}</span>
        </div>
      ),
    },
    {
      id: 'division',
      header: 'Division',
      className: 'hidden md:table-cell',
      sortValue: (w) => w.division.toLowerCase(),
      cell: (w) => <span className="text-foreground/85">{w.division}</span>,
    },
    {
      id: 'sensitivity',
      header: 'Sensitivity',
      className: 'hidden lg:table-cell',
      sortValue: (w) => sensitivityRank[w.sensitivity] ?? 0,
      cell: (w) => <SensitivityBadge sensitivity={w.sensitivity} compact />,
    },
    {
      id: 'role',
      header: 'Role',
      className: 'hidden xl:table-cell',
      sortValue: (w) => w.role,
      cell: (w) => <span className="text-foreground/85">{w.role}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      sortValue: (w) => w.status,
      cell: (w) => <WorkspaceStatusIndicator status={w.status} pill />,
    },
    {
      id: 'issues',
      header: 'Issues',
      className: 'hidden 2xl:table-cell',
      sortValue: (w) => w.controlGaps.length,
      cell: (w) =>
        w.controlGaps.length > 0 ? (
          <span
            className="font-medium tabular-nums text-destructive"
            title={w.controlGaps.map((g) => g.label).join('; ')}
          >
            {w.controlGaps.length}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'activity',
      header: 'Last activity',
      className: 'hidden lg:table-cell',
      sortValue: (w) => (w.lastActivityAt ? Date.parse(w.lastActivityAt) : null),
      cell: (w) =>
        w.lastActivityAt ? (
          <span
            className="tabular-nums text-foreground/85"
            title={new Date(w.lastActivityAt).toLocaleString('en-GB')}
          >
            {new Date(w.lastActivityAt).toLocaleDateString('en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })}
          </span>
        ) : (
          <span className="text-muted-foreground" title="Not read from SharePoint yet">
            —
          </span>
        ),
    },
    {
      id: 'certification',
      header: 'Certification due',
      className: 'hidden 2xl:table-cell',
      sortValue: (w) => w.certificationDue,
      cell: (w) => (
        <span className="tabular-nums text-foreground/85">{w.certificationDue ?? '—'}</span>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-10',
      align: 'end',
      cell: (w) => {
        const canResolve = Boolean(user) && isOwner(w)
        return (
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
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem onClick={() => onStart('manage')}>
                <I.manage />
                Manage
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onStart('review')}>
                <I.accessReview />
                Review access
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onStart('migrate')}>
                <I.migration />
                Migrate content
              </DropdownMenuItem>
              {w.controlGaps.length > 0 && <DropdownMenuSeparator />}
              {w.controlGaps.map((gap) => {
                const key = `${w.id}:${gap.stepKey}`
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
        )
      },
    },
  ]

  return (
    <Panel
      title="My workspaces"
      testId="home-workspaces"
      flush
      action={
        <>
          <InputGroup className="hidden h-8 w-64 rounded-md bg-card sm:flex">
            <InputGroupAddon>
              <Search className="text-muted-foreground" />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, owner, division..."
              aria-label="Search my workspaces"
              className="text-xs"
            />
          </InputGroup>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  className={cn(
                    'h-8 border-border/80 bg-card px-2.5 text-xs font-medium',
                    activeFilters > 0 && 'border-primary/45 text-primary',
                  )}
                />
              }
            >
              <ListFilter data-icon="inline-start" />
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
                    {statusLabel[s] ?? s}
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

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="More workspace actions"
                  className="border-border/80 bg-card text-muted-foreground"
                />
              }
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={onRefresh}>
                <RefreshCcw />
                Refresh
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onViewAll}>
                <ArrowRight />
                View all workspaces
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList className="h-auto gap-2 bg-transparent p-0">
            {(
              [
                ['all', 'All', counts.all],
                ['owned', 'Owned by me', counts.owned],
                ['attention', 'Needs attention', counts.attention],
              ] as const
            ).map(([value, label, count]) => (
              <TabsTrigger
                key={value}
                value={value}
                className="h-7 flex-none rounded-md border border-border/80 bg-card px-3 text-xs font-medium text-foreground/70 data-active:border-primary/50 data-active:bg-brand-muted data-active:text-primary data-active:shadow-none"
              >
                {label} ({count})
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {selected.size > 0 && (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {selected.size} selected
            <Button variant="link" size="sm" className="h-auto px-0 text-xs" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </span>
        )}
      </div>
      <div className="mx-4 mb-3 overflow-hidden rounded-md border border-border/70">
        <DataTable
          ariaLabel="My workspaces"
          columns={columns}
          rows={rows}
          rowKey={(w) => w.id}
          loading={loading}
          pageSize={10}
          selection={{ selected, onChange: setSelected }}
          empty={
            needle || tab !== 'all' || activeFilters > 0
              ? 'No workspaces match this view.'
              : 'No workspaces yet. Create one to get started.'
          }
        />
      </div>
    </Panel>
  )
}
