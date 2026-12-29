'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, ListFilter, Loader2, Star } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { Sensitivity, WorkspaceStatus } from '@/lib/view-models'
import type { Division, PersonalData } from '@/lib/api/types'
import { getDivisions } from '@/lib/api/client'
import {
  GOVERNANCE_LABELS,
  INVENTORY_VIEWS,
  ROLE_LABELS,
  listMyInventory,
  resolveInventoryView,
  type GovernanceStatus,
  type InventoryFilters,
  type InventoryItem,
  type InventoryView,
  type RoleFilter,
} from '@/lib/api/my-workspaces'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { requestedMyWorkspacesView } from '@/lib/renspace'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ToneBadge } from '@/components/shared/status'
import { SensitivityBadge, WorkspaceStatusIndicator } from '@/components/shared/status-badge'
import { PersonalDataBadge } from '@/components/shared/personal-data-field'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { CountTabs, ListSearch, downloadCsv } from '@/components/shared/list-page'
import {
  GovernanceBadge,
  ProductChip,
  WorkspacesRefresh,
  governanceOf,
  useInventoryCounts,
  useInventoryList,
  useWorkspaceSort,
  WorkspaceSortMenu,
} from './inventory'

/**
 * My Workspaces (both themes): four tabs over the central inventory (All
 * Workspaces, Owned by Me, Shared with Me, Favourites) and filters for
 * everything else: type, governance, your role, division, sensitivity. Every
 * tab, its counter and the table come from the same `/me/workspaces` query, so
 * a counter is always the number of rows its tab holds. Only registered
 * workspaces are listed: RENORYS's own, and existing sites and Teams an
 * administrator registered (Workspace Registration). They are told apart by the
 * Governance column and filter; nothing is enrolled here.
 */

const SENSITIVITIES: Sensitivity[] = ['Internal', 'Confidential', 'Strictly Confidential', 'External Limited']

type Filters = Omit<InventoryFilters, 'q'>

function formatDate(iso: string | null | undefined) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

/**
 * What a row's button says, by who the person is on it: an owner manages a managed workspace
 * and reviews a registered-only one (where they can request enrolment); a pending enrolment
 * shows its request; anyone else views. Nobody is offered an action they can't take.
 */
function rowAction(i: InventoryItem): string {
  const g = governanceOf(i)
  if (g === 'pending') return 'View request'
  if (!i.canManage) return 'View'
  return g === 'managed' ? 'Manage' : 'Review'
}

