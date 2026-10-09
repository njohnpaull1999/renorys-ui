// Polaris Classic: the origin/master version of components/shared/status-badge.tsx, kept for the Classic theme.
import { Badge } from '@/components/ui/badge'
import { ToneBadge, type Tone } from '@/components/classic/shared/status'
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

/**
 * Purview sensitivity label. Not a status: an outlined label, with the lock
 * for anything above Internal, green text for Internal and grey for Strictly
 * Confidential (the organisation's colour coding).
 */
export function SensitivityBadge({ sensitivity }: { sensitivity: Sensitivity }) {
  const Lock = ConceptIcon.sensitivity
  const restricted = sensitivity !== 'Internal'
  return (
    <Badge
      variant="outline"
      className={cn(
        'h-6 gap-1 rounded-md bg-card px-2',
        sensitivity === 'Strictly Confidential'
          ? 'text-muted-foreground'
          : sensitivity === 'Internal'
            ? 'text-success'
            : 'text-foreground',
      )}
    >
      {restricted && <Lock data-icon="inline-start" aria-hidden />}
      {sensitivity}
    </Badge>
  )
}
