'use client'

import { useCallback, useMemo, useState } from 'react'
import { ArrowLeftRight, Loader2, RefreshCcw, TriangleAlert, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useSectionData } from '@/hooks/use-section-data'
import {
  cancelMigration,
  createMigration,
  listMigrations,
  listWorkspaces,
} from '@/lib/api/client'
import { ApiError, isApiConfigured } from '@/lib/api/client'
import type { MigrationJob, MigrationStatus } from '@/lib/api/types'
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
 * Migration jobs: site-to-site migrations run by the hourly cron dispatcher
 * against a temporary VM (see `services/api/app/api/routes/admin_migrations.py`).
 *
 * This panel only ever writes a `Queued` row — everything after that (VM
 * provisioning, the actual SPMT run, completion) happens server-side on its
 * own schedule. That's why there's no "run now" button: the honest affordance
 * for a background dispatcher is "refresh and see where it got to", not a
 * button that implies the browser is doing the work.
 */

const statusStyles: Record<MigrationStatus, { wrap: string; dot: string }> = {
  Queued: {
    wrap: 'border-border bg-muted text-muted-foreground',
    dot: 'bg-muted-foreground',
  },
  'Provisioning VM': {
    wrap: 'border-brand-muted bg-brand-muted/70 text-primary',
    dot: 'bg-primary',
  },
  Running: {
    wrap: 'border-teal-muted bg-teal-muted/70 text-teal-foreground',
    dot: 'bg-teal',
  },
  Succeeded: {
    wrap: 'border-success-muted bg-success-muted/60 text-success-foreground',
    dot: 'bg-success',
  },
  Failed: {
    wrap: 'border-destructive/20 bg-destructive/10 text-destructive',
    dot: 'bg-destructive',
  },
  Cancelled: {
    wrap: 'border-border bg-muted text-muted-foreground',
    dot: 'bg-muted-foreground',
  },
}

function MigrationStatusBadge({ status }: { status: MigrationStatus }) {
  const s = statusStyles[status] ?? statusStyles.Queued
  return (
    <span
      className={cn(
        'inline-flex h-6 w-fit items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap',
        s.wrap,
      )}
    >
      <span className={cn('size-1.5 rounded-full', s.dot)} aria-hidden />
      {status}
    </span>
  )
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

const identity = <T,>(x: T) => x

function CreateMigrationForm({
  onCreated,
  onError,
}: {
  onCreated: () => void
  onError: (message: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [sourceSiteUrl, setSourceSiteUrl] = useState('')
  const [destinationWorkspaceId, setDestinationWorkspaceId] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const { items: workspaces, loading: workspacesLoading } = useSectionData(
    listWorkspaces,
    identity,
    undefined,
  )

  const canSubmit =
    displayName.trim().length > 0 &&
    sourceSiteUrl.trim().length > 0 &&
    destinationWorkspaceId.length > 0 &&
    !submitting

  const reset = useCallback(() => {
    setDisplayName('')
    setSourceSiteUrl('')
    setDestinationWorkspaceId('')
  }, [])

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!canSubmit) return
      setSubmitting(true)
      onError(null)
      try {
        await createMigration({
          displayName: displayName.trim(),
          sourceSiteUrl: sourceSiteUrl.trim(),
          destinationWorkspaceId,
          preserveAccessGroups: true,
        })
        reset()
        setOpen(false)
        onCreated()
      } catch (cause) {
        onError(
          cause instanceof ApiError
            ? cause.message
            : 'Could not queue the migration.',
        )
      } finally {
        setSubmitting(false)
      }
    },
    [canSubmit, displayName, sourceSiteUrl, destinationWorkspaceId, onCreated, onError, reset],
  )

  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} disabled={!isApiConfigured}>
        <ArrowLeftRight className="mr-1.5 size-3.5" />
        Queue migration
      </Button>
    )
  }

  return (
    <form
      onSubmit={submit}
      className="flex w-full flex-col gap-3 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">
          Queue a site migration
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => {
            setOpen(false)
            reset()
          }}
        >
          <X className="size-3.5" />
        </Button>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">
          Display name
        </label>
        <Input
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="e.g. Northwind SharePoint cutover"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">
          Source site URL
        </label>
        <Input
          value={sourceSiteUrl}
          onChange={(e) => setSourceSiteUrl(e.target.value)}
          placeholder="https://contoso.sharepoint.com/sites/legacy-site"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">
          Destination workspace
        </label>
        <select
          value={destinationWorkspaceId}
          onChange={(e) => setDestinationWorkspaceId(e.target.value)}
          disabled={workspacesLoading}
          className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"
        >
          <option value="">
            {workspacesLoading ? 'Loading workspaces…' : 'Select a workspace'}
          </option>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.displayName} ({w.divisionCode})
            </option>
          ))}
        </select>
        <p className="text-[0.7rem] text-muted-foreground">
          Access groups are carried over from this workspace by default —
          nothing is typed in for owners/members.
        </p>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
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
          Queue migration
        </Button>
      </div>
    </form>
  )
}

