'use client'
// Polaris Classic: the origin/master version of components/workspace/manage-workspace-page.tsx, kept for the Classic theme.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, Info, Loader2, RotateCw, Search, TriangleAlert, Wrench } from 'lucide-react'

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
import { SectionHeader } from '@/components/shared/section-header'
import { WorkspaceViolationsBanner, useWorkspaceViolations } from '@/components/shared/governance/workspace-violations'
import { DataSourceBanner } from '@/components/shared/data-source'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ToneBadge } from '@/components/classic/shared/status'
import { Skeleton } from '@/components/ui/skeleton'
import { SensitivityBadge, StatusBadge } from '@/components/classic/shared/status-badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { UniquePermissions, formatScanTime } from '@/components/classic/workspace/unique-permissions'
import { WorkspaceAccessPanel } from '@/components/classic/workspace/workspace-access-panel'
import { displayText } from '@/lib/branding'
import { useScrollIntoViewOnce } from '@/components/shared/workspace-navigation'
import {
  ArchiveBanner,
  ArchiveSuggestion,
  WorkspaceArchiveDialog,
  isArchived,
  useArchiveConfigured,
} from '@/components/shared/workspace-archive'
import { PersonalDataBadge, PersonalDataField } from '@/components/shared/personal-data-field'
import { FileArchivingField } from '@/components/shared/file-archiving-field'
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
 * no service endpoint, so the page says so instead of offering a form with
 * nothing underneath it.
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
  const [query, setQuery] = useState('')
  // With a site view, the id is the site to open on (a row from My Workspaces), not a workspace.
  const opensOnSite = isInventoryView(initialView)
  const [selectedId, setSelectedId] = useState<string | null>(opensOnSite ? null : initialWorkspaceId)
  const scrollToInitial = useScrollIntoViewOnce()
  const [error, setError] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<Record<string, ApiWorkspace>>({})
  const [filter, setFilter] = useState<Filter>('all')
  const { scans, setScan, scanAll, scanningAll, scanError } = usePermissionScans()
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return merged.filter((w) => {
      const scan = scans[w.id]
      if (filter === 'unique' && !(scan && scan.uniqueCount > 0)) return false
      if (filter === 'unscanned' && scan && scan.status !== 'failed') return false
      return (
        !q ||
        w.displayName.toLowerCase().includes(q) ||
        w.name.toLowerCase().includes(q) ||
        w.divisionCode.toLowerCase().includes(q)
      )
    })
  }, [merged, query, filter, scans])

  const uniqueTotal = merged.filter((w) => (scans[w.id]?.uniqueCount ?? 0) > 0).length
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
  const siteWorkspace = selectedSite?.workspaceId ? merged.find((w) => w.id === selectedSite.workspaceId) : undefined
  const selected = inInventory
    ? (siteWorkspace ?? null)
    : (filtered.find((w) => w.id === selectedId) ?? filtered[0] ?? null)

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
      <SectionHeader
        title="Manage workspaces"
        description="Pick a workspace to review its governance record."
      />
      <DataSourceBanner error={error} />

      <div className="grid flex-1 gap-6 lg:grid-cols-[19rem_1fr]">
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search workspaces…"
              className="pl-7"
            />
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

          <ToggleGroup
            variant="outline"
            size="sm"
            value={[filter]}
            onValueChange={(v: string[]) => v[0] && setFilter(v[0] as Filter)}
            aria-label="Filter workspaces"
            className="w-full"
          >
            <ToggleGroupItem value="all" className="flex-1">All</ToggleGroupItem>
            <ToggleGroupItem value="unique" className="flex-1" title="Libraries, folders or files that break inheritance">
              Unique perms{uniqueTotal > 0 && ` · ${uniqueTotal}`}
            </ToggleGroupItem>
            <ToggleGroupItem value="unscanned" className="flex-1">Not scanned</ToggleGroupItem>
          </ToggleGroup>
          {inInventory ? (
            <div className="px-1 flex flex-col gap-1">
              <p className="text-xs text-muted-foreground">
                {discoveredAt
                  ? `Sites discovered ${formatScanTime(discoveredAt)}`
                  : 'Your sites and Teams from the tenant inventory'}
                {!inventory.membershipResolved && ' · group memberships couldn’t be read, so only direct access is shown'}
              </p>
              <WorkspacesRefresh discoveredAt={null} className="-ml-2" />
            </div>
          ) : (
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs text-muted-foreground">
              {running > 0
                ? `Scanning ${running}…`
                : lastScanned
                  ? `Last scan ${formatScanTime(lastScanned)}`
                  : 'Permissions not scanned yet'}
            </span>
            <Button size="sm" variant="ghost" onClick={scanAll} disabled={scanningAll || running > 0 || !isApiConfigured}>
              {scanningAll || running > 0 ? <Loader2 className="animate-spin" aria-hidden /> : <ConceptIcon.scan aria-hidden />}
              Scan all
            </Button>
          </div>
          )}
          {scanError && !inInventory && <p className="px-1 text-xs text-destructive">{scanError}</p>}
          {inInventory && inventory.error && <p className="px-1 text-xs text-destructive">{inventory.error}</p>}

          {inInventory ? (
            <div className="px-1">
              <InventoryRows
                items={inventory.items}
                selectedId={selectedSite?.siteId ?? null}
                onSelect={(item) => setSelectedSiteId(item.siteId)}
                loading={inventory.loading}
                hasMore={inventory.hasMore}
                onMore={inventory.more}
                emptyText={query.trim() || filter !== 'all' ? 'Nothing matches.' : 'Nothing here yet.'}
              />
            </div>
          ) : (
          <div className="flex flex-col gap-1">
            {loading &&
              [0, 1, 2, 3].map((i) => (
                <Skeleton key={`skeleton-${i}`} className="h-12 w-full" />
              ))}
            {!loading && filtered.length === 0 && (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                {filter === 'unique'
                  ? 'No scanned workspace has unique permissions.'
                  : filter === 'unscanned'
                    ? 'Every workspace has been scanned.'
                    : 'No workspaces match.'}
              </p>
            )}
            {filtered.map((w) => (
              <button
                key={w.id}
                type="button"
                ref={w.id === initialWorkspaceId ? scrollToInitial : undefined}
                aria-current={(selected?.id ?? filtered[0]?.id) === w.id ? 'true' : undefined}
                onClick={() => setSelectedId(w.id)}
                className={cn(
                  'flex flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-left transition-colors',
                  (selected?.id ?? filtered[0]?.id) === w.id
                    ? 'bg-muted text-foreground'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <span className="text-sm font-medium">{w.displayName}</span>
                <span className="flex w-full items-center justify-between gap-2 text-xs">
                  <span>
                    {w.divisionCode} · {w.type}
                  </span>
                  {(scans[w.id]?.uniqueCount ?? 0) > 0 && (
                    <ToneBadge tone="warning">{scans[w.id]!.uniqueCount} unique</ToneBadge>
                  )}
                </span>
              </button>
            ))}
          </div>
          )}
        </div>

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
        ) : (
        <div className="rounded-xl border border-border bg-card p-6">
          {!selected ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {loading || (inInventory && inventory.loading)
                ? 'Loading workspaces…'
                : inInventory
                  ? 'Nothing to show in this view.'
                  : 'Select a workspace to see its details.'}
            </div>
          ) : (
            <WorkspaceDetail
              workspace={selected}
              scan={scans[selected.id]}
              onScan={setScan}
              onWorkspaceUpdated={(updated) =>
                setOverrides((prev) => ({ ...prev, [updated.id]: updated }))
              }
            />
          )}
        </div>
        )}
      </div>
    </div>
  )
}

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
  const archiveConfigured = useArchiveConfigured()
  const archived = isArchived(workspace.archive)
  const owner = workspace.role === 'Owner' || workspace.role === 'Secondary Owner'
  // Other open violations (e.g. guests on a Strictly Confidential site), from the governance service.
  const violations = useWorkspaceViolations(workspace.id)
  const refresh = () => {
    getWorkspace(workspace.id).then(onWorkspaceUpdated).catch(() => {})
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">
            {workspace.displayName}
          </h2>
          <p className="text-sm text-muted-foreground">
            {workspace.name} · {workspace.division} ({workspace.divisionCode})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SensitivityBadge sensitivity={workspace.sensitivity} />
          <PersonalDataBadge value={workspace.personalData} />
          {workspace.status === 'Policy Violation' && workspace.controlGaps.length > 0 ? (
            <button
              type="button"
              onClick={() => setGapsOpen(true)}
              className="rounded-md focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              aria-haspopup="dialog"
            >
              <StatusBadge status={workspace.status as WorkspaceStatus} />
            </button>
          ) : (
            <StatusBadge status={(violations.some((v) => v.severity === 'High') ? 'Policy Violation' : workspace.status) as WorkspaceStatus} />
          )}
        </div>
      </div>

      <WorkspaceViolationsBanner violations={violations} />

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

      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Type" value={workspace.type} />
        <Field label="Your role" value={workspace.role} />
        <Field label="External sharing" value={workspace.externalSharing} />
        <Field label="Deal code" value={workspace.dealCode ?? '—'} />
        <Field
          label="PII/GDPR data"
          value={<PersonalDataField workspace={workspace} canEdit={owner} onUpdated={onWorkspaceUpdated} />}
        />
        <Field label="External guests" value={yesNo(workspace.externalGuestAccess)} />
        <Field label="AI-ready" value={yesNo(workspace.aiReady)} />
        <Field
          label="File archiving"
          value={<FileArchivingField workspace={workspace} canEdit={owner} onUpdated={onWorkspaceUpdated} />}
        />
        {workspace.rotCleanup && (
          <Field
            label="ROT cleanup"
            value={`${workspace.rotCleanup}${
              workspace.nextRotAssessment
                ? ` · next ${new Date(workspace.nextRotAssessment).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
                : ''
            }`}
          />
        )}
        <Field label="Template" value={workspace.templateId ?? '—'} />
        <Field label="Certification due" value={workspace.certificationDue ?? '—'} />
        <Field
          label="Site"
          value={
            workspace.siteUrl ? (
              <a
                href={workspace.siteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <span className="truncate">{workspace.siteUrl}</span>
                <ExternalLink className="size-3.5 shrink-0" />
              </a>
            ) : (
              '—'
            )
          }
        />
        <Field
          label="Created"
          value={new Date(workspace.createdAt).toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })}
        />
      </dl>

      {workspace.type === 'DMS Workspace' && (
        <section aria-label="Documents" className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-foreground">Documents</h3>
          <DocumentsPanel workspace={workspace} />
        </section>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-foreground">People and groups</h3>
        <WorkspaceAccessPanel
          // Reload when the archive state changes: archived means read-only.
          key={`${workspace.id}:${workspace.archive?.state ?? 'Active'}`}
          workspaceId={workspace.id}
          onChanged={() => {
            getWorkspace(workspace.id).then(onWorkspaceUpdated).catch(() => {})
          }}
        />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
          <BrokenIcon className="size-4" aria-hidden />
          Unique permissions
        </h3>
        <p className="text-xs text-muted-foreground">
          Libraries, folders and files that don’t inherit the site’s permissions, and how they differ.
        </p>
        {archived ? (
          <p className="text-xs text-muted-foreground">
            Unique permissions can&apos;t be scanned while the site is archived. Reactivate it to scan.
          </p>
        ) : (
          <UniquePermissions
            workspaceId={workspace.id}
            hasSite={!!workspace.siteUrl}
            summary={scan}
            onSummary={onScan}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
        <span className="flex items-start gap-2">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            {archiveConfigured
              ? owner
                ? 'Archive the workspace to Microsoft 365 Archive when it is no longer used. Reclassify, extend and retire have no service endpoint yet.'
                : "Only the workspace's owners can archive it. Reclassify, extend and retire have no service endpoint yet."
              : "Archiving isn't enabled for this organisation. Reclassify, extend and retire have no service endpoint yet."}
          </span>
        </span>
        {archiveConfigured && owner && (
          <Button size="sm" variant="outline" onClick={() => setArchiveOpen(true)}>
            {archived ? 'Reactivate…' : 'Archive…'}
          </Button>
        )}
      </div>
    </div>
  )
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

/** A recorded yes/no answer; workspaces made before the question read "Not recorded". */
function yesNo(value: boolean | null | undefined) {
  return value === true ? 'Yes' : value === false ? 'No' : 'Not recorded'
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm text-foreground">{value}</dd>
    </div>
  )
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

