'use client'

import { isValidElement, useCallback, useEffect, useMemo, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Archive,
  Bot,
  BadgeCheck,
  CalendarClock,
  CalendarPlus,
  ChevronRight,
  Copy,
  ExternalLink,
  Globe,
  FileText,
  LayoutGrid,
  Link2,
  Loader2,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  Recycle,
  Share2,
  ShieldAlert,
  Tag,
  RotateCw,
  TriangleAlert,
  UserRound,
  Wrench,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { useSectionData } from '@/hooks/use-section-data'
import { useCurrentUser } from '@/hooks/use-current-user'
import {
  ApiError,
  getWorkspace,
  isApiConfigured,
  listPermissionScans,
  listWorkspaces,
  resolveControlGap,
  retryControlGap,
  scanAllPermissions,
} from '@/lib/api/client'
import type { ApiWorkspace, PermissionScanSummary } from '@/lib/api/types'
import { ConceptIcon } from '@/lib/icons'
import type { WorkspaceStatus } from '@/lib/view-models'
import { DataSourceBanner } from '@/components/shared/data-source'
import { WorkspaceViolationsBanner, useWorkspaceViolations } from '@/components/shared/governance/workspace-violations'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { SensitivityBadge, WorkspaceStatusIndicator } from '@/components/shared/status-badge'
import { WorkspaceTypeChip } from '@/components/shared/product-marks'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { UniquePermissions, formatScanTime } from '@/components/workspace/unique-permissions'
import { WorkspaceAccessPanel } from '@/components/workspace/workspace-access-panel'
import { PersonalDataBadge, PersonalDataField } from '@/components/shared/personal-data-field'
import { FileArchivingField } from '@/components/shared/file-archiving-field'
import { displayText } from '@/lib/branding'
import { useScrollIntoViewOnce } from '@/components/shared/workspace-navigation'
import {
  ArchiveBanner,
  ArchiveSuggestion,
  WorkspaceArchiveDialog,
  isArchived,
  useArchiveConfigured,
} from '@/components/shared/workspace-archive'
import { DocumentsPanel } from '@/components/workspace/dms/documents-panel'
import {
  InventoryRows,
  InventorySiteDetail,
  ManageSourcePicker,
  isInventoryView,
  WorkspacesRefresh,
  useInventoryCounts,
  useInventoryList,
  useRequestedSite,
  useOnWorkspacesRefreshed,
  type ManageSource,
} from '@/components/shared/my-workspaces/inventory'

/**
 * Per-workspace management: a catalog to pick from, a detail pane for the
 * selection — the same shape as AvePoint Cloud Governance's workspace
 * detail screen (an Overview of who owns it, what it's classified as, and
 * where it lives), built against exactly the fields the service actually
 * returns.
 *
 * The list filters on unique-permission scans (`/permission-scans`): which
 * workspaces have libraries, folders or files that break inheritance, and
 * which haven't been scanned. The detail pane shows where and how
 * (`UniquePermissions`).
 *
 * Access is live: owners add people (Microsoft 365 group owners or members)
 * and groups (Edit or Read on the document library) and revoke them, through
 * `WorkspaceAccessPanel`. Reclassification and lifecycle actions still have
 * no service endpoint, so the Actions menu shows them disabled instead of
 * offering a form with nothing underneath it.
 */

const identity = <T,>(x: T) => x

export function ManageWorkspacePage({
  initialWorkspaceId = null,
  initialView = null,
}: {
  /** Open on this workspace (from a My Workspaces row); otherwise the first. */
  initialWorkspaceId?: string | null
  /** Open on one of the person's site and Team views (`/me/workspaces`) instead of the RENORYS list. */
  initialView?: string | null
} = {}) {
  const navigate = useShellNavigation()
  const [query, setQuery] = useState('')
  // With a site view, the id is the site to open on (a row from My Workspaces), not a workspace.
  const opensOnSite = isInventoryView(initialView)
  const [selectedId, setSelectedId] = useState<string | null>(opensOnSite ? null : initialWorkspaceId)
  const scrollToInitial = useScrollIntoViewOnce()
  const [error, setError] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<Record<string, ApiWorkspace>>({})
  const [filter, setFilter] = useState<Filter>('all')
  // Picking a workspace folds the list into a rail, so its tabs get the full width.
  const [listCollapsed, setListCollapsed] = useState(false)
  const { scans, setScan, scanAll, scanningAll, scanError } = usePermissionScans()
  // Which list the left pane shows: RENORYS's workspaces, or one of the person's site and Team views.
  const [source, setSource] = useState<ManageSource>(isInventoryView(initialView) ? initialView : 'renorys')
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(opensOnSite ? initialWorkspaceId : null)
  const { counts: inventoryCounts, discoveredAt } = useInventoryCounts()
  const inventory = useInventoryList(source === 'renorys' ? null : source, {
    q: query,
    unique: filter === 'unique',
    notScanned: filter === 'unscanned',
  })

  const { items: workspaces, loading, refresh: refreshWorkspaces } = useSectionData<ApiWorkspace, ApiWorkspace>(
    listWorkspaces,
    identity,
    setError,
  )
  useOnWorkspacesRefreshed(refreshWorkspaces)

  const merged = useMemo(
    () => workspaces.map((w) => overrides[w.id] ?? w),
    [workspaces, overrides],
  )

  const isUnscanned = useCallback(
    (w: ApiWorkspace) => !scans[w.id] || scans[w.id].status === 'failed',
    [scans],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return merged.filter((w) => {
      const scan = scans[w.id]
      if (filter === 'unique' && !(scan && scan.uniqueCount > 0)) return false
      if (filter === 'unscanned' && !isUnscanned(w)) return false
      return (
        !q ||
        w.displayName.toLowerCase().includes(q) ||
        w.name.toLowerCase().includes(q) ||
        w.divisionCode.toLowerCase().includes(q) ||
        w.division.toLowerCase().includes(q) ||
        w.owners.some((o) => o.toLowerCase().includes(q))
      )
    })
  }, [merged, query, filter, scans, isUnscanned])

  const counts: Record<Filter, number> = {
    all: merged.length,
    unique: merged.filter((w) => (scans[w.id]?.uniqueCount ?? 0) > 0).length,
    unscanned: merged.filter(isUnscanned).length,
  }
  const running = Object.values(scans).filter((s) => s.status === 'running').length
  const lastScanned = Object.values(scans)
    .map((s) => s.finishedAt)
    .filter(Boolean)
    .sort()
    .pop()

  const inInventory = source !== 'renorys'
  const requestedSite = useRequestedSite(inInventory ? selectedSiteId : null, inventory.items)
  const selectedSite = inInventory
    ? (inventory.items.find((i) => i.siteId === selectedSiteId) ?? requestedSite ?? inventory.items[0] ?? null)
    : null
  // A RENORYS workspace from a site view opens in the workspace detail, the one place it's managed.
  const siteWorkspace = selectedSite?.workspaceId ? merged.find((w) => w.id === selectedSite.workspaceId) : undefined
  const selected = inInventory
    ? (siteWorkspace ?? null)
    : (filtered.find((w) => w.id === selectedId) ?? filtered[0] ?? null)
  const listCount = inInventory ? inventory.items.length : filtered.length

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">Manage workspaces</h1>
          <p className="text-sm text-muted-foreground">View, search and review workspace governance records.</p>
        </div>
        <Button size="lg" className="px-4" onClick={() => navigate('create-workspace')}>
          <Plus aria-hidden />
          Create workspace
        </Button>
      </div>
      <DataSourceBanner error={error} />

      <div
        className={cn(
          'grid flex-1 grid-cols-1 items-start gap-4',
          listCollapsed ? 'lg:grid-cols-[3rem_minmax(0,1fr)]' : 'lg:grid-cols-[24rem_minmax(0,1fr)]',
        )}
      >
        {listCollapsed ? (
          <button
            type="button"
            onClick={() => setListCollapsed(false)}
            aria-label="Show workspace list"
            title="Show workspace list"
            data-testid="workspace-list-expand"
            className="flex items-center gap-2 rounded-xl border border-border/70 bg-card px-3 py-2.5 text-sm font-medium text-foreground shadow-xs transition-colors hover:bg-muted/50 lg:sticky lg:top-4 lg:flex-col lg:px-0 lg:py-3"
          >
            <PanelLeftOpen className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="lg:[writing-mode:vertical-rl]">Workspaces ({listCount})</span>
          </button>
        ) : (
        <aside
          aria-label="Workspaces"
          className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs lg:sticky lg:top-4"
        >
          <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search workspaces by name, owner, division…"
              aria-label="Search workspaces"
              className="h-10 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
            />
          </div>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setListCollapsed(true)}
              aria-label="Hide workspace list"
              title="Hide workspace list"
              data-testid="workspace-list-collapse"
            >
              <PanelLeftClose aria-hidden />
            </Button>
          </div>

          <ManageSourcePicker
            value={source}
            onChange={(next) => {
              setSource(next)
              setSelectedSiteId(null)
            }}
            counts={inventoryCounts}
            workspaceCount={merged.length}
          />

          <div className="flex flex-wrap gap-1.5" aria-label="Filter workspaces">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                title={f.title}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'h-8 rounded-lg border px-2.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150',
                  filter === f.id
                    ? 'border-primary/40 bg-brand-muted text-primary'
                    : 'border-border/80 bg-card text-foreground/80 hover:bg-muted/50',
                )}
              >
                {inInventory ? f.label : `${f.label} (${counts[f.id]})`}
              </button>
            ))}
          </div>

          {inInventory ? (
            <div className="flex flex-col gap-1">
              <p className="text-xs text-muted-foreground">
                {discoveredAt
                  ? `Sites discovered ${formatScanTime(discoveredAt)}`
                  : 'Your sites and Teams from the tenant inventory'}
                {!inventory.membershipResolved && ' · group memberships couldn’t be read, so only direct access is shown'}
              </p>
              <WorkspacesRefresh discoveredAt={null} className="-ml-2" />
            </div>
          ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {running > 0
                ? `Scanning ${running}…`
                : lastScanned
                  ? `Last scan ${formatScanTime(lastScanned)}`
                  : 'Permissions not scanned yet'}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="text-primary"
              onClick={scanAll}
              disabled={scanningAll || running > 0 || !isApiConfigured}
            >
              {scanningAll || running > 0 ? <Loader2 className="animate-spin" aria-hidden /> : <ConceptIcon.scan aria-hidden />}
              Scan all
            </Button>
          </div>
          )}
          {scanError && !inInventory && <p className="text-xs text-destructive">{scanError}</p>}
          {inInventory && inventory.error && <p className="text-xs text-destructive">{inventory.error}</p>}

          {inInventory ? (
            <InventoryRows
              items={inventory.items}
              selectedId={selectedSite?.siteId ?? null}
              onSelect={(item) => {
                setSelectedSiteId(item.siteId)
                setListCollapsed(true)
              }}
              loading={inventory.loading}
              hasMore={inventory.hasMore}
              onMore={inventory.more}
              emptyText={query.trim() || filter !== 'all' ? 'Nothing matches.' : 'Nothing here yet.'}
            />
          ) : (
          <ul className="-mx-4 flex flex-col border-t border-border/70">
            {loading &&
              [0, 1, 2, 3].map((i) => (
                <li key={`skeleton-${i}`} className="px-4 py-2">
                  <Skeleton className="h-10 w-full" />
                </li>
              ))}
            {!loading && filtered.length === 0 && (
              <li className="px-4 py-8 text-center text-sm text-muted-foreground">
                {filter === 'unique'
                  ? 'No scanned workspace has unique permissions.'
                  : filter === 'unscanned'
                    ? 'Every workspace has been scanned.'
                    : 'No workspaces match.'}
              </li>
            )}
            {filtered.map((w) => {
              const isSelected = selected?.id === w.id
              return (
                <li key={w.id} className="border-b border-border/60 last:border-b-0">
                  <button
                    type="button"
                    ref={w.id === initialWorkspaceId ? scrollToInitial : undefined}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => {
                      setSelectedId(w.id)
                      setListCollapsed(true)
                    }}
                    className={cn(
                      'relative flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150',
                      isSelected ? 'bg-brand-muted/70' : 'hover:bg-muted/40',
                    )}
                  >
                    {isSelected && <span className="absolute inset-y-0 left-0 w-0.5 bg-primary" aria-hidden />}
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className={cn('truncate text-sm font-semibold', isSelected ? 'text-primary' : 'text-foreground')}>
                        {w.displayName}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{w.division}</span>
                    </span>
                    <WorkspaceTypeChip type={w.type} />
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
          )}
        </aside>
        )}

        <div className="min-w-0">
          {inInventory && selectedSite && !selected ? (
            <InventorySiteDetail
              key={selectedSite.siteId}
              item={selectedSite}
              onChanged={inventory.replace}
              onOpenWorkspace={(id) => {
                setSource('renorys')
                setSelectedId(id)
              }}
            />
          ) : !selected ? (
            <div className="flex min-h-80 items-center justify-center rounded-xl border border-border/70 bg-card text-sm text-muted-foreground">
              {loading || (inInventory && inventory.loading)
                ? 'Loading workspaces…'
                : inInventory
                  ? 'Nothing to show in this view.'
                  : 'Select a workspace to see its details.'}
            </div>
          ) : (
            <WorkspaceDetail
              key={selected.id}
              workspace={selected}
              scan={scans[selected.id]}
              onScan={setScan}
              onWorkspaceUpdated={(updated) =>
                setOverrides((prev) => ({ ...prev, [updated.id]: updated }))
              }
            />
          )}
        </div>
      </div>
    </div>
  )
}

