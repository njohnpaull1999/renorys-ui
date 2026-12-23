'use client'
// Polaris Classic: the origin/master version of components/operations/migration-history-page.tsx, kept for the Classic theme.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, CircleCheck, Plus, RefreshCcw, TriangleAlert } from 'lucide-react'

import { ExceptionGroupsCard } from '@/components/classic/operations/exception-groups-card'
import { PlanReviewSheet } from '@/components/classic/operations/plan-review-sheet'
import { MigrationDetailsSheet } from '@/components/classic/operations/migration-details-sheet'
import {
  MigrationStatusBadge,
  POLL_MS,
  Progress,
  identity,
  relativeTime,
} from '@/components/classic/operations/migration-shared'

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
import type { MigrationJob } from '@/lib/api/types'
import { PageHeader } from '@/components/shared/page-header'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { MigrationDemonstrationNotice, SimulatedBadge, useMigrationMode } from '@/components/shared/migration-demonstration'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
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

  // Skeletons only on the first load; a background refresh keeps the rows.
  const showSkeleton = loading && sorted.length === 0

  return (
    <div className="flex flex-col gap-6 px-6 py-6">
      <PageHeader
        title="Migration history"
        description="Every migration, newest first, with its status as reported by the migration engine."
        action={
          <>
            <Button variant="outline" size="sm" onClick={refresh}>
              <RefreshCcw className={cn('mr-1.5 size-4', loading && 'animate-spin')} />
              Refresh
            </Button>
            <Button size="sm" onClick={onNewMigration} disabled={!isApiConfigured}>
              <Plus className="mr-1.5 size-4" />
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

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Migration</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead className="hidden lg:table-cell">Started</TableHead>
              <TableHead className="pr-4 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {showSkeleton &&
              [0, 1, 2].map((i) => (
                <TableRow key={`skeleton-${i}`}>
                  <TableCell colSpan={5} className="px-4">
                    <Skeleton className="h-9 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {!showSkeleton && sorted.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No migrations yet.
                </TableCell>
              </TableRow>
            )}
            {sorted.map((m) => {
              const highlighted = m.id === highlightId
              return (
                <TableRow
                  key={m.id}
                  data-testid="migration-row"
                  data-migration-id={m.id}
                  data-highlighted={highlighted || undefined}
                  className={cn(highlighted && 'bg-primary/5 hover:bg-primary/10')}
                >
                  <TableCell className="max-w-[18rem] min-w-[12rem] pl-4 align-top whitespace-normal">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-foreground">
                        {m.displayName}
                        {simulated && <SimulatedBadge />}
                        {m.dryRun && (
                          <span className="ml-1.5 rounded border border-border px-1 text-xs font-normal whitespace-nowrap text-muted-foreground">
                            dry run
                          </span>
                        )}
                      </span>
                      <span className="truncate text-xs text-muted-foreground" title={routeSummary(m, workspaceNames)}>
                        {routeSummary(m, workspaceNames)}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">{m.id}</span>
                    </div>
                  </TableCell>
                  <TableCell className="align-top">
                    <StatusCell
                      job={m}
                      expanded={expanded.has(m.id)}
                      onToggle={() => toggleExpanded(m.id)}
                    />
                  </TableCell>
                  <TableCell className="min-w-[8rem] align-top whitespace-normal">
                    <Progress job={m} />
                  </TableCell>
                  <TableCell
                    className="hidden align-top text-sm text-muted-foreground lg:table-cell"
                    title={`Last update ${relativeTime(m.updatedAt)}`}
                  >
                    {m.startedAt
                      ? relativeTime(m.startedAt)
                      : m.scheduledAt && m.status === 'Queued'
                      ? `Starts ${new Date(m.scheduledAt).toLocaleString()}`
                      : m.isTerminal
                      ? '—'
                      : 'Not yet'}
                  </TableCell>
                  <TableCell className="pr-4 text-right align-top">
                    <div className="flex flex-col items-end gap-1">
                      {m.sourceKind === 'azureFiles' && m.planHash && (
                        <Button
                          variant={m.status === 'AwaitingApproval' ? 'default' : 'ghost'}
                          size="sm"
                          onClick={() => setReviewing(m.id)}
                        >
                          {m.status === 'AwaitingApproval' ? 'Review plan' : 'Plan'}
                        </Button>
                      )}
                      {isHeldMigration(m) && mayStart && (
                        <Button size="sm" onClick={() => void start(m.id)} data-testid="migration-start">
                          Start
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setViewing(m.id)}>
                        Details
                      </Button>
                      {((!m.isTerminal && m.status !== 'AwaitingApproval') || isHeldMigration(m)) &&
                        (cancelling.has(m.id) ? (
                          <span className="text-xs text-muted-foreground">Cancelling…</span>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => cancel(m.id)}>
                            Cancel
                          </Button>
                        ))}
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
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

/**
 * One short line for the table: what kind of source, and which workspace or
 * share it goes to. The full source and destination paths are in the Details
 * panel, so the table stays narrow and scannable.
 */
function routeSummary(job: MigrationJob, workspaceNames: Map<string, string>): string {
  const from = job.sourceKind === 'azureFiles' ? 'File share' : 'SharePoint'
  const to =
    job.destinationKind === 'azureFiles'
      ? [job.destinationLocation?.account, job.destinationLocation?.share].filter(Boolean).join(' / ') || '—'
      : (job.destinationWorkspaceId && workspaceNames.get(job.destinationWorkspaceId)) ??
        job.destinationWorkspaceId ??
        '—'
  return `${from} → ${to}`
}
