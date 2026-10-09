'use client'

import { useId } from 'react'
import type * as React from 'react'
import type { LucideIcon } from 'lucide-react'
import { ArrowDown, ArrowRight, Ban, CircleAlert, CircleCheck, CircleX, Clock3, Loader2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Progress as ProgressBar } from '@/components/ui/progress'
import type { Tone } from '@/components/shared/status'
import type { FileShareLocation, MigrationJob, MigrationStatus } from '@/lib/api/types'
import { displayText } from '@/lib/branding'

/**
 * Pieces shared by the New migration and Migration history pages: status and
 * progress rendering, formatting, and the Source → Destination layout.
 */

/** How often to refresh while any migration is still running. */
export const POLL_MS = 5_000

export const statusView: Record<MigrationStatus, { tone: Tone; label: string }> = {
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

export function describeLocation(location: FileShareLocation | null): string {
  if (!location) return '—'
  return [location.account, location.share, location.path].filter(Boolean).join(' / ')
}

/** Where a job copies from, as one line. */
export function describeSource(job: MigrationJob): string {
  if (job.sourceKind === 'azureFiles') return describeLocation(job.sourceLocation)
  const where = [job.sourceSiteUrl.replace(/^https:\/\//, ''), job.sourceLibrary, job.sourceFolder]
    .filter(Boolean)
    .join(' / ')
  // Picked items: name one, count the rest.
  const items = job.sourceItems ?? []
  if (items.length === 0) return where
  return `${where} · ${items[0]}${items.length > 1 ? ` + ${items.length - 1} more` : ''}`
}

/** Where a job copies to, as one line; workspace ids resolve to names. */
export function describeDestination(job: MigrationJob, workspaceNames: Map<string, string>): string {
  if (job.destinationKind === 'azureFiles') return describeLocation(job.destinationLocation)
  const workspace =
    (job.destinationWorkspaceId && workspaceNames.get(job.destinationWorkspaceId)) ??
    job.destinationWorkspaceId ??
    '—'
  const library = job.destinationLibrary && job.destinationLibrary !== 'Documents' ? job.destinationLibrary : null
  return [workspace, library, job.destinationFolder].filter(Boolean).join(' / ')
}

export function migrationTypeLabel(job: MigrationJob): string {
  if (job.sourceKind === 'azureFiles') {
    return job.destinationKind === 'sharepoint'
      ? 'File share → governed workspace'
      : 'File share → file share'
  }
  return 'SharePoint → governed workspace'
}

const statusPill: Record<Tone, string> = {
  success: 'bg-success-muted text-success',
  warning: 'bg-warning-muted text-warning-foreground',
  danger: 'bg-destructive-muted text-destructive',
  info: 'bg-brand-muted text-primary',
  governance: 'bg-governance-muted text-governance',
  neutral: 'bg-muted text-muted-foreground',
}

/** An icon per status, so the column reads at a glance. */
function statusIcon(status: MigrationStatus): LucideIcon {
  switch (status) {
    case 'Succeeded':
      return CircleCheck
    case 'PartiallySucceeded':
      return CircleAlert
    case 'AwaitingApproval':
    case 'Queued':
      return Clock3
    case 'Failed':
    case 'PolicyBlocked':
      return CircleX
    case 'Cancelled':
      return Ban
    default:
      return Loader2
  }
}

export function MigrationStatusBadge({ status }: { status: MigrationStatus }) {
  const s = statusView[status] ?? statusView.Queued
  const Icon = statusIcon(status)
  return (
    <span
      data-testid="migration-status"
      data-status={status}
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap',
        statusPill[s.tone],
      )}
    >
      <Icon className={cn('size-3.5 shrink-0', Icon === Loader2 && 'animate-spin')} aria-hidden />
      {s.label}
    </span>
  )
}

export function formatBytes(bytes: number): string {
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

export function relativeTime(iso: string | null): string {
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

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString()
}

/** Elapsed time from `startedAt` to `finishedAt`, or to now while running. */
export function formatDuration(job: MigrationJob): string {
  if (!job.startedAt) return '—'
  const start = new Date(job.startedAt).getTime()
  const end = job.finishedAt ? new Date(job.finishedAt).getTime() : Date.now()
  if (Number.isNaN(start) || Number.isNaN(end)) return '—'
  const seconds = Math.max(0, Math.round((end - start) / 1000))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const text = h > 0 ? `${h} h ${m} min` : m > 0 ? `${m} min ${s} s` : `${s} s`
  return job.finishedAt ? text : `${text} so far`
}

/** How long a non-terminal job can go without a status update before the UI
 * calls it out as possibly stuck, rather than silently showing "in
 * progress" forever. The engine normally moves through every stage in
 * seconds; anything past this is worth a user's attention, not proof of a
 * bug (a very large enumeration can legitimately take a few minutes). */
const STALE_AFTER_MS = 5 * 60 * 1000

export function isStale(job: MigrationJob): boolean {
  if (job.isTerminal) return false
  // A job scheduled for later is waiting on purpose, not stuck.
  if (job.scheduledAt && new Date(job.scheduledAt).getTime() > Date.now()) return false
  const updated = new Date(job.updatedAt).getTime()
  if (Number.isNaN(updated)) return false
  return Date.now() - updated > STALE_AFTER_MS
}

export function Progress({ job, labelFirst = false }: { job: MigrationJob; /** Counts above the bar, as in the history table. */ labelFirst?: boolean }) {
  if (job.dryRun && job.isTerminal) {
    return (
      <span className="block max-w-[18rem] whitespace-normal text-xs text-muted-foreground">
        {displayText(job.message) ?? 'Dry run'}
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
    if (!job.isTerminal && isStale(job)) {
      return (
        <span className="block max-w-[18rem] whitespace-normal text-xs text-warning">
          No update in {relativeTime(job.updatedAt)} — this may be stuck. If it doesn&apos;t resolve, try
          cancelling and resubmitting, or contact support.
        </span>
      )
    }
    return (
      <span className="text-xs text-muted-foreground">
        {job.isTerminal ? '—' : 'Waiting for the engine…'}
      </span>
    )
  }
  const done = job.filesCopied + job.filesSkipped + job.filesFailed
  const pct = Math.min(100, Math.round((done / job.filesTotal) * 100))
  return (
    <div
      className={cn('flex min-w-[8rem] gap-1', labelFirst ? 'flex-col-reverse' : 'flex-col')}
      data-testid="migration-progress"
    >
      <ProgressBar
        value={pct}
        aria-label={`${pct}% of files processed`}
        className={cn('gap-0', job.filesFailed > 0 && '[&_[data-slot=progress-indicator]]:bg-warning')}
      />
      <span className="text-xs text-foreground/75">
        {done} / {job.filesTotal} files · {formatBytes(job.bytesCopied)}
        {job.filesSkipped > 0 && ` · ${job.filesSkipped} skipped`}
        {job.filesFailed > 0 && (
          <span className="text-destructive"> · {job.filesFailed} failed</span>
        )}
      </span>
    </div>
  )
}

export const identity = <T,>(x: T) => x

export const selectClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30'

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: React.ReactNode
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

/**
 * Direction colours (docs/design-system.md → Colour): amber for where content
 * comes from, governance teal for the governed destination. They mark the
 * side, never a status, and are used only on the heading, its icon and the
 * leading border.
 */
const sideView = {
  source: { label: 'Source', border: 'border-l-migration-source', text: 'text-migration-source' },
  destination: { label: 'Destination', border: 'border-l-teal', text: 'text-teal' },
} as const

/** One side of a migration: a headed, accented group of fields or facts. */
export function DirectionSection({
  side,
  icon: Icon,
  kind,
  children,
  className,
}: {
  side: keyof typeof sideView
  /** A lucide concept icon, or a product mark such as `SharePointLogo`. */
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>
  /** What this side is, e.g. "SharePoint Online". */
  kind: string
  children: React.ReactNode
  className?: string
}) {
  const view = sideView[side]
  const headingId = useId()
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      data-side={side}
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-lg border border-l-2 border-border bg-card p-4',
        view.border,
        className,
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={headingId} className={cn('flex items-center gap-1.5 text-sm font-semibold', view.text)}>
          <Icon className="size-4 self-center" aria-hidden />
          {view.label}
        </h3>
        <span className="truncate text-xs text-muted-foreground">{kind}</span>
      </div>
      {children}
    </div>
  )
}

/** Source and destination side by side, with the direction between them. */
export function DirectionLayout({
  source,
  destination,
  stacked = false,
}: {
  source: React.ReactNode
  destination: React.ReactNode
  /** Always one above the other, for narrow containers such as a sheet. */
  stacked?: boolean
}) {
  return (
    <div
      className={cn(
        'grid items-stretch gap-3',
        !stacked && 'lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]',
      )}
    >
      {source}
      {/* The direction, in a small outlined disc so it reads as a step
          between the two sides rather than a stray glyph. */}
      <div className="flex items-center justify-center" aria-hidden>
        <span className="flex size-8 items-center justify-center rounded-full border border-border bg-card text-foreground/70 shadow-xs">
          <ArrowRight className={cn('hidden size-4', !stacked && 'lg:block')} />
          <ArrowDown className={cn('size-4', !stacked && 'lg:hidden')} />
        </span>
      </div>
      {destination}
    </div>
  )
}
