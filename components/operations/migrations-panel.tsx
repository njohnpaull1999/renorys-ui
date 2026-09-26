'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, ArrowRight, Loader2, RefreshCcw, TriangleAlert, X } from 'lucide-react'

import { ExceptionGroupsCard } from '@/components/operations/exception-groups-card'
import { PlanReviewSheet } from '@/components/operations/plan-review-sheet'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { cn } from '@/lib/utils'
import { Progress as ProgressBar } from '@/components/ui/progress'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { useSectionData } from '@/hooks/use-section-data'
import {
  cancelMigration,
  createFileShareMigration,
  createMigration,
  listMigrations,
  listWorkspaces,
} from '@/lib/api/client'
import { ApiError, isApiConfigured } from '@/lib/api/client'
import type {
  ApiWorkspace,
  ConflictBehavior,
  FileShareLocation,
  MigrationJob,
  MigrationLocationKind,
  MigrationStatus,
} from '@/lib/api/types'
import { SectionHeader } from '@/components/shared/section-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

/**
 * Migrations: copy a SharePoint library (or a folder in it) into a governed
 * workspace's site, or an Azure file share directory into another share.
 *
 * File-share migrations keep their permissions exactly, Deny included. The
 * engine compiles a plan and a loss report before anything moves; a plan
 * with blocking losses fails, and one with degraded losses waits for a
 * second person (`PlanReviewSheet`).
 *
 * The service hands each migration to the migration engine (an Event Grid–
 * triggered Durable Functions app, `migration-manager/`) the moment it is
 * created; everything this panel shows after that is what the engine
 * reported back. So there is no "run now" button — only "start", and a list
 * that refreshes itself while anything is still in flight.
 */

/** How often to refresh while any migration is still running. */
const POLL_MS = 5_000

const statusView: Record<MigrationStatus, { tone: Tone; label: string }> = {
  Queued: { tone: 'neutral', label: 'Queued' },
  Enumerating: { tone: 'info', label: 'Scanning source' },
  Compiling: { tone: 'info', label: 'Checking permissions' },
  AwaitingApproval: { tone: 'warning', label: 'Awaiting approval' },
  Copying: { tone: 'info', label: 'Copying' },
  Verifying: { tone: 'info', label: 'Verifying' },
  Succeeded: { tone: 'success', label: 'Succeeded' },
  PartiallySucceeded: { tone: 'warning', label: 'Partially succeeded' },
  Failed: { tone: 'danger', label: 'Failed' },
  Cancelled: { tone: 'neutral', label: 'Cancelled' },
  PolicyBlocked: { tone: 'danger', label: 'Blocked by policy' },
}

function describeLocation(location: FileShareLocation | null): string {
  if (!location) return '—'
  return [location.account, location.share, location.path].filter(Boolean).join(' / ')
}

const emptyLocation: FileShareLocation = { account: '', share: '', path: '' }

/** Account, share and directory inputs for one side of a file-share migration. */
function FileShareFields({
  side,
  value,
  onChange,
  pathHint,
}: {
  side: 'source' | 'destination'
  value: FileShareLocation
  onChange: (next: FileShareLocation) => void
  pathHint: string
}) {
  return (
    <>
      <Field label="Storage account">
        <Input
          name={`${side}Account`}
          value={value.account}
          onChange={(e) => onChange({ ...value, account: e.target.value.trim().toLowerCase() })}
          placeholder={side === 'source' ? 'polmigsrc' : 'polmigdst'}
        />
      </Field>
      <Field label="Share">
        <Input
          name={`${side}Share`}
          value={value.share}
          onChange={(e) => onChange({ ...value, share: e.target.value.trim().toLowerCase() })}
          placeholder="hr-share"
        />
      </Field>
      <Field label={side === 'source' ? 'Directory (optional)' : 'New directory'} hint={pathHint}>
        <Input
          name={`${side}Path`}
          value={value.path}
          onChange={(e) => onChange({ ...value, path: e.target.value })}
          placeholder={side === 'source' ? 'Finance/2024' : 'Imported/Finance'}
        />
      </Field>
    </>
  )
}

