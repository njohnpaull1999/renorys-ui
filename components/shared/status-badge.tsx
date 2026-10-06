import { ShieldCheck } from 'lucide-react'

import { StatusIndicator, ToneBadge, type Tone } from '@/components/shared/status'
import { ConceptIcon } from '@/lib/icons'
import { cn } from '@/lib/utils'
import type { Sensitivity, WorkspaceStatus } from '@/lib/view-models'

const statusTone: Record<WorkspaceStatus, Tone> = {
  Active: 'success',
  'Awaiting Approval': 'info',
  'Certification Due': 'warning',
  'Policy Violation': 'danger',
  'Migration In Progress': 'info',
  Archived: 'neutral',
  Deleted: 'danger',
}

// The service types these fields as plain strings, so a value added
// server-side can reach the browser before the frontend knows about it. An
// unknown status must render neutrally, not throw and unmount the dashboard.
export function StatusBadge({ status }: { status: WorkspaceStatus }) {
  return <ToneBadge tone={statusTone[status] ?? 'neutral'}>{status}</ToneBadge>
}

/** Table form: how each workspace status reads in a dense row. */
const indicatorView: Record<WorkspaceStatus, { tone: Tone; label: string }> = {
  Active: { tone: 'success', label: 'Active' },
  'Awaiting Approval': { tone: 'warning', label: 'Pending approval' },
  'Certification Due': { tone: 'governance', label: 'Certification due' },
  'Policy Violation': { tone: 'danger', label: 'Policy violation' },
  'Migration In Progress': { tone: 'info', label: 'Migration in progress' },
  Archived: { tone: 'neutral', label: 'Archived' },
  Deleted: { tone: 'danger', label: 'Deleted in Microsoft 365' },
}

export function WorkspaceStatusIndicator({
  status,
  pill = false,
}: {
  status: WorkspaceStatus
  pill?: boolean
}) {
  const view = indicatorView[status] ?? { tone: 'neutral' as Tone, label: status }
  return (
    <StatusIndicator tone={view.tone} pill={pill}>
      {view.label}
    </StatusIndicator>
  )
}

/**
 * Purview sensitivity label, as a tinted pill: grey Internal, blue
 * Confidential (shield), amber External Limited (shared with partners), red
 * Strictly Confidential (lock), so the most restrictive label is the one
 * that stands out.
 */
export function SensitivityBadge({
  sensitivity,
  compact = false,
}: {
  sensitivity: Sensitivity
  /** Smaller chip for dense tables. */
  compact?: boolean
}) {
  const Icon = sensitivity === 'Confidential' ? ShieldCheck : ConceptIcon.sensitivity
  const tint =
    sensitivity === 'Strictly Confidential'
      ? 'bg-destructive-muted text-destructive'
      : sensitivity === 'Confidential'
        ? 'bg-brand-muted text-primary'
        : sensitivity === 'External Limited'
          ? 'bg-warning-muted text-warning-foreground'
          : 'bg-muted text-foreground/85'
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold whitespace-nowrap',
        compact && 'h-5 rounded px-1.5 text-[11px]',
        tint,
      )}
    >
      {sensitivity !== 'Internal' && <Icon className="size-3.5 shrink-0" aria-hidden />}
      {sensitivity}
    </span>
  )
}
