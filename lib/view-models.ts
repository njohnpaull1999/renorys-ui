/**
 * View models the dashboard components render.
 *
 * Types only. These used to live alongside arrays of invented workspaces in
 * `lib/mock-data.ts`; the data is gone because everything on screen now comes
 * from the governance service, and a governance console that can fall back to
 * fabricated records is one that can mislead without anyone noticing.
 *
 * Separate from `lib/api/types.ts`, which describes the wire format. These are
 * what components consume; `lib/api/adapters.ts` maps between the two.
 */

import type { ArchiveInfo } from '@/lib/api/types'

export type Sensitivity = 'Internal' | 'Confidential' | 'Strictly Confidential' | 'External Limited'

export type WorkspaceStatus =
  | 'Active'
  | 'Awaiting Approval'
  | 'Certification Due'
  | 'Policy Violation'
  | 'Migration In Progress'
  /** In Microsoft 365 Archive (archiving, archived or reactivating). */
  | 'Archived'
  /** Its Microsoft 365 group or site was deleted (found by the tenant sync). */
  | 'Deleted'

export type WorkspaceType =
  | 'SharePoint Site'
  | 'Microsoft Team'
  | 'External Collaboration'
  | 'GADD Deal Site'
  | 'Five Arrows Deal Site'
  | 'DMS Workspace'

export type Role = 'Owner' | 'Secondary Owner' | 'Member' | 'Reviewer'

export interface ControlGap {
  stepKey: string
  label: string
  reason: string
  remedy: string  /** Polaris can try this control again itself (Retry). */
  retryable?: boolean
}

export interface Workspace {
  id: string
  code: string
  name: string
  type: WorkspaceType
  division: string
  divisionCode: string
  sensitivity: Sensitivity
  role: Role
  status: WorkspaceStatus
  certificationDue: string | null
  controlGaps: ControlGap[]
  /** The workspace's SharePoint site, once provisioned. */
  siteUrl?: string | null
  createdAt?: string
  /** Owners' UPNs, as the service reports them. */
  owners?: string[]
  /** When a person last changed content on the site; null until read. */
  lastActivityAt?: string | null
  isFavourite?: boolean
  /** Microsoft 365 Archive state and history. */
  archive?: ArchiveInfo | null
  /** Unused long enough to suggest archiving to its owners. */
  archiveCandidate?: boolean
  /** The service's "Needs attention" rule; absent from older services (the status decides then). */
  needsAttention?: boolean
  /** When its Microsoft 365 group was deleted; null while it exists. */
  deletedAt?: string | null
  /** Last day it can be restored from Microsoft 365's recycle bin. */
  restorableUntil?: string | null
  /** "Will the workspace contain PII/GDPR information?"; null when never answered. */
  personalData?: 'Yes' | 'No' | 'Do not know' | null
}

export type PendingActionKind =
  | 'ownership'
  | 'access-review'
  | 'certification'
  | 'violation'
  | 'archive-candidate'

export interface PendingAction {
  id: string
  kind: PendingActionKind
  title: string
  count: number
  description: string
  emphasis: 'neutral' | 'warning' | 'risk' | 'governance'
}

export interface GovernanceMetric {
  id: string
  label: string
  value: number
  hint: string
  tone: 'neutral' | 'governance' | 'warning' | 'risk'
}

export type ActivityKind =
  | 'created'
  | 'approved'
  | 'reviewed'
  | 'violation'
  | 'migration'
  | 'archived'

export interface ActivityItem {
  id: string
  kind: ActivityKind
  actor: string
  action: string
  target: string
  meta: string
  time: string
}