function MigrationStatusBadge({ status }: { status: MigrationStatus }) {
  const s = statusView[status] ?? statusView.Queued
  return (
    <span data-testid="migration-status" data-status={status} className="inline-flex">
      <ToneBadge tone={s.tone}>{s.label}</ToneBadge>
    </span>
  )
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`
}

function relativeTime(iso: string | null): string {
  if (!iso) return '—'
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return '—'
  const seconds = Math.round((Date.now() - then) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? '' : 's'} ago`
}

function Progress({ job }: { job: MigrationJob }) {
  if (job.dryRun && job.isTerminal) {
    return (
      <span className="block max-w-[18rem] whitespace-normal text-xs text-muted-foreground">
        {job.message ?? 'Dry run'}
      </span>
    )
  }
  if (job.status === 'AwaitingApproval' || job.status === 'Compiling') {
    return (
      <span className="block max-w-[18rem] whitespace-normal text-xs text-muted-foreground">
        {job.status === 'Compiling'
          ? 'Building the plan before anything moves…'
          : `${job.lossSummary?.degraded ?? 0} degraded loss(es) to review`}
      </span>
    )
  }
  if (job.status === 'PolicyBlocked') {
    return (
      <span className="block max-w-[18rem] whitespace-normal text-xs text-muted-foreground">
        {job.lossSummary?.blocking ?? 0} blocking loss(es). Nothing moved.
      </span>
    )
  }
  if (job.filesTotal === 0) {
    return (
      <span className="text-xs text-muted-foreground">
        {job.isTerminal ? '—' : 'Waiting for the engine…'}
      </span>
    )
  }
  const done = job.filesCopied + job.filesSkipped + job.filesFailed
  const pct = Math.min(100, Math.round((done / job.filesTotal) * 100))
  return (
    <div className="flex min-w-[10rem] flex-col gap-1" data-testid="migration-progress">
      <ProgressBar
        value={pct}
        aria-label={`${pct}% of files processed`}
        className={cn('gap-0', job.filesFailed > 0 && '[&_[data-slot=progress-indicator]]:bg-warning')}
      />
      <span className="text-xs text-muted-foreground">
        {done} / {job.filesTotal} files · {formatBytes(job.bytesCopied)}
        {job.filesSkipped > 0 && ` · ${job.filesSkipped} skipped`}
        {job.filesFailed > 0 && (
          <span className="text-destructive"> · {job.filesFailed} failed</span>
        )}
      </span>
    </div>
  )
}

const identity = <T,>(x: T) => x

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30'

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

