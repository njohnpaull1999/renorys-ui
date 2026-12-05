/**
 * Adapters from the API wire shapes to the view models the dashboard
 * components already render.
 *
 * The components' prop types are good ones, so the API is adapted to them
 * rather than the other way round — the wire format can change shape without
 * every component changing with it.
 */

import type {
  ActivityItem,
  GovernanceMetric,
  PendingAction,
  Role,
  Sensitivity,
  Workspace,
  WorkspaceStatus,
  WorkspaceType,
} from '@/lib/view-models'
import type {
  ApiWorkspace,
  AuditEvent,
  Metric,
  PendingActionCard,
} from '@/lib/api/types'
import { displayText } from '@/lib/branding'

export function toWorkspace(api: ApiWorkspace): Workspace {
  return {
    id: api.id,
    code: api.divisionCode,
    name: api.name,
    type: api.type as WorkspaceType,
    division: api.division,
    divisionCode: api.divisionCode,
    sensitivity: api.sensitivity as Sensitivity,
    role: api.role as Role,
    status: api.status as WorkspaceStatus,
    certificationDue: api.certificationDue,
    controlGaps: api.controlGaps ?? [],
    siteUrl: api.siteUrl,
    createdAt: api.createdAt,
    owners: api.owners ?? [],
    lastActivityAt: api.lastActivityAt ?? null,
    isFavourite: api.isFavourite ?? false,
    archive: api.archive ?? null,
    archiveCandidate: api.archiveCandidate ?? false,
    needsAttention: api.needsAttention,
    deletedAt: api.deletedAt ?? null,
    restorableUntil: api.restorableUntil ?? null,
    personalData: api.personalData ?? null,
  }
}

export function toMetric(api: Metric): GovernanceMetric {
  return {
    id: api.id,
    label: api.label,
    value: api.value,
    hint: api.hint,
    tone: api.tone as GovernanceMetric['tone'],
  }
}

export function toPendingAction(api: PendingActionCard): PendingAction {
  return {
    id: api.id,
    kind: api.kind,
    title: api.title,
    count: api.count,
    description: api.description,
    emphasis: api.emphasis,
  }
}

/**
 * Classify an audit event for the timeline's icon and colour.
 *
 * The service records the action as human-readable prose rather than a closed
 * enum, so the kind is inferred here. Anything unrecognised falls back to
 * `reviewed`, which is visually neutral — an unknown event should still appear
 * in the timeline rather than break it.
 */
function classify(action: string): ActivityItem['kind'] {
  const text = action.toLowerCase()
  if (text.includes('flagged') || text.includes('violation')) return 'violation'
  if (text.includes('approved')) return 'approved'
  if (text.includes('created')) return 'created'
  if (text.includes('migrat')) return 'migration'
  if (text.includes('archiv')) return 'archived'
  if (text.includes('failed')) return 'violation'
  return 'reviewed'
}

/** Compact relative time, matching how the seed data reads. */
export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const seconds = Math.round((Date.now() - then) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return new Date(then).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function toActivityItem(api: AuditEvent): ActivityItem {
  return {
    id: api.id,
    kind: classify(api.action),
    // Display text only; `target` is an object name and is shown as it is.
    actor: displayText(api.actor),
    action: displayText(api.action),
    target: api.target,
    meta: displayText(api.detail),
    time: relativeTime(api.occurredAt),
  }
}
