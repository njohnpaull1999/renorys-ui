import { cn } from '@/lib/utils'
import type { Sensitivity, WorkspaceStatus } from '@/lib/view-models'

const dotBase = 'size-1.5 rounded-full'

const statusStyles: Record<
  WorkspaceStatus,
  { wrap: string; dot: string }
> = {
  Active: {
    wrap: 'border-success-muted bg-success-muted/60 text-success-foreground',
    dot: 'bg-success',
  },
  'Awaiting Approval': {
    wrap: 'border-brand-muted bg-brand-muted/70 text-primary',
    dot: 'bg-primary',
  },
  'Certification Due': {
    wrap: 'border-warning-muted bg-warning-muted/70 text-warning-foreground',
    dot: 'bg-warning',
  },
  'Policy Violation': {
    wrap: 'border-destructive/20 bg-destructive/10 text-destructive',
    dot: 'bg-destructive',
  },
  'Migration In Progress': {
    wrap: 'border-teal-muted bg-teal-muted/70 text-teal-foreground',
    dot: 'bg-teal',
  },
}

// The service types these fields as plain strings, so a value added
// server-side can reach the browser before the frontend knows about it. An
// unknown status must render in a neutral style, not throw on a missing
// lookup and unmount the dashboard.
const unknownStatus = {
  wrap: 'border-border bg-muted text-muted-foreground',
  dot: 'bg-muted-foreground',
}

export function StatusBadge({ status }: { status: WorkspaceStatus }) {
  const s = statusStyles[status] ?? unknownStatus
  return (
    <span
      className={cn(
        'inline-flex h-6 w-fit items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap',
        s.wrap,
      )}
    >
      <span className={cn(dotBase, s.dot)} aria-hidden />
      {status}
    </span>
  )
}

const sensitivityStyles: Record<Sensitivity, string> = {
  Internal: 'border-border bg-muted text-muted-foreground',
  Confidential: 'border-warning-muted bg-warning-muted/50 text-warning-foreground',
  'Strictly Confidential':
    'border-destructive/20 bg-destructive/10 text-destructive',
}

export function SensitivityBadge({
  sensitivity,
}: {
  sensitivity: Sensitivity
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 w-fit items-center gap-1.5 rounded-md border px-2 text-xs font-medium whitespace-nowrap',
        sensitivityStyles[sensitivity] ??
          'border-border bg-muted text-muted-foreground',
      )}
    >
      {sensitivity === 'Strictly Confidential' && (
        <span className="size-1.5 rounded-full bg-destructive" aria-hidden />
      )}
      {sensitivity}
    </span>
  )
}