function CreateMigrationForm({
  workspaces,
  workspacesLoading,
  onCreated,
  onError,
}: {
  workspaces: ApiWorkspace[]
  workspacesLoading: boolean
  onCreated: () => void
  onError: (message: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<MigrationLocationKind>('sharepoint')
  const [fsSource, setFsSource] = useState<FileShareLocation>(emptyLocation)
  const [fsDestination, setFsDestination] = useState<FileShareLocation>(emptyLocation)
  /** Where a file share goes: another share, or a governed workspace's site. */
  const [fsDestKind, setFsDestKind] = useState<MigrationLocationKind>('azureFiles')
  const [spWriter, setSpWriter] = useState<'auto' | 'graph' | 'migrationApi'>('auto')
  const [requireApproval, setRequireApproval] = useState(true)
  const [displayName, setDisplayName] = useState('')
  const [sourceSiteUrl, setSourceSiteUrl] = useState('')
  const [sourceLibrary, setSourceLibrary] = useState('Documents')
  const [sourceFolder, setSourceFolder] = useState('')
  const [destinationWorkspaceId, setDestinationWorkspaceId] = useState('')
  const [destinationFolder, setDestinationFolder] = useState('')
  const [conflictBehavior, setConflictBehavior] = useState<ConflictBehavior>('skip')
  const [dryRun, setDryRun] = useState(false)
  const [scheduledAt, setScheduledAt] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Only workspaces with a site can receive content.
  const destinations = useMemo(() => workspaces.filter((w) => w.siteUrl), [workspaces])
  const destination = destinations.find((w) => w.id === destinationWorkspaceId)

  const fileShare = kind === 'azureFiles'
  const canSubmit =
    displayName.trim().length > 0 &&
    (fileShare
      ? Boolean(fsSource.account && fsSource.share) &&
        (fsDestKind === 'azureFiles'
          ? Boolean(fsDestination.account && fsDestination.share && fsDestination.path.trim())
          : destinationWorkspaceId.length > 0 && destinationFolder.trim().length > 0)
      : sourceSiteUrl.trim().length > 0 && destinationWorkspaceId.length > 0) &&
    !submitting

  const reset = useCallback(() => {
    setDisplayName('')
    setSourceSiteUrl('')
    setSourceLibrary('Documents')
    setSourceFolder('')
    setDestinationWorkspaceId('')
    setDestinationFolder('')
    setConflictBehavior('skip')
    setDryRun(false)
    setScheduledAt('')
    setKind('sharepoint')
    setFsSource(emptyLocation)
    setFsDestination(emptyLocation)
    setFsDestKind('azureFiles')
    setSpWriter('auto')
    setRequireApproval(true)
  }, [])

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!canSubmit) return
      setSubmitting(true)
      onError(null)
      const startAt = scheduledAt ? new Date(scheduledAt).toISOString() : null
      try {
        if (fileShare) {
          const clean = (l: FileShareLocation) => ({ ...l, path: l.path.trim().replace(/^\/+|\/+$/g, '') })
          await createFileShareMigration({
            displayName: displayName.trim(),
            source: clean(fsSource),
            ...(fsDestKind === 'azureFiles'
              ? { destination: clean(fsDestination) }
              : { destinationWorkspaceId, destinationFolder: destinationFolder.trim(), sharepointWriter: spWriter }),
            conflictBehavior: conflictBehavior === 'rename' ? 'skip' : conflictBehavior,
            dryRun,
            requireApproval,
            scheduledAt: startAt,
          })
        } else {
          await createMigration({
            displayName: displayName.trim(),
            sourceSiteUrl: sourceSiteUrl.trim(),
            sourceLibrary: sourceLibrary.trim() || 'Documents',
            sourceFolder: sourceFolder.trim(),
            destinationWorkspaceId,
            destinationFolder: destinationFolder.trim(),
            conflictBehavior,
            dryRun,
            scheduledAt: startAt,
          })
        }
        reset()
        setOpen(false)
        onCreated()
      } catch (cause) {
        onError(cause instanceof ApiError ? cause.message : 'Could not start the migration.')
      } finally {
        setSubmitting(false)
      }
    },
    [
      canSubmit,
      fileShare,
      fsSource,
      fsDestination,
      fsDestKind,
      spWriter,
      requireApproval,
      displayName,
      sourceSiteUrl,
      sourceLibrary,
      sourceFolder,
      destinationWorkspaceId,
      destinationFolder,
      conflictBehavior,
      dryRun,
      scheduledAt,
      onCreated,
      onError,
      reset,
    ],
  )

  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} disabled={!isApiConfigured} className="w-fit">
        <ArrowLeftRight className="mr-1.5 size-3.5" />
        New migration
      </Button>
    )
  }

  return (
    <form
      onSubmit={submit}
      aria-label="New migration"
      className="flex w-full flex-col gap-4 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">New migration</h3>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          onClick={() => {
            setOpen(false)
            reset()
          }}
        >
          <X className="size-3.5" />
        </Button>
      </div>

      <Tabs value={kind} onValueChange={(v) => setKind(v as MigrationLocationKind)}>
        <TabsList aria-label="What to migrate">
          <TabsTrigger value="sharepoint">SharePoint library</TabsTrigger>
          <TabsTrigger value="azureFiles">Azure file share</TabsTrigger>
        </TabsList>
      </Tabs>

      <Field label="Display name">
        <Input
          name="displayName"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="e.g. Finance archive into Project Atlas"
        />
      </Field>

      {fileShare && (
        <div className="grid gap-4 md:grid-cols-2">
          <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-xs font-semibold text-foreground">Source</legend>
            <FileShareFields
              side="source"
              value={fsSource}
              onChange={setFsSource}
              pathHint="Leave empty to migrate the whole share."
            />
          </fieldset>
          <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-xs font-semibold text-foreground">Destination</legend>
            <Tabs value={fsDestKind} onValueChange={(v) => setFsDestKind(v as MigrationLocationKind)}>
              <TabsList aria-label="Destination type">
                <TabsTrigger value="azureFiles">File share</TabsTrigger>
                <TabsTrigger value="sharepoint">Workspace</TabsTrigger>
              </TabsList>
            </Tabs>
            {fsDestKind === 'azureFiles' ? (
              <FileShareFields
                side="destination"
                value={fsDestination}
                onChange={setFsDestination}
                pathHint="Must not exist yet. Its parent must."
              />
            ) : (
              <>
                <Field
                  label="Workspace"
                  hint={destination?.siteUrl ?? 'Only workspaces whose site has been provisioned are listed.'}
                >
                  <select
                    name="fsDestinationWorkspaceId"
                    value={destinationWorkspaceId}
                    onChange={(e) => setDestinationWorkspaceId(e.target.value)}
                    disabled={workspacesLoading}
                    className={selectClass}
                  >
                    <option value="">
                      {workspacesLoading ? 'Loading workspaces…' : 'Select a workspace'}
                    </option>
                    {destinations.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.displayName}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="New folder" hint="Must not exist yet. Created in the site's Documents library.">
                  <Input
                    name="fsDestinationFolder"
                    value={destinationFolder}
                    onChange={(e) => setDestinationFolder(e.target.value)}
                    placeholder="Imported/HR"
                  />
                </Field>
                <Field
                  label="Transfer method"
                  hint="The Migration API imports in bulk and is faster for large shares. Permissions are applied the same way either way."
                >
                  <select
                    name="sharepointWriter"
                    value={spWriter}
                    onChange={(e) => setSpWriter(e.target.value as typeof spWriter)}
                    className={selectClass}
                  >
                    <option value="auto">Automatic (by size)</option>
                    <option value="graph">Microsoft Graph</option>
                    <option value="migrationApi">SharePoint Migration API</option>
                  </select>
                </Field>
              </>
            )}
          </fieldset>
        </div>
      )}

      <div className={cn('grid gap-4 md:grid-cols-2', fileShare && 'hidden')}>
        <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
          <legend className="px-1 text-xs font-semibold text-foreground">Source</legend>
          <Field label="SharePoint site URL">
            <Input
              name="sourceSiteUrl"
              value={sourceSiteUrl}
              onChange={(e) => setSourceSiteUrl(e.target.value)}
              placeholder="https://contoso.sharepoint.com/sites/legacy"
            />
          </Field>
          <Field label="Library">
            <Input
              name="sourceLibrary"
              value={sourceLibrary}
              onChange={(e) => setSourceLibrary(e.target.value)}
            />
          </Field>
          <Field label="Folder (optional)" hint="Leave empty to copy the whole library.">
            <Input
              name="sourceFolder"
              value={sourceFolder}
              onChange={(e) => setSourceFolder(e.target.value)}
              placeholder="Finance/2024"
            />
          </Field>
        </fieldset>

        <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
          <legend className="px-1 text-xs font-semibold text-foreground">Destination</legend>
          <Field
            label="Workspace"
            hint={destination?.siteUrl ?? 'Only workspaces whose site has been provisioned are listed.'}
          >
            <select
              name="destinationWorkspaceId"
              value={destinationWorkspaceId}
              onChange={(e) => setDestinationWorkspaceId(e.target.value)}
              disabled={workspacesLoading}
              className={selectClass}
            >
              <option value="">
                {workspacesLoading ? 'Loading workspaces…' : 'Select a workspace'}
              </option>
              {destinations.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.displayName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Folder (optional)" hint="Created if it doesn't exist. Empty copies into the library root.">
            <Input
              name="destinationFolder"
              value={destinationFolder}
              onChange={(e) => setDestinationFolder(e.target.value)}
              placeholder="Imported"
            />
          </Field>
        </fieldset>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Field label="If a file already exists">
          <select
            name="conflictBehavior"
            value={conflictBehavior}
            onChange={(e) => setConflictBehavior(e.target.value as ConflictBehavior)}
            className={selectClass}
          >
            <option value="skip">Skip it</option>
            <option value="overwrite">Overwrite it</option>
            {!fileShare && <option value="rename">Keep both (rename)</option>}
          </select>
        </Field>
        <Field label="Start" hint="Leave empty to start now.">
          <Input
            name="scheduledAt"
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
          />
        </Field>
        <label className="flex items-center gap-2 self-center pt-4 text-sm text-foreground">
          <input
            name="dryRun"
            type="checkbox"
            checked={dryRun}
            onChange={(e) => setDryRun(e.target.checked)}
            className="size-4 rounded border-input"
          />
          {fileShare ? 'Dry run — build the plan and report only' : 'Dry run — report what would be copied'}
        </label>
      </div>

      {fileShare && (
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            name="requireApproval"
            type="checkbox"
            checked={requireApproval}
            onChange={(e) => setRequireApproval(e.target.checked)}
            className="size-4 rounded border-input"
          />
          Plans that lose access for anyone wait for a second person to approve
        </label>
      )}

      <p className="text-xs text-muted-foreground">
        {fileShare && fsDestKind === 'sharepoint'
          ? 'SharePoint has no Deny, so permissions are rewritten: people get at most what they have ' +
            'at the source, and where a Deny carves someone out of a group, the rest of the group ' +
            'gets access through a new security group Polaris creates. Anything that would widen ' +
            'access stops the whole job before a file moves.'
          : fileShare
          ? 'Every file and folder keeps its permissions exactly, Deny entries included, and access ' +
            'is never widened: anything that would widen it stops the whole job before a file ' +
            'moves. The destination is re-read afterwards and checked against the plan.'
          : 'Files, folders and created/modified dates are copied, and every file is checked ' +
            'against the source afterwards. Version history, authorship and item permissions are ' +
            'not — the destination keeps its own governed access.'}
      </p>

      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setOpen(false)
            reset()
          }}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={!canSubmit}>
          {submitting && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
          Start migration
        </Button>
      </div>
    </form>
  )
}