const FILTERS: { id: Filter; label: string; title?: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unique', label: 'Unique perms', title: 'Libraries, folders or files that break inheritance' },
  { id: 'unscanned', label: 'Not scanned' },
]

type Tab = 'overview' | 'members' | 'access' | 'documents'

const TABS: { id: Tab | 'policies' | 'activity' | 'settings'; label: string; available: boolean }[] = [
  { id: 'overview', label: 'Overview', available: true },
  { id: 'members', label: 'Members', available: true },
  { id: 'access', label: 'Access', available: true },
  { id: 'documents', label: 'Documents', available: true },
  { id: 'policies', label: 'Policies', available: false },
  { id: 'activity', label: 'Activity', available: false },
  { id: 'settings', label: 'Settings', available: false },
]

function WorkspaceDetail({
  workspace,
  scan,
  onScan,
  onWorkspaceUpdated,
}: {
  workspace: ApiWorkspace
  scan?: PermissionScanSummary
  onScan: (summary: PermissionScanSummary) => void
  onWorkspaceUpdated: (updated: ApiWorkspace) => void
}) {
  const BrokenIcon = ConceptIcon.brokenInheritance
  const [gapsOpen, setGapsOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('overview')
  const hasGaps = workspace.status === 'Policy Violation' && workspace.controlGaps.length > 0
  // Other open violations (e.g. guests on a Strictly Confidential site), from the governance service.
  const violations = useWorkspaceViolations(workspace.id)
  const created = formatDate(workspace.createdAt)
  const archiveConfigured = useArchiveConfigured()
  const archived = isArchived(workspace.archive)
  const owner = workspace.role === 'Owner' || workspace.role === 'Secondary Owner'
  // Document libraries, approval and records are a DMS workspace's (DMS Template).
  const isDms = workspace.type === 'DMS Workspace'
  const refresh = () => {
    getWorkspace(workspace.id).then(onWorkspaceUpdated).catch(() => {})
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-xl border border-border/70 bg-card shadow-xs">
        <div className="flex flex-wrap items-center gap-4 px-5 pt-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="truncate text-xl font-semibold text-foreground">{workspace.displayName}</h2>
            <p className="truncate text-sm text-muted-foreground">
              {workspace.name} · {workspace.division} ({workspace.divisionCode})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <WorkspaceActions
              workspace={workspace}
              onReviewGaps={hasGaps ? () => setGapsOpen(true) : undefined}
              archive={{ configured: archiveConfigured, archived, owner, open: () => setArchiveOpen(true) }}
            />
            <SensitivityBadge sensitivity={workspace.sensitivity} />
            <PersonalDataBadge value={workspace.personalData} />
            {hasGaps ? (
              <Button
                variant="outline"
                onClick={() => setGapsOpen(true)}
                aria-haspopup="dialog"
                className="border-destructive/25 bg-destructive-muted text-destructive hover:bg-destructive-muted/80 hover:text-destructive"
              >
                <TriangleAlert aria-hidden />
                Policy violation
              </Button>
            ) : (
              <WorkspaceStatusIndicator
                status={(violations.some((v) => v.severity === 'High') ? 'Policy Violation' : workspace.status) as WorkspaceStatus}
                pill
              />
            )}
          </div>
        </div>
        {violations.length > 0 && (
          <div className="px-5 pt-3">
            <WorkspaceViolationsBanner violations={violations} />
          </div>
        )}
        <nav aria-label="Workspace sections" className="mt-3 flex gap-1 overflow-x-auto px-3">
          {TABS.filter((t) => t.id !== 'documents' || isDms).map((t) => {
            const active = t.id === tab
            return (
              <button
                key={t.id}
                type="button"
                disabled={!t.available}
                aria-current={active ? 'page' : undefined}
                title={t.available ? undefined : 'Coming soon'}
                onClick={() => t.available && setTab(t.id as Tab)}
                className={cn(
                  'relative shrink-0 px-3.5 py-2.5 text-sm font-medium transition-colors duration-150',
                  active ? 'text-primary' : 'text-foreground/75',
                  t.available ? 'hover:text-foreground' : 'cursor-not-allowed opacity-50',
                )}
              >
                {t.label}
                {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />}
              </button>
            )
          })}
        </nav>
      </section>

      <PolicyViolationDialog
        workspace={workspace}
        open={gapsOpen}
        onOpenChange={setGapsOpen}
        onWorkspaceUpdated={onWorkspaceUpdated}
      />

      {archived && workspace.archive && (
        <ArchiveBanner
          archive={workspace.archive}
          canReactivate={archiveConfigured && owner}
          onReactivate={() => setArchiveOpen(true)}
        />
      )}
      {!archived && archiveConfigured && owner && workspace.archiveCandidate && (
        <ArchiveSuggestion
          workspaceId={workspace.id}
          lastActivityAt={workspace.lastActivityAt}
          onArchive={() => setArchiveOpen(true)}
          onKept={refresh}
        />
      )}
      {archiveOpen && (
        <WorkspaceArchiveDialog
          workspaceId={workspace.id}
          workspaceName={workspace.displayName}
          open={archiveOpen}
          onOpenChange={setArchiveOpen}
          onChanged={refresh}
        />
      )}

      <section className="flex flex-col gap-5 rounded-xl border border-border/70 bg-card px-5 py-4 shadow-xs">
        {tab === 'documents' && isDms && <DocumentsPanel workspace={workspace} />}

        {tab === 'overview' && (
          <div className="flex flex-col gap-3">
            <h3 className="text-base font-semibold text-foreground">Key information</h3>
            <dl className="grid gap-x-10 gap-y-2.5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <InfoRow icon={LayoutGrid} label="Type">
                <WorkspaceTypeChip type={workspace.type} size="sm" full />
              </InfoRow>
              <InfoRow icon={UserRound} label="Your role">{workspace.role}</InfoRow>
              <InfoRow icon={Share2} label="External sharing">{workspace.externalSharing}</InfoRow>
              <InfoRow icon={Tag} label="Deal code">{workspace.dealCode ?? '—'}</InfoRow>
              <InfoRow icon={ShieldAlert} label="PII/GDPR data">
                <PersonalDataField workspace={workspace} canEdit={owner} onUpdated={onWorkspaceUpdated} />
              </InfoRow>
              <InfoRow icon={Globe} label="External guests">{yesNo(workspace.externalGuestAccess)}</InfoRow>
              <InfoRow icon={Bot} label="AI-ready">{yesNo(workspace.aiReady)}</InfoRow>
              <InfoRow icon={Archive} label="File archiving">
                <FileArchivingField workspace={workspace} canEdit={owner} onUpdated={onWorkspaceUpdated} />
              </InfoRow>
              {workspace.rotCleanup && (
                <InfoRow icon={Recycle} label="ROT cleanup">
                  {workspace.rotCleanup}
                  {workspace.nextRotAssessment ? ` · next ${formatDate(workspace.nextRotAssessment)}` : ''}
                </InfoRow>
              )}
              <InfoRow icon={FileText} label="Template">{workspace.templateId ?? '—'}</InfoRow>
              <InfoRow icon={CalendarClock} label="Certification due">{workspace.certificationDue ?? '—'}</InfoRow>
              <InfoRow icon={Link2} label="Site URL">
                {workspace.siteUrl ? (
                  <a
                    href={workspace.siteUrl}
                    target="_blank"
                    rel="noreferrer"
                    title={workspace.siteUrl}
                    className="inline-flex max-w-full min-w-0 items-center gap-1 text-primary hover:underline"
                  >
                    <span className="truncate">{workspace.siteUrl}</span>
                    <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                  </a>
                ) : (
                  '—'
                )}
              </InfoRow>
              <InfoRow icon={CalendarPlus} label="Created">{created}</InfoRow>
            </dl>
          </div>
        )}

        {(tab === 'overview' || tab === 'members') && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <h3 className="text-base font-semibold text-foreground">People and groups</h3>
              <p className="text-[13px] text-muted-foreground">
                Add or remove people and groups, and manage their roles.
              </p>
            </div>
            <WorkspaceAccessPanel
              // Reload when the archive state changes: archived means read-only.
              key={`${workspace.id}:${workspace.archive?.state ?? 'Active'}`}
              workspaceId={workspace.id}
              onChanged={() => {
                getWorkspace(workspace.id).then(onWorkspaceUpdated).catch(() => {})
              }}
            />
          </div>
        )}

        {(tab === 'overview' || tab === 'access') && archived && (
          <p className="text-[13px] text-muted-foreground">
            Unique permissions can&apos;t be scanned while the site is archived. Reactivate it to scan.
          </p>
        )}
        {(tab === 'overview' || tab === 'access') && !archived && (
          <UniquePermissions
            workspaceId={workspace.id}
            hasSite={!!workspace.siteUrl}
            summary={scan}
            onSummary={onScan}
            heading={
              <div className="flex min-w-0 flex-col gap-0.5">
                <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <BrokenIcon className="size-4 text-warning" aria-hidden />
                  Unique permissions
                </h3>
                <p className="text-[13px] text-muted-foreground">
                  Libraries, folders and files that don’t inherit the site’s permissions, and how they differ.
                </p>
              </div>
            }
          />
        )}
      </section>
    </div>
  )
}

