'use client'
// Polaris Classic: the origin/master version of components/workspace/manage-workspace-page.tsx, kept for the Classic theme.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, Info, Loader2, RotateCw, Search, TriangleAlert, Wrench } from 'lucide-react'

import { useSectionData } from '@/hooks/use-section-data'
import { takeViewFilter } from '@/lib/view-filter'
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
import { divisionLabel, type ApiWorkspace, type PermissionScanSummary } from '@/lib/api/types'
import { ConceptIcon } from '@/lib/icons'
import type { WorkspaceStatus } from '@/lib/view-models'
import { SectionHeader } from '@/components/shared/section-header'
import { ReclassifyDialog } from '@/components/shared/renspace/reclassify-dialog'
import { ReturnLink, REVIEW_GUESTS, WorkspaceViolationsBanner, manageAction, useWorkspaceQuestions, useWorkspaceViolations } from '@/components/shared/governance/workspace-violations'
import { RETURN_LABELS } from '@/components/shared/workspace-navigation'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { openDetail, setLifecycleTarget } from '@/lib/lifecycle-target'
import type { Violation } from '@/lib/api/governance'
import { DataSourceBanner } from '@/components/shared/data-source'
import { ReviewScopeList, type ReviewScope } from '@/components/shared/governance/review-scope-list'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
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
  ManageViewPicker,
  WorkspacesRefresh,
  useManageInventory,
  WorkspaceSortMenu,
  useOnWorkspacesRefreshed,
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
  initialAction = null,
  returnTo = null,
  reviewScope = null,
}: {
  /** Open on this workspace (a RENORYS workspace id), or on this site when `initialView` is a view. */
  initialWorkspaceId?: string | null
  /** Open on one of the seven workspace views (a My Workspaces row); otherwise All Workspaces. */
  initialView?: string | null
  /** Classic has no tabs: every section is on the page. */
  initialTab?: string | null
  /** A corrective action to open on the workspace (e.g. Nominate Business Owner). */
  initialAction?: string | null
  /** The page (view id) the action was opened from, to return to. */
  returnTo?: string | null
  /** Opened from Access Reviews: list those workspaces, not the whole inventory. */
  reviewScope?: ReviewScope | null
} = {}) {
  const [scope, setScope] = useState<ReviewScope | null>(reviewScope)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<Record<string, ApiWorkspace>>({})
  // Opened from a Home indicator: start on the filter its number was counted with.
  const [filter, setFilter] = useState<Filter>(() => takeViewFilter('manage-workspace', ['all', 'unique', 'unscanned'], 'all'))
  const { scans, setScan, scanAll, scanningAll, scanError } = usePermissionScans()
  // One list: the registered-workspace inventory, in the same seven views as My Workspaces.
  const manage = useManageInventory({
    initialWorkspaceId,
    initialView,
    q: query,
    unique: filter === 'unique',
    notScanned: filter === 'unscanned',
  })
  const { inventory, selectedSite } = manage

  // RENORYS workspace records, for the detail a managed row opens in (not a list of their own).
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

  const running = Object.values(scans).filter((s) => s.status === 'running').length
  const lastScanned = Object.values(scans)
    .map((s) => s.finishedAt)
    .filter(Boolean)
    .sort()
    .pop()

  // A RENORYS workspace opens in the workspace detail, the one place it's managed.
  const workspaceId = manage.pinnedWorkspaceId ?? selectedSite?.workspaceId ?? null
  const selected = workspaceId ? (merged.find((w) => w.id === workspaceId) ?? null) : null

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
      <SectionHeader
        title="Manage workspaces"
        description="Pick a workspace to review its governance record."
      />
      <DataSourceBanner error={error} />

      <div className="grid flex-1 gap-6 lg:grid-cols-[19rem_1fr]">
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
          {scope ? (
            <ReviewScopeList
              scope={scope}
              selectedWorkspaceId={workspaceId}
              onSelect={manage.openWorkspace}
              onShowAll={() => setScope(null)}
            />
          ) : (
          <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search workspaces…"
              className="pl-7"
            />
          </div>

          <ManageViewPicker value={manage.view} onChange={manage.changeView} counts={manage.counts} />

          <ToggleGroup
            variant="outline"
            size="sm"
            value={[filter]}
            onValueChange={(v: string[]) => v[0] && setFilter(v[0] as Filter)}
            aria-label="Filter by permissions"
            className="w-full"
          >
            <ToggleGroupItem value="all" className="flex-1">All</ToggleGroupItem>
            <ToggleGroupItem value="unique" className="flex-1" title="Libraries, folders or files that break inheritance">
              Unique perms
            </ToggleGroupItem>
            <ToggleGroupItem value="unscanned" className="flex-1" title="No completed permission scan: unique permissions unknown, not none">Unknown</ToggleGroupItem>
          </ToggleGroup>
          <div className="flex flex-col gap-1 px-1">
            <WorkspacesRefresh discoveredAt={manage.discoveredAt} className="-ml-2" />
            {!inventory.membershipResolved && (
              <p className="text-xs text-muted-foreground">
                Group memberships couldn’t be read, so only direct access is shown.
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {running > 0
                  ? `Scanning ${running}…`
                  : lastScanned
                    ? `Last permission scan ${formatScanTime(lastScanned)}`
                    : 'Permissions not scanned yet'}
              </span>
              <div className="flex items-center gap-1">
                <WorkspaceSortMenu value={manage.sort} onChange={manage.setSort} />
                <Button size="sm" variant="ghost" onClick={scanAll} disabled={scanningAll || running > 0 || !isApiConfigured}>
                  {scanningAll || running > 0 ? <Loader2 className="animate-spin" aria-hidden /> : <ConceptIcon.scan aria-hidden />}
                  Scan all
                </Button>
              </div>
            </div>
          </div>
          {scanError && <p className="px-1 text-xs text-destructive">{scanError}</p>}
          {inventory.error && <p className="px-1 text-xs text-destructive">{inventory.error}</p>}

          <div className="px-1">
            <InventoryRows
              items={inventory.items}
              selectedId={selectedSite?.siteId ?? null}
              onSelect={manage.selectSite}
              loading={inventory.loading}
              hasMore={inventory.hasMore}
              onMore={inventory.more}
              emptyText={query.trim() || filter !== 'all' ? 'Nothing matches.' : 'Nothing here yet.'}
            />
          </div>
          </>
          )}
        </div>

        {!selected && selectedSite && !manage.pinnedWorkspaceId ? (
          <InventorySiteDetail
            key={selectedSite.siteId}
            item={selectedSite}
            onChanged={inventory.replace}
            onOpenWorkspace={manage.openWorkspace}
          />
        ) : (
        <div className="rounded-xl border border-border bg-card p-6">
          {!selected ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {loading || inventory.loading ? 'Loading workspaces…' : 'Nothing to show in this view.'}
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
              {...(selected.id === initialWorkspaceId ? { initialAction, returnTo } : {})}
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
  initialAction = null,
  returnTo = null,
}: {
  workspace: ApiWorkspace
  scan?: PermissionScanSummary
  onScan: (summary: PermissionScanSummary) => void
  onWorkspaceUpdated: (updated: ApiWorkspace) => void
  initialAction?: string | null
  returnTo?: string | null
}) {
  const BrokenIcon = ConceptIcon.brokenInheritance
  const navigate = useShellNavigation()
  const [gapsOpen, setGapsOpen] = useState(
    initialAction === 'control-gaps' && workspace.status === 'Policy Violation' && workspace.controlGaps.length > 0,
  )
  // Nominate Business Owner: bumped to open the ownership change.
  const [askOwnership, setAskOwnership] = useState(initialAction === 'nominate-owner' ? 1 : 0)
  // Review access on a guest violation: bumped to show only what guests can reach.
  const [focusGuests, setFocusGuests] = useState(initialAction === REVIEW_GUESTS ? 1 : 0)
  const questions = useWorkspaceQuestions(workspace.id)
  const onAction = (v: Violation) => {
    const a = v.action
    if (!a) return
    if (manageAction(v) === REVIEW_GUESTS) setFocusGuests((n) => n + 1)
    else if (a.kind === 'nominate-owner') setAskOwnership((n) => n + 1)
    else if (a.kind === 'control-gaps') setGapsOpen(true)
    else if (a.kind === 'recertify') openDetail(navigate, 'workspace-renewal', workspace.id, { view: 'manage-workspace', label: 'Manage Workspaces', section: 'Workspaces' })
    else if (a.kind === 'oversight') {
      setLifecycleTarget('workspace-oversight', workspace.id)
      navigate('workspace-oversight')
    } else document.getElementById(`people-${workspace.id}`)?.scrollIntoView({ block: 'start' })
  }
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [reclassifyOpen, setReclassifyOpen] = useState(false)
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
      <ReturnLink to={returnTo} label={RETURN_LABELS[returnTo ?? ''] ?? 'where you were'} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">
            {workspace.displayName}
          </h2>
          <p className="text-sm text-muted-foreground">
            {workspace.name} · {divisionLabel(workspace.division, workspace.divisionCode)}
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

      <WorkspaceViolationsBanner violations={violations} questions={questions} onAction={onAction} />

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
      {reclassifyOpen && (
        <ReclassifyDialog workspaceId={workspace.id} open={reclassifyOpen} onOpenChange={setReclassifyOpen} onRequested={refresh} />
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

      <div className="flex flex-col gap-2" id={`people-${workspace.id}`}>
        <h3 className="text-sm font-medium text-foreground">People and groups</h3>
        <WorkspaceAccessPanel
          // Reload when the archive state changes: archived means read-only.
          key={`${workspace.id}:${workspace.archive?.state ?? 'Active'}`}
          workspaceId={workspace.id}
          onChanged={() => {
            getWorkspace(workspace.id).then(onWorkspaceUpdated).catch(() => {})
          }}
          askOwnership={askOwnership}
          onOwnershipRequested={returnTo ? () => navigate(returnTo) : undefined}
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
            focusGuests={focusGuests}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
        <span className="flex items-start gap-2">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            {archiveConfigured
              ? owner
                ? 'Archive the workspace to Microsoft 365 Archive when it is no longer used, or ask for its classification to change (approved as a governed change).'
                : "Only the workspace's owners can archive it or ask for its classification to change."
              : "Archiving isn't enabled for this organisation. Business Owners can ask for its classification to change."}
          </span>
        </span>
        {owner && !archived && (
          <Button size="sm" variant="outline" onClick={() => setReclassifyOpen(true)} data-testid="workspace-reclassify">
            Change classification…
          </Button>
        )}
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