export function MigrationsPanel() {
  const [banner, setBanner] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<Set<string>>(new Set())
  const [reviewing, setReviewing] = useState<string | null>(null)
  const { items, loading, refresh } = useSectionData(
    // `listMigrations` takes an optional status filter before the abort
    // signal; `useSectionData` always calls its fetcher with just the signal,
    // so it has to be adapted here — passing `listMigrations` directly turns
    // the signal into the status filter and hides every job.
    (signal?: AbortSignal) => listMigrations(undefined, signal),
    identity,
    setBanner,
  )
  const { items: workspaces, loading: workspacesLoading } = useSectionData(
    listWorkspaces,
    identity,
    undefined,
  )
  const workspaceNames = useMemo(
    () => new Map(workspaces.map((w) => [w.id, w.displayName])),
    [workspaces],
  )

  const sorted = useMemo(
    () =>
      [...items].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [items],
  )

  const reviewedJob = sorted.find((m) => m.id === reviewing) ?? null

  // Keep refreshing while the engine is still working on anything.
  const anyActive = sorted.some((m) => !m.isTerminal)
  useEffect(() => {
    if (!anyActive) return
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [anyActive, refresh])

  const cancel = useCallback(
    async (id: string) => {
      setCancelling((s) => new Set(s).add(id))
      setBanner(null)
      try {
        await cancelMigration(id)
        refresh()
      } catch (cause) {
        setCancelling((s) => {
          const next = new Set(s)
          next.delete(id)
          return next
        })
        setBanner(cause instanceof ApiError ? cause.message : 'Could not cancel the migration.')
      }
    },
    [refresh],
  )

  // Skeletons only on the first load; a background refresh keeps the rows.
  const showSkeleton = loading && sorted.length === 0

  return (
    <div className="flex flex-col gap-6 px-6 py-6">
      <SectionHeader
        title="Migrations"
        description="Copy a SharePoint library into a governed workspace, or a file share with its permissions intact."
        action={
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCcw className={cn('mr-1.5 size-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
        }
      />

      {!isApiConfigured && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          <TriangleAlert className="size-4 shrink-0" />
          No API is configured, so migrations can&apos;t be started or shown here.
        </div>
      )}

      {banner && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <TriangleAlert className="size-4 shrink-0" />
          {banner}
        </div>
      )}

      <CreateMigrationForm
        workspaces={workspaces}
        workspacesLoading={workspacesLoading}
        onCreated={refresh}
        onError={setBanner}
      />

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Migration</TableHead>
              <TableHead className="hidden md:table-cell">Source → Destination</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead className="hidden lg:table-cell">Updated</TableHead>
              <TableHead className="w-24 pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {showSkeleton &&
              [0, 1, 2].map((i) => (
                <TableRow key={`skeleton-${i}`}>
                  <TableCell colSpan={6} className="px-4">
                    <Skeleton className="h-9 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {!showSkeleton && sorted.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No migrations yet.
                </TableCell>
              </TableRow>
            )}
            {sorted.map((m) => (
              <TableRow key={m.id} data-testid="migration-row" data-migration-id={m.id}>
                <TableCell className="pl-4 align-top">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium text-foreground">
                      {m.displayName}
                      {m.dryRun && (
                        <span className="ml-1.5 rounded border border-border px-1 text-xs font-normal text-muted-foreground">
                          dry run
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{m.id}</span>
                  </div>
                </TableCell>
                <TableCell className="hidden max-w-[22rem] align-top md:table-cell">
                  {m.sourceKind === 'azureFiles' ? (
                    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                      <span className="truncate whitespace-normal">{describeLocation(m.sourceLocation)}</span>
                      <span className="flex items-center gap-1 truncate">
                        <ArrowRight className="size-3.5 shrink-0" />
                        {m.destinationKind === 'sharepoint'
                          ? `${(m.destinationWorkspaceId && workspaceNames.get(m.destinationWorkspaceId)) ?? m.destinationWorkspaceId} / ${m.destinationFolder}`
                          : describeLocation(m.destinationLocation)}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                      <span className="truncate whitespace-normal" title={m.sourceSiteUrl}>
                        {m.sourceSiteUrl.replace(/^https:\/\//, '')}
                        <span className="text-foreground/60">
                          {' '}/ {m.sourceLibrary}
                          {m.sourceFolder && ` / ${m.sourceFolder}`}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 truncate">
                        <ArrowRight className="size-3.5 shrink-0" />
                        {(m.destinationWorkspaceId && workspaceNames.get(m.destinationWorkspaceId)) ??
                          m.destinationWorkspaceId}
                        {m.destinationFolder && <span className="text-foreground/60"> / {m.destinationFolder}</span>}
                      </span>
                    </div>
                  )}
                </TableCell>
                <TableCell className="align-top">
                  <div className="flex flex-col gap-1">
                    <MigrationStatusBadge status={m.status} />
                    {m.error && (
                      <span
                        className="line-clamp-2 max-w-[16rem] whitespace-normal break-words text-xs text-destructive"
                        title={m.error}
                      >
                        {m.error}
                      </span>
                    )}
                    {m.failures.length > 0 && (
                      <details className="max-w-[16rem] text-xs text-muted-foreground">
                        <summary className="cursor-pointer">Failed files</summary>
                        <ul className="mt-1 flex flex-col gap-0.5">
                          {m.failures.map((f) => (
                            <li key={f.path} className="truncate" title={f.detail ?? undefined}>
                              {f.path}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {m.scheduledAt && m.status === 'Queued' && (
                      <span className="text-xs text-muted-foreground">
                        Starts {new Date(m.scheduledAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="align-top">
                  <Progress job={m} />
                </TableCell>
                <TableCell className="hidden align-top text-sm text-muted-foreground lg:table-cell">
                  {relativeTime(m.updatedAt)}
                </TableCell>
                <TableCell className="pr-4 text-right align-top">
                  {m.sourceKind === 'azureFiles' && m.planHash && (
                    <Button
                      variant={m.status === 'AwaitingApproval' ? 'default' : 'ghost'}
                      size="sm"
                      onClick={() => setReviewing(m.id)}
                    >
                      {m.status === 'AwaitingApproval' ? 'Review plan' : 'Plan'}
                    </Button>
                  )}
                  {!m.isTerminal && m.status !== 'AwaitingApproval' &&
                    (cancelling.has(m.id) ? (
                      <span className="text-xs text-muted-foreground">Cancelling…</span>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => cancel(m.id)}>
                        Cancel
                      </Button>
                    ))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {isApiConfigured && <ExceptionGroupsCard />}

      {reviewedJob && (
        <PlanReviewSheet
          job={reviewedJob}
          open
          onOpenChange={(next) => !next && setReviewing(null)}
          onDecided={refresh}
        />
      )}
    </div>
  )
}
