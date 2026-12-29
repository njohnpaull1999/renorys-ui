'use client'

import { useCallback, useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, Clock, Loader2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ApiError, listSiteRestores } from '@/lib/api/client'
import type { SiteRestore } from '@/lib/api/types'
import { Skeleton } from '@/components/ui/skeleton'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { SimulatedArchiveNote } from '@/components/shared/archive-demonstration'
import { useArchiveMode } from '@/components/shared/workspace-archive'

/**
 * Restore jobs (docs/specs/m365-site-restore, SR3), shared by Polaris Modern
 * and Classic: every restore of an archived site in workspaces you have a role
 * in — who, when, from which state, how long it should take, and where it is.
 * Restores are started with Reactivate (Manage Workspace, Archived items).
 */

const POLL_MS = 30_000

function when(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function StateBadge({ restore }: { restore: SiteRestore }) {
  if (restore.state === 'Restored') {
    return (
      <span className="inline-flex items-center gap-1.5 text-success">
        <CircleCheck className="size-4" aria-hidden />
        Restored
      </span>
    )
  }
  if (restore.state === 'Failed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-destructive" title={restore.error ?? undefined}>
        <CircleAlert className="size-4" aria-hidden />
        Failed
      </span>
    )
  }
  return (
    <span className={cn('inline-flex items-center gap-1.5', restore.overdue ? 'text-warning' : 'text-primary')}>
      {restore.overdue ? <Clock className="size-4" aria-hidden /> : <Loader2 className="size-4 animate-spin" aria-hidden />}
      {restore.overdue ? 'Taking longer than expected' : 'Reactivating'}
    </span>
  )
}

export function RestoreJobsList({ onShowArchived }: { onShowArchived?: () => void }) {
  const openWorkspace = useOpenWorkspace()
  const [openOnly, setOpenOnly] = useState(false)
  const [restores, setRestores] = useState<SiteRestore[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const demo = useArchiveMode() === 'demo'

  const load = useCallback(
    (signal?: AbortSignal) =>
      listSiteRestores(openOnly, signal)
        .then((r) => {
          setRestores(r)
          setError(null)
        })
        .catch((c) => {
          if (signal?.aborted) return
          setError(c instanceof ApiError ? c.message : "Couldn't load restore jobs.")
        }),
    [openOnly],
  )

  useEffect(() => {
    const controller = new AbortController()
    setRestores(null)
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  // Follow restores in progress until they finish.
  const inProgress = restores?.some((r) => r.state === 'Reactivating') ?? false
  useEffect(() => {
    if (!inProgress) return
    const timer = setInterval(() => load(), POLL_MS)
    return () => clearInterval(timer)
  }, [inProgress, load])

  return (
    <div className="flex flex-col gap-3" data-testid="restore-jobs">
      <div role="radiogroup" aria-label="Which restores" className="flex gap-1 self-start rounded-lg border border-border bg-card p-0.5">
        {(
          [
            [false, 'All'],
            [true, 'In progress'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={openOnly === value}
            onClick={() => setOpenOnly(value)}
            className={cn(
              'rounded-md px-3 py-1 text-sm font-medium transition-colors',
              openOnly === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {demo && <SimulatedArchiveNote what="Reactivations shown here are simulated." testId="restore-jobs-simulated" />}
      {error && (
        <p role="alert" className="flex gap-2 rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      {!restores && !error && <Skeleton className="h-24 w-full" />}
      {restores && restores.length === 0 && (
        <div className="rounded-xl border border-border/70 bg-card px-5 py-8 text-center text-sm text-muted-foreground">
          {openOnly ? 'No restores in progress.' : 'No archived sites have been restored yet.'}{' '}
          {onShowArchived && (
            <>
              Reactivate one from{' '}
              <button type="button" onClick={onShowArchived} className="font-medium text-primary hover:underline">
                Archived items
              </button>
              .
            </>
          )}
        </div>
      )}
      {restores && restores.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Workspace</th>
                <th className="px-3 py-2 font-medium">State</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Started</th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">Expected</th>
                <th className="px-4 py-2 font-medium">Completed</th>
              </tr>
            </thead>
            <tbody>
              {restores.map((r) => (
                <tr key={r.id} className="border-t border-border/70 align-top" data-testid="restore-row">
                  <td className="max-w-xs px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => openWorkspace(r.workspaceId)}
                      className="block truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {r.workspaceName}
                    </button>
                    <span className="block truncate text-xs text-muted-foreground">
                      {r.startedBy ? `by ${r.startedBy}` : 'Outside RENORYS'} · from {r.fromState.toLowerCase()}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <StateBadge restore={r} />
                    {r.state === 'Failed' && r.error && <span className="block text-xs text-muted-foreground">{r.error}</span>}
                  </td>
                  <td className="hidden px-3 py-2.5 tabular-nums md:table-cell">{when(r.startedAt)}</td>
                  <td className="hidden px-3 py-2.5 lg:table-cell">{r.expected}</td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {r.completedAt ? (
                      <>
                        {when(r.completedAt)}
                        {r.duration && <span className="block text-xs text-muted-foreground">took {r.duration}</span>}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
