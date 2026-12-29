'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Copy,
  Download,
  History,
  LayoutList,
  MoreHorizontal,
  Plus,
  RefreshCcw,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react'

import { ExceptionGroupsCard } from '@/components/operations/exception-groups-card'
import { PlanReviewSheet } from '@/components/operations/plan-review-sheet'
import { MigrationDetailsSheet } from '@/components/operations/migration-details-sheet'
import {
  MigrationStatusBadge,
  POLL_MS,
  Progress,
  describeDestination,
  describeSource,
  identity,
  relativeTime,
} from '@/components/operations/migration-shared'

import { cn } from '@/lib/utils'
import { useSectionData } from '@/hooks/use-section-data'
import {
  ApiError,
  cancelMigration,
  isApiConfigured,
  isHeldMigration,
  listMigrations,
  listWorkspaces,
  startMigration,
} from '@/lib/api/client'
import { can, useEntitlements } from '@/hooks/use-entitlements'
import type { MigrationJob, MigrationLocationKind, MigrationStatus } from '@/lib/api/types'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { MigrationDemonstrationNotice, SimulatedBadge, useMigrationMode } from '@/components/shared/migration-demonstration'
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
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { ListPageHeader, ListSearch, downloadCsv } from '@/components/shared/list-page'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import { FileShareMark } from '@/components/shared/product-marks'
import { displayText } from '@/lib/branding'

/**
 * Migration history: every migration, newest first, with its status and
 * progress as last reported by the migration engine. The list refreshes itself
 * while anything is still in flight, so there is no "run now" — only cancel,
 * plan review for file-share jobs, and details.
 *
 * `highlightId` is the migration just started from New migration: its row is
 * marked and scrolled into view, with a confirmation above the table.
 */

type Tab = 'all' | 'running' | 'awaiting' | 'succeeded' | 'failed' | 'cancelled' | 'queued'

/** Which status chip each engine status belongs to. */
const statusTab: Record<MigrationStatus, Exclude<Tab, 'all'>> = {
  Queued: 'queued',
  Enumerating: 'running',
  Compiling: 'running',
  Copying: 'running',
  Verifying: 'running',
  AwaitingApproval: 'awaiting',
  Succeeded: 'succeeded',
  PartiallySucceeded: 'succeeded',
  Failed: 'failed',
  PolicyBlocked: 'failed',
  Cancelled: 'cancelled',
}

const chipDot: Record<Exclude<Tab, 'all'>, string> = {
  running: 'bg-primary',
  awaiting: 'bg-warning',
  succeeded: 'bg-success',
  failed: 'bg-destructive',
  cancelled: 'bg-muted-foreground/60',
  queued: 'bg-muted-foreground/40',
}

const kindView: Record<MigrationLocationKind, { label: string; mark: typeof SharePointLogo; tint: string }> = {
  sharepoint: { label: 'SharePoint', mark: SharePointLogo, tint: 'bg-teal-muted text-teal' },
  azureFiles: { label: 'File Share', mark: FileShareMark, tint: 'bg-brand-muted text-primary' },
}