export function MigrationsPanel() {
  const [banner, setBanner] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const { items, loading, refresh } = useSectionData(
    // `listMigrations` takes an optional status filter before the abort
    // signal; `useSectionData` always calls its fetcher with just the signal,
    // so that has to be adapted here rather than passing `listMigrations`
    // directly — doing so silently turned the signal into the status filter
    // and hid every job the panel was supposed to show.
    (signal?: AbortSignal) => listMigrations(undefined, signal),
    identity,
    setBanner,
  )

  const sorted = useMemo(
    () =>
      [...items].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [items],
  )

  const cancel = useCallback(
    async (id: string) => {
      setCancellingId(id)
      setBanner(null)
      try {
        await cancelMigration(id)
        refresh()
      } catch (cause) {
        setBanner(
          cause instanceof ApiError
            ? cause.message
            : 'Could not cancel the migration.',
        )
      } finally {
        setCancellingId(null)
      }
    },
    [refresh],
  )

  return (
    <div className="flex flex-col gap-6 px-6 py-6">
      <SectionHeader
        title="Migrations"
        description="Site-to-site migrations, dispatched hourly by the background cron worker."
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh}>
              <RefreshCcw className="mr-1.5 size-3.5" />
              Refresh
            </Button>
          </div>
        }
      />

      {!isApiConfigured && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          <TriangleAlert className="size-4 shrink-0" />
          No API is configured, so migrations can't be queued or shown here.
        </div>
      )}

      {banner && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {banner}
        </div>
      )}

      <CreateMigrationForm onCreated={refresh} onError={setBanner} />

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Migration</TableHead>
              <TableHead className="hidden md:table-cell">Source</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">VM</TableHead>
              <TableHead className="hidden lg:table-cell">Updated</TableHead>
              <TableHead className="w-24 pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading &&
              [0, 1, 2].map((i) => (
                <TableRow key={`skeleton-${i}`}>
                  <TableCell colSpan={6} className="px-4">
                    <Skeleton className="h-9 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {!loading && sorted.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="px-4 py-8 text-center text-sm text-muted-foreground"
                >
                  No migrations queued yet.
                </TableCell>
              </TableRow>
            )}
            {sorted.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="pl-4">
                  <div className="flex flex-col">
                    <span className="text-sm font-medium text-foreground">
                      {m.displayName}
                    </span>
                    <span className="font-mono text-[0.7rem] text-muted-foreground">
                      {m.id}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="hidden max-w-[16rem] truncate md:table-cell text-sm text-muted-foreground">
                  {m.sourceSiteUrl}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <MigrationStatusBadge status={m.status} />
                    {m.status === 'Failed' && m.error && (
                      <span className="max-w-[14rem] truncate text-[0.7rem] text-destructive">
                        {m.error}
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="hidden lg:table-cell font-mono text-xs text-muted-foreground">
                  {m.vmName ?? '—'}
                </TableCell>
                <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">
                  {relativeTime(m.updatedAt)}
                </TableCell>
                <TableCell className="pr-4 text-right">
                  {m.status === 'Queued' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => cancel(m.id)}
                      disabled={cancellingId === m.id}
                    >
                      {cancellingId === m.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        'Cancel'
                      )}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