export function MyWorkspacesPanel() {
  // All Workspaces, unless a page asked for a tab (RenSpace's "Sites I own" card): one of the
  // four, or an earlier tab's address, which opens the tab it became with its filter.
  const [asked] = useState(() => resolveInventoryView(requestedMyWorkspacesView()))
  const [view, setView] = useState<InventoryView>(asked?.view ?? 'all')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<Filters>(asked?.filters ?? {})
  const [exporting, setExporting] = useState(false)
  const [divisions, setDivisions] = useState<Division[]>([])
  const { counts, discoveredAt, times } = useInventoryCounts()
  const [sort, setSort] = useWorkspaceSort()
  const list = useInventoryList(view, { ...filters, q: query, sort })
  const openWorkspace = useOpenWorkspace()

  useEffect(() => {
    const controller = new AbortController()
    // Filters cover existing workspaces, deprecated divisions included.
    getDivisions(controller.signal, 'all')
      .then(setDivisions)
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  const active = [filters.governance, filters.attention, filters.product, filters.sensitivity, filters.role, filters.division]
    .filter(Boolean).length
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))

  function open(i: InventoryItem) {
    // A RENORYS workspace opens in its workspace detail; any other site in its site detail.
    if (i.workspaceId) openWorkspace(i.workspaceId)
    else openWorkspace(i.siteId, 'all')
  }

  async function exportAll() {
    setExporting(true)
    try {
      const rows: InventoryItem[] = []
      let cursor: string | null = null
      // Every row of the tab with its filters, not just the pages on screen.
      for (let n = 0; n < 100; n++) {
        const page = await listMyInventory(view, { ...filters, q: query, sort }, cursor, undefined, 100)
        rows.push(...page.items)
        cursor = page.nextCursor
        if (!cursor) break
      }
      downloadCsv(
        'my-workspaces.csv',
        ['Workspace', 'URL', 'Type', 'Division', 'Sensitivity', 'PII/GDPR', 'Business Ownership', 'Your role', 'Access via', 'Governance',
          'Status', 'Certification due', 'Last activity'],
        rows.map((i) => [
          i.name,
          i.url,
          i.product === 'teams' ? 'Microsoft Team' : 'SharePoint Site',
          i.division,
          i.sensitivity,
          i.workspace?.personalData,
          i.businessOwner ?? '',
          i.role,
          i.accessVia,
          GOVERNANCE_LABELS[governanceOf(i)],
          i.workspace?.status,
          i.workspace?.certificationDue,
          i.workspace?.lastActivityAt,
        ]),
      )
    } finally {
      setExporting(false)
    }
  }

  const columns: DataTableColumn<InventoryItem>[] = [
    {
      id: 'workspace',
      header: 'Workspace',
      sortValue: (i) => i.name.toLowerCase(),
      className: 'min-w-[14rem] max-w-[20rem]',
      cell: (i) => (
        <div className="flex min-w-0 max-w-[20rem] flex-col py-1">
          <button
            type="button"
            onClick={() => open(i)}
            className="truncate text-left text-sm font-semibold text-primary hover:underline"
          >
            {i.isFavourite && <Star className="mr-1 inline size-3.5 fill-current text-warning" aria-label="Favourite" />}
            {i.name}
          </button>
          <span className="truncate text-xs text-muted-foreground">
            {i.url.replace(/^https?:\/\//, '').replace(/\/+$/, '')}
          </span>
        </div>
      ),
    },
    {
      id: 'type',
      header: 'Type',
      sortValue: (i) => i.product,
      className: 'hidden xl:table-cell',
      cell: (i) => <ProductChip item={i} />,
    },
    {
      id: 'division',
      header: 'Division',
      sortValue: (i) => i.division ?? '',
      className: 'hidden 2xl:table-cell',
      cell: (i) => <span className="text-foreground/80">{i.division ?? '—'}</span>,
    },
    {
      id: 'sensitivity',
      header: 'Sensitivity',
      sortValue: (i) => i.sensitivity ?? '',
      className: 'hidden lg:table-cell',
      cell: (i) =>
        i.sensitivity && SENSITIVITIES.includes(i.sensitivity as Sensitivity) ? (
          <SensitivityBadge sensitivity={i.sensitivity as Sensitivity} />
        ) : (
          <span className="text-muted-foreground">{i.sensitivity ?? '—'}</span>
        ),
    },
    {
      id: 'personalData',
      header: 'PII/GDPR',
      sortValue: (i) => i.workspace?.personalData ?? '',
      className: 'hidden 2xl:table-cell',
      cell: (i) =>
        i.workspace ? (
          <PersonalDataBadge value={i.workspace.personalData as PersonalData | null} label={false} />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'access',
      header: 'Access via',
      sortValue: (i) => i.accessVia ?? i.role ?? '',
      className: 'hidden md:table-cell max-w-[16rem]',
      // Business Ownership (RENORYS's record) apart from effective Microsoft 365 access: under Controlled
      // Ownership a Business Owner is only a Microsoft 365 member (28 Dec).
      cell: (i) => (
        <span className="flex max-w-[16rem] flex-col">
          {i.businessOwner && (
            <span className="truncate text-xs font-medium text-foreground" data-testid="business-owner">
              {i.businessOwner}
            </span>
          )}
          <span
            className="block truncate text-foreground/80"
            title={i.accessVia ? `Microsoft 365: ${i.accessVia}` : undefined}
            data-testid="access-via"
          >
            {i.businessOwner && (i.accessVia ?? i.role) ? `Microsoft 365: ${i.accessVia ?? i.role}` : (i.accessVia ?? i.role ?? '—')}
          </span>
        </span>
      ),
    },
    {
      id: 'governance',
      header: 'Governance',
      sortValue: (i) => governanceOf(i),
      cell: (i) => <GovernanceBadge item={i} />,
    },
    {
      id: 'status',
      header: 'Status',
      sortValue: (i) => i.workspace?.status ?? null,
      className: 'hidden lg:table-cell',
      cell: (i) =>
        i.workspace ? (
          <div className="flex items-center gap-1.5">
            <WorkspaceStatusIndicator status={i.workspace.status as WorkspaceStatus} pill />
            {i.workspace.controlGaps > 0 && (
              <ToneBadge tone="danger">
                {i.workspace.controlGaps} {i.workspace.controlGaps === 1 ? 'gap' : 'gaps'}
              </ToneBadge>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'certification',
      header: 'Certification',
      sortValue: (i) => i.workspace?.certificationDue ?? null,
      className: 'hidden xl:table-cell',
      cell: (i) => <span className="tabular-nums text-foreground/80">{i.workspace?.certificationDue ?? '—'}</span>,
    },
    {
      id: 'activity',
      header: 'Last activity',
      sortValue: (i) => i.workspace?.lastActivityAt ?? null,
      className: 'hidden 2xl:table-cell',
      cell: (i) => <span className="tabular-nums text-foreground/80">{formatDate(i.workspace?.lastActivityAt) ?? '—'}</span>,
    },
    {
      id: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'end',
      className: 'w-36',
      pinned: 'end',
      cell: (i) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-primary"
            onClick={() => open(i)}
            data-testid="workspace-action"
          >
            {rowAction(i)}
          </Button>
          <a
            href={i.url}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${i.name} in SharePoint`}
            title="Open SharePoint"
            className="inline-flex items-center px-1 text-muted-foreground hover:text-primary"
          >
            <ExternalLink className="size-4" aria-hidden />
          </a>
        </div>
      ),
    },
  ]

  const total = list.total ?? list.items.length
  const filtered = Boolean(query.trim()) || active > 0

  return (
    <div className="flex flex-col gap-3" data-testid="my-workspaces-panel">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <CountTabs
          label="My workspaces"
          value={view}
          onChange={setView}
          tabs={INVENTORY_VIEWS.map((v) => ({ id: v.id, label: v.label, count: counts[v.id] ?? 0 }))}
        />
        <WorkspacesRefresh discoveredAt={discoveredAt} times={times} />
      </div>

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
          <p className="text-xs text-muted-foreground" data-testid="my-workspaces-total" aria-live="polite">
            {list.loading && list.items.length === 0
              ? 'Loading…'
              : `${total} ${total === 1 ? 'workspace' : 'workspaces'}${filtered ? ' match' : ''}`}
            {!list.membershipResolved && ' · group memberships couldn’t be read, so only direct access is shown'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <ListSearch value={query} onChange={setQuery} label="Search my workspaces" placeholder="Search workspaces…" />
            <WorkspaceSortMenu value={sort} onChange={setSort} className="h-9 text-sm" />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    className={cn('h-9 bg-card shadow-xs', active > 0 && 'border-primary/45 text-primary')}
                    data-testid="my-workspaces-filter"
                  />
                }
              >
                <ListFilter data-icon="inline-start" className="text-primary" />
                Filter{active > 0 ? ` (${active})` : ''}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-[70vh] w-60 overflow-y-auto">
                <DropdownMenuGroup>
                  <DropdownMenuCheckboxItem
                    checked={Boolean(filters.attention)}
                    onCheckedChange={(on) => set({ attention: Boolean(on) || undefined })}
                    data-testid="filter-needs-attention"
                  >
                    Needs attention
                  </DropdownMenuCheckboxItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Governance</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={filters.governance ?? 'any'}
                    onValueChange={(v) => set({ governance: v === 'any' ? undefined : (v as GovernanceStatus) })}
                  >
                    <DropdownMenuRadioItem value="any">All</DropdownMenuRadioItem>
                    {(Object.keys(GOVERNANCE_LABELS) as GovernanceStatus[]).map((g) => (
                      <DropdownMenuRadioItem key={g} value={g} data-testid={`filter-governance-${g}`}>
                        {GOVERNANCE_LABELS[g]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Workspace type</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={filters.product ?? 'any'}
                    onValueChange={(v) => set({ product: v === 'any' ? undefined : (v as 'sharepoint' | 'teams') })}
                  >
                    <DropdownMenuRadioItem value="any">All</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="sharepoint" data-testid="filter-type-sharepoint">
                      SharePoint
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="teams" data-testid="filter-type-teams">
                      Teams
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Your role</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={filters.role ?? 'any'}
                    onValueChange={(v) => set({ role: v === 'any' ? undefined : (v as RoleFilter) })}
                  >
                    <DropdownMenuRadioItem value="any">Any</DropdownMenuRadioItem>
                    {(Object.keys(ROLE_LABELS) as RoleFilter[]).map((r) => (
                      <DropdownMenuRadioItem key={r} value={r} data-testid={`filter-role-${r}`}>
                        {ROLE_LABELS[r]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                {divisions.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Division</DropdownMenuLabel>
                      <DropdownMenuRadioGroup
                        value={filters.division ?? 'any'}
                        onValueChange={(v) => set({ division: v === 'any' ? undefined : v })}
                      >
                        <DropdownMenuRadioItem value="any">Any</DropdownMenuRadioItem>
                        {divisions.map((d) => (
                          <DropdownMenuRadioItem key={d.code} value={d.name}>
                            {d.label || d.name}{d.active === false ? ' · deprecated' : ''}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuGroup>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Sensitivity</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={filters.sensitivity ?? 'any'}
                    onValueChange={(v) => set({ sensitivity: v === 'any' ? undefined : v })}
                  >
                    <DropdownMenuRadioItem value="any">Any</DropdownMenuRadioItem>
                    {SENSITIVITIES.map((s) => (
                      <DropdownMenuRadioItem key={s} value={s}>
                        {s}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
                {active > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => setFilters({})}>Clear filters</DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="outline"
              className="h-9 bg-card shadow-xs"
              onClick={exportAll}
              disabled={exporting || total === 0}
            >
              {exporting && <Loader2 className="animate-spin" aria-hidden />}
              Export
            </Button>
          </div>
        </div>
        {list.error && <p className="px-4 py-2 text-sm text-destructive">{list.error}</p>}
        <DataTable
          // A new order from the Sort menu clears any column-header sort, so the menu is what shows.
          key={sort}
          ariaLabel="My workspaces"
          columns={columns}
          rows={list.items}
          rowKey={(i) => i.siteId}
          loading={list.loading && list.items.length === 0}
          // Pages come from the service (Load more); the total above is the whole tab.
          pageSize={100_000}
          rowTestId="my-workspace-row"
          empty={
            filtered
              ? 'No workspaces match.'
              : view === 'owned'
                ? 'You don’t own any registered workspace. An administrator adds existing sites and Teams in Workspace Registration.'
                : 'No workspaces to show.'
          }
        />
        {list.hasMore && (
          <div className="flex items-center justify-between gap-2 border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
            <span>
              Showing {list.items.length} of {total}
            </span>
            <Button variant="ghost" size="sm" className="text-primary" onClick={list.more} disabled={list.loading}>
              {list.loading && <Loader2 className="animate-spin" aria-hidden />}
              Load more
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