export function MigrationHistoryPage({
  highlightId,
  onNewMigration,
}: {
  highlightId: string | null
  onNewMigration: () => void
}) {
  const simulated = useMigrationMode() === 'demo'
  const [banner, setBanner] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<Set<string>>(new Set())
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [kinds, setKinds] = useState<Set<MigrationLocationKind>>(new Set())
  /** Rows whose error details are expanded under their status. */
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const toggleExpanded = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const { items, loading, refresh } = useSectionData(
    // `listMigrations` takes an optional status filter before the abort
    // signal; `useSectionData` always calls its fetcher with just the signal,
    // so it has to be adapted here — passing `listMigrations` directly turns
    // the signal into the status filter and hides every job.
    (signal?: AbortSignal) => listMigrations(undefined, signal),
    identity,
    setBanner,
  )
  const { items: workspaces } = useSectionData(listWorkspaces, identity, undefined)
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
  const viewedJob = sorted.find((m) => m.id === viewing) ?? null
  const startedJob = highlightId ? (sorted.find((m) => m.id === highlightId) ?? null) : null

  // Keep refreshing while the engine is still working on anything.
  const anyActive = sorted.some((m) => !m.isTerminal)
  useEffect(() => {
    if (!anyActive) return
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [anyActive, refresh])

  // Bring the migration just started into view once its row exists.
  const startedRowShown = startedJob !== null
  useEffect(() => {
    if (!startedRowShown || !highlightId) return
    document
      .querySelector(`[data-migration-id="${CSS.escape(highlightId)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [startedRowShown, highlightId])

  const entitlements = useEntitlements()
  const mayStart = can(entitlements, 'migration.execute')
  const start = useCallback(
    async (id: string) => {
      setBanner(null)
      try {
        await startMigration(id)
        refresh()
      } catch (cause) {
        setBanner(cause instanceof ApiError ? cause.message : 'Could not start the migration.')
      }
    },
    [refresh],
  )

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

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { all: sorted.length, running: 0, awaiting: 0, succeeded: 0, failed: 0, cancelled: 0, queued: 0 }
    for (const m of sorted) c[statusTab[m.status] ?? 'running'] += 1
    return c
  }, [sorted])

  const needle = query.trim().toLowerCase()
  const rows = sorted.filter((m) => {
    if (tab !== 'all' && statusTab[m.status] !== tab) return false
    if (kinds.size > 0 && !kinds.has(m.sourceKind)) return false
    if (!needle) return true
    return [m.displayName, m.id, m.requestedBy, describeSource(m), describeDestination(m, workspaceNames)].some((v) =>
      v.toLowerCase().includes(needle),
    )
  })

  // Skeletons only on the first load; a background refresh keeps the rows.
  const showSkeleton = loading && sorted.length === 0

  const columns: DataTableColumn<MigrationJob>[] = [
    {
      id: 'migration',
      header: 'Migration',
      className: 'min-w-[13rem] max-w-[19rem] whitespace-normal',
      cell: (m) => {
        const Mark = kindView[m.sourceKind].mark
        return (
          <div className="flex items-center gap-3 py-1">
            <Mark className="size-6 shrink-0" aria-hidden /> {/* design-ok: migration source mark */}
            <div className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold text-foreground">
                {m.displayName}
                {simulated && <SimulatedBadge />}
                {m.dryRun && (
                  <span className="ml-1.5 rounded border border-border px-1 text-xs font-normal whitespace-nowrap text-muted-foreground">
                    dry run
                  </span>
                )}
              </span>
              <span className="truncate font-mono text-xs text-muted-foreground">{m.id}</span>
              {/* Where it goes, when the Source → Destination column is hidden. */}
              <span className="truncate text-xs text-muted-foreground 2xl:hidden">
                {kindView[m.sourceKind].label} → {endpoint(m, 'destination', workspaceNames).name ?? kindView[m.destinationKind].label}
              </span>
            </div>
          </div>
        )
      },
    },
    {
      id: 'route',
      header: 'Source → Destination',
      className: 'hidden 2xl:table-cell',
      cell: (m) => <Route job={m} workspaceNames={workspaceNames} />,
    },
    {
      id: 'status',
      header: 'Status',
      cell: (m) => (
        <StatusCell job={m} expanded={expanded.has(m.id)} onToggle={() => toggleExpanded(m.id)} />
      ),
    },
    {
      id: 'progress',
      header: 'Progress',
      className: 'min-w-[10rem] w-[16rem] whitespace-normal',
      cell: (m) => <Progress job={m} labelFirst />,
    },
    {
      id: 'started',
      header: 'Started',
      className: 'hidden lg:table-cell',
      sortValue: (m) => (m.startedAt ? new Date(m.startedAt).getTime() : null),
      cell: (m) =>
        m.startedAt ? (
          <span className="text-foreground/80" title={new Date(m.startedAt).toLocaleString()}>
            {relativeTime(m.startedAt)}
          </span>
        ) : (
          <span className="text-muted-foreground" title={`Last update ${relativeTime(m.updatedAt)}`}>
            {m.scheduledAt && m.status === 'Queued'
              ? `Starts ${new Date(m.scheduledAt).toLocaleString()}`
              : m.isTerminal
                ? '—'
                : 'Not yet'}
          </span>
        ),
    },
    {
      id: 'actions',
      header: 'Actions',
      className: 'w-[1%]',
      cell: (m) => {
        const held = isHeldMigration(m)
        const canCancel = (!m.isTerminal && m.status !== 'AwaitingApproval') || held
        return (
          <div className="flex items-center gap-2">
            {held && mayStart && (
              <Button className="h-8 min-w-20 px-3" onClick={() => void start(m.id)} data-testid="migration-start">
                Start
              </Button>
            )}
            {m.sourceKind === 'azureFiles' && m.planHash && (
              <Button
                variant={m.status === 'AwaitingApproval' ? 'default' : 'outline'}
                className={cn('h-8 min-w-24 px-3', m.status !== 'AwaitingApproval' && 'bg-card')}
                onClick={() => setReviewing(m.id)}
              >
                {m.status === 'AwaitingApproval' ? 'Review plan' : 'Plan'}
              </Button>
            )}
            <Button variant="outline" className="h-8 min-w-20 bg-card px-3" onClick={() => setViewing(m.id)}>
              Details
            </Button>
            {canCancel &&
              (cancelling.has(m.id) ? (
                <span className="min-w-20 px-1 text-xs text-muted-foreground">Cancelling…</span>
              ) : (
                <Button variant="outline" className="h-8 min-w-20 bg-card px-3" onClick={() => cancel(m.id)}>
                  Cancel
                </Button>
              ))}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={`More actions for ${m.displayName}`}
                    className="bg-card text-muted-foreground"
                  />
                }
              >
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={() => void navigator.clipboard?.writeText(m.id)}>
                  <Copy />
                  Copy migration ID
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )
      },
    },
  ]

  const chips: { id: Tab; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'running', label: 'Running' },
    // Only when something is waiting: it is a status to act on, not a category to browse.
    ...(counts.awaiting > 0 ? [{ id: 'awaiting' as const, label: 'Awaiting approval' }] : []),
    { id: 'succeeded', label: 'Succeeded' },
    { id: 'failed', label: 'Failed' },
    { id: 'cancelled', label: 'Cancelled' },
    { id: 'queued', label: 'Queued' },
  ]

  function exportRows() {
    downloadCsv(
      'migration-history.csv',
      ['Migration', 'ID', 'Source', 'Destination', 'Status', 'Files total', 'Files copied', 'Files skipped', 'Files failed', 'Bytes copied', 'Requested by', 'Created', 'Started', 'Finished'],
      rows.map((m) => [
        m.displayName,
        m.id,
        describeSource(m),
        describeDestination(m, workspaceNames),
        m.status,
        m.filesTotal,
        m.filesCopied,
        m.filesSkipped,
        m.filesFailed,
        m.bytesCopied,
        m.requestedBy,
        m.createdAt,
        m.startedAt,
        m.finishedAt,
      ]),
    )
  }

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <ListPageHeader
        icon={History}
        title="Migration History"
        description="Every migration, newest first, with its status as reported by the migration engine."
        actions={
          <>
            <Button variant="outline" size="lg" className="bg-card px-3.5 shadow-xs" onClick={refresh}>
              <RefreshCcw className={cn('text-primary', loading && 'animate-spin')} aria-hidden />
              Refresh
            </Button>
            <Button size="lg" className="px-4" onClick={onNewMigration} disabled={!isApiConfigured}>
              <Plus aria-hidden />
              New migration
            </Button>
          </>
        }
      />

      {!isApiConfigured && (
        <Alert>
          <TriangleAlert aria-hidden />
          <AlertDescription>
            No API is configured, so migrations can&apos;t be shown here.
          </AlertDescription>
        </Alert>
      )}

      <MigrationDemonstrationNotice />

      {banner && (
        <Alert variant="destructive" role="alert">
          <TriangleAlert aria-hidden />
          <AlertDescription>{banner}</AlertDescription>
        </Alert>
      )}

      {startedJob && (
        <Alert data-testid="migration-started">
          <CircleCheck aria-hidden />
          <AlertTitle>Migration started</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2">
            <span>
              <span className="font-medium text-foreground">{startedJob.displayName}</span> is with the
              migration engine. Its status updates here on its own.
            </span>
            <MigrationStatusBadge status={startedJob.status} />
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" aria-label="Filter migrations by status">
          {chips.map((c) => {
            const active = tab === c.id
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(c.id)}
                className={cn(
                  'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                    : 'border-border/80 bg-card text-foreground/85 hover:bg-muted/50',
                )}
              >
                {c.id === 'all' ? (
                  <LayoutList className="size-4" aria-hidden />
                ) : (
                  <span className={cn('size-2 rounded-full', chipDot[c.id])} aria-hidden />
                )}
                {c.label} ({counts[c.id]})
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-2">
          <ListSearch value={query} onChange={setQuery} label="Search migrations" placeholder="Search migrations…" />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Filter and export${kinds.size > 0 ? ` (${kinds.size} filter)` : ''}`}
                  className={cn('size-9 bg-card shadow-xs', kinds.size > 0 && 'border-primary/45 text-primary')}
                />
              }
            >
              <SlidersHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Source</DropdownMenuLabel>
                {(Object.keys(kindView) as MigrationLocationKind[]).map((k) => (
                  <DropdownMenuCheckboxItem
                    key={k}
                    checked={kinds.has(k)}
                    onCheckedChange={() =>
                      setKinds((prev) => {
                        const next = new Set(prev)
                        if (!next.delete(k)) next.add(k)
                        return next
                      })
                    }
                  >
                    {kindView[k].label}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={rows.length === 0} onClick={exportRows}>
                <Download />
                Export as CSV
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs">
        <DataTable
          ariaLabel="Migrations"
          columns={columns}
          rows={rows}
          rowKey={(m) => m.id}
          loading={showSkeleton}
          rowTestId="migration-row"
          alwaysShowCount
          countNoun="migrations"
          rowProps={(m) => ({
            'data-migration-id': m.id,
            'data-highlighted': m.id === highlightId || undefined,
            className: cn(m.id === highlightId && 'bg-primary/5 hover:bg-primary/10'),
          })}
          empty={
            sorted.length === 0 ? 'No migrations yet.' : 'No migrations match.'
          }
        />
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

      {viewedJob && (
        <MigrationDetailsSheet
          job={viewedJob}
          workspaceNames={workspaceNames}
          open
          onOpenChange={(next) => !next && setViewing(null)}
        />
      )}
    </div>
  )
}

/** Where a job reads from or writes to, as a kind and a name. */
function endpoint(job: MigrationJob, side: 'source' | 'destination', workspaceNames: Map<string, string>) {
  const kind = side === 'source' ? job.sourceKind : job.destinationKind
  let name: string | null
  if (kind === 'azureFiles') {
    name = (side === 'source' ? job.sourceLocation : job.destinationLocation)?.share ?? null
  } else if (side === 'source') {
    name = job.sourceSiteUrl.replace(/\/+$/, '').split('/').pop() || null
  } else {
    name = (job.destinationWorkspaceId && workspaceNames.get(job.destinationWorkspaceId)) || job.destinationWorkspaceId
  }
  return { view: kindView[kind], name }
}

function Endpoint({ view, name }: ReturnType<typeof endpoint>) {
  const Mark = view.mark
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Mark className="size-5 shrink-0" aria-hidden /> {/* design-ok: location mark */}
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="max-w-[11rem] truncate text-sm font-medium text-foreground" title={name ?? view.label}>
          {name ?? view.label}
        </span>
        {name && <span className="text-[11px] text-muted-foreground">{view.label}</span>}
      </span>
    </span>
  )
}

/** Source → destination; the full paths are in the tooltip and in Details. */
function Route({ job, workspaceNames }: { job: MigrationJob; workspaceNames: Map<string, string> }) {
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3"
      title={`${describeSource(job)} → ${describeDestination(job, workspaceNames)}`}
    >
      <Endpoint {...endpoint(job, 'source', workspaceNames)} />
      <ArrowRight className="size-4 shrink-0 text-foreground/70" aria-hidden />
      <Endpoint {...endpoint(job, 'destination', workspaceNames)} />
    </div>
  )
}

/**
 * The status column: the badge only, so the table stays scannable. When the
 * service reported an error or failed files for this row, the badge becomes a
 * toggle that expands exactly that information underneath it.
 */
function StatusCell({
  job,
  expanded,
  onToggle,
}: {
  job: MigrationJob
  expanded: boolean
  onToggle: () => void
}) {
  const hasDetails = Boolean(job.error) || job.failures.length > 0
  if (!hasDetails) return <MigrationStatusBadge status={job.status} />

  const panelId = `migration-error-${job.id}`
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="inline-flex w-fit items-center gap-1 rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <MigrationStatusBadge status={job.status} />
        <span className="sr-only">{expanded ? 'Hide error' : 'Show error'}</span>
        {expanded ? <ChevronUp aria-hidden className="size-3.5" /> : <ChevronDown aria-hidden className="size-3.5" />}
      </button>
      {expanded && (
        <div
          id={panelId}
          className="flex max-w-[18rem] flex-col gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-xs whitespace-normal"
        >
          {job.error && (
            <div className="flex flex-col gap-0.5">
              <span className="font-medium text-foreground">Error details</span>
              <p className="break-words text-destructive">{displayText(job.error)}</p>
            </div>
          )}
          {job.failures.length > 0 && (
            <div className="flex flex-col gap-0.5">
              <span className="font-medium text-foreground">Failed files ({job.failures.length})</span>
              <ul className="flex flex-col gap-0.5 text-muted-foreground">
                {job.failures.map((f) => (
                  <li key={f.path} className="break-words">
                    {f.path}
                    {f.detail && <span className="text-muted-foreground/80"> · {displayText(f.detail)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