/**
 * What can be done to this workspace from here. Only what the service
 * supports is enabled; lifecycle changes have no endpoint yet.
 */
function WorkspaceActions({
  workspace,
  onReviewGaps,
  archive,
}: {
  workspace: ApiWorkspace
  onReviewGaps?: () => void
  archive: { configured: boolean; archived: boolean; owner: boolean; open: () => void }
}) {
  const [copied, setCopied] = useState(false)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" className="shadow-xs" />}>
        <MoreHorizontal aria-hidden />
        Actions
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem
          disabled={!workspace.siteUrl}
          onClick={() => workspace.siteUrl && window.open(workspace.siteUrl, '_blank', 'noreferrer')}
        >
          <ExternalLink aria-hidden />
          Open site in SharePoint
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!workspace.siteUrl}
          closeOnClick={false}
          onClick={() => {
            if (!workspace.siteUrl) return
            void navigator.clipboard?.writeText(workspace.siteUrl).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }}
        >
          <Copy aria-hidden />
          {copied ? 'Copied' : 'Copy site URL'}
        </DropdownMenuItem>
        {onReviewGaps && (
          <DropdownMenuItem onClick={onReviewGaps}>
            <TriangleAlert aria-hidden />
            Review policy violation
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled>
          <BadgeCheck aria-hidden />
          <span className="flex flex-col">
            Reclassify, extend or retire
            <span className="text-xs text-muted-foreground">No service endpoint yet</span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!archive.configured || !archive.owner} onClick={archive.open}>
          {archive.archived ? <RotateCcw aria-hidden /> : <Archive aria-hidden />}
          <span className="flex flex-col">
            {archive.archived ? 'Reactivate workspace…' : 'Archive workspace…'}
            {!archive.configured ? (
              <span className="text-xs text-muted-foreground">Not enabled for this organisation</span>
            ) : !archive.owner ? (
              <span className="text-xs text-muted-foreground">Owners only</span>
            ) : (
              <span className="text-xs text-muted-foreground">Microsoft 365 Archive</span>
            )}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function InfoRow({
  icon: Icon,
  label,
  children,
}: {
  /** A lucide icon, or a ready-made mark (the workspace type's). */
  icon: LucideIcon | React.ReactElement
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[1.25rem_8rem_minmax(0,1fr)] items-center gap-x-2.5 text-sm">
      {isValidElement(Icon) ? Icon : <LucideGlyph icon={Icon as LucideIcon} />}
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate font-medium text-foreground">{children}</dd>
    </div>
  )
}

/** A recorded yes/no answer; workspaces made before the question read "Not recorded". */
function yesNo(value: boolean | null | undefined) {
  return value === true ? 'Yes' : value === false ? 'No' : 'Not recorded'
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

type Filter = 'all' | 'unique' | 'unscanned'

/** The latest permission scan of every workspace, refreshed while any are running. */
function usePermissionScans() {
  const [scans, setScans] = useState<Record<string, PermissionScanSummary>>({})
  const [scanningAll, setScanningAll] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!isApiConfigured) return
    try {
      const list = await listPermissionScans(signal)
      setScans(Object.fromEntries(list.map((s) => [s.workspaceId, s])))
    } catch {
      // The list still works without scan data; the detail pane reports errors.
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  const anyRunning = Object.values(scans).some((s) => s.status === 'running')
  useEffect(() => {
    if (!anyRunning) return
    const timer = setInterval(() => void refresh(), 4000)
    return () => clearInterval(timer)
  }, [anyRunning, refresh])

  const setScan = useCallback((summary: PermissionScanSummary) => {
    setScans((prev) => {
      const current = prev[summary.workspaceId]
      if (
        current &&
        current.status === summary.status &&
        current.finishedAt === summary.finishedAt &&
        current.uniqueCount === summary.uniqueCount
      )
        return prev
      return { ...prev, [summary.workspaceId]: summary }
    })
  }, [])

  const scanAll = useCallback(async () => {
    setScanningAll(true)
    setScanError(null)
    try {
      await scanAllPermissions()
      await refresh()
    } catch (cause) {
      setScanError(cause instanceof ApiError ? cause.message : 'Could not start the scans.')
    } finally {
      setScanningAll(false)
    }
  }, [refresh])

  return { scans, setScan, scanAll, scanningAll, scanError }
}

/**
 * What's actually wrong with a `Policy Violation` workspace, and how to fix
 * it — read directly from `Workspace.controlGaps`, which the service records
 * durably per workspace (`services/api/app/domain/models.py::ControlGap`)
 * rather than reconstructed from audit prose.
 *
 * Microsoft Graph app-only credentials cannot write Purview sensitivity
 * labels (`app.providers.graph.apply_label` — see `README.md`), so the most
 * common gap here is "apply this label by hand". An owner or secondary owner
 * applies it in the M365 admin center or via
 * `Set-UnifiedGroup -Identity <group> -SensitivityLabelId <guid>`, then
 * confirms it here — Polaris tracks the confirmation, it does not perform
 * the write itself.
 *
 * Opened from the status badge in the workspace header rather than shown
 * inline on the page, so a violation doesn't permanently claim page space
 * for every workspace that has one.
 */
function PolicyViolationDialog({
  workspace,
  open,
  onOpenChange,
  onWorkspaceUpdated,
}: {
  workspace: ApiWorkspace
  open: boolean
  onOpenChange: (open: boolean) => void
  onWorkspaceUpdated: (updated: ApiWorkspace) => void
}) {
  const { user } = useCurrentUser()
  const canResolve = Boolean(
    user && (workspace.owners[0] === user.upn || workspace.owners.includes(user.upn)),
  )
  const [resolvingKey, setResolvingKey] = useState<string | null>(null)
  const [retryingKey, setRetryingKey] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  // Polaris tries the control again itself; SharePoint can take up to a minute.

  async function retry(stepKey: string) {

    setRetryingKey(stepKey)

    setActionError(null)

    try {

      onWorkspaceUpdated(await retryControlGap(workspace.id, stepKey))

    } catch (cause) {

      setActionError(cause instanceof ApiError ? cause.message : 'Could not retry this control. Try again.')

    } finally {

      setRetryingKey(null)

    }

  }


  async function markApplied(stepKey: string) {
    setResolvingKey(stepKey)
    setActionError(null)
    try {
      const updated = await resolveControlGap(workspace.id, stepKey)
      onWorkspaceUpdated(updated)
    } catch (cause) {
      setActionError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not confirm this control. Try again.',
      )
    } finally {
      setResolvingKey(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="policy-violation-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <TriangleAlert className="size-4" aria-hidden />
            Policy violation
          </DialogTitle>
          <DialogDescription>
            Governance controls not fully applied on {workspace.displayName}.
          </DialogDescription>
        </DialogHeader>

        {workspace.controlGaps.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No outstanding policy violations — this can be closed.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {workspace.controlGaps.map((gap) => (
              <li
                key={gap.stepKey}
                className="flex flex-col gap-1.5 rounded-md border border-destructive/20 bg-destructive/5 p-3"
              >
                <span className="text-sm font-medium text-foreground">{gap.label}</span>
                {gap.reason && (
                  <span className="text-sm text-muted-foreground">{displayText(gap.reason)}</span>
                )}
                {gap.remedy && (
                  <span className="flex items-start gap-1.5 text-sm text-foreground">
                    <Wrench className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    {gap.remedy}
                  </span>
                )}
                <div className="mt-1 flex items-center gap-2">
                  {gap.retryable && (
                    <Button
                      size="sm"
                      disabled={!canResolve || retryingKey !== null}
                      onClick={() => retry(gap.stepKey)}
                      data-testid="control-gap-retry"
                    >
                      {retryingKey === gap.stepKey ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCw aria-hidden />}
                      {retryingKey === gap.stepKey ? 'Retrying… (up to a minute)' : 'Retry'}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!canResolve || resolvingKey === gap.stepKey || retryingKey !== null}
                    onClick={() => markApplied(gap.stepKey)}
                  >
                    {resolvingKey === gap.stepKey && <Loader2 className="animate-spin" aria-hidden />}
                    Mark as applied
                  </Button>
                  {!canResolve && (
                    <span className="text-xs text-muted-foreground">
                      Only this workspace's owner can retry or confirm this.
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {actionError && <p className="text-sm text-destructive">{actionError}</p>}
      </DialogContent>
    </Dialog>
  )
}

function LucideGlyph({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon className="size-4 text-primary" aria-hidden />
}
