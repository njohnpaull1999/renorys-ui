/**
 * Wire types for the Polaris governance API.
 *
 * These mirror the Pydantic schemas in `services/api/app/api/schemas.py`. The
 * service serialises camelCase deliberately so these types need no mapping
 * layer — a field added there is a field added here, with the same name.
 *
 * Kept separate from `lib/view-models.ts`: those are what components render,
 * mapped from these by `lib/api/adapters.ts`. The wire format can then change
 * shape without every component changing with it.
 */

export type WorkspaceType =
  | 'SharePoint Site'
  | 'Microsoft Team'
  | 'External Collaboration'
  | 'GADD Deal Site'
  | 'Five Arrows Deal Site'

export type Sensitivity = 'Internal' | 'Confidential' | 'Strictly Confidential'

export type ExternalSharing = 'Disabled' | 'Approved Domains' | 'Any Guest'

export type RequestStatus =
  | 'Draft'
  | 'Policy Blocked'
  | 'Awaiting Approval'
  | 'Provisioning'
  | 'Completed'
  | 'Failed'
  | 'Rejected'

export type StepStatus =
  | 'Pending'
  | 'Running'
  | 'Succeeded'
  | 'Failed'
  | 'Skipped'

export type PolicySeverity = 'Blocking' | 'Warning' | 'Info'

/** The slots the conversation collects. Everything but the type is optional so
 *  a partially-filled request can be previewed and policy-checked mid-flow. */
export interface WorkspaceRequestBody {
  workspaceType: WorkspaceType
  name?: string | null
  divisionCode?: string | null
  sensitivity?: Sensitivity | null
  primaryOwner?: string | null
  secondaryOwner?: string | null
  externalSharing?: ExternalSharing | null
  guestDomains?: string[]
  dealCode?: string | null
  templateId?: string | null
  justification?: string | null
}

export interface PolicyFinding {
  ruleId: string
  severity: PolicySeverity
  title: string
  detail: string
  passed: boolean
}

export interface PolicyEvaluation {
  passed: boolean
  findings: PolicyFinding[]
  blockingCount: number
  warningCount: number
  evaluatedAt: string
}

export interface NamePreview {
  displayName: string
  siteUrl: string | null
  ownersGroup: string | null
  membersGroup: string | null
  complete: boolean
}

export interface ProvisioningStep {
  key: string
  label: string
  status: StepStatus
  detail: string | null
  startedAt: string | null
  finishedAt: string | null
}

export interface ProvisioningRequest {
  id: string
  displayName: string
  workspaceType: WorkspaceType
  status: RequestStatus
  progress: number
  steps: ProvisioningStep[]
  evaluation: PolicyEvaluation | null
  workspaceId: string | null
  error: string | null
  requestedBy: string | null
  approver: string | null
  createdAt: string
  updatedAt: string
}

export interface ControlGapCard {
  stepKey: string
  label: string
  reason: string
  remedy: string
}

export interface ApiWorkspace {
  id: string
  displayName: string
  name: string
  type: WorkspaceType
  division: string
  divisionCode: string
  sensitivity: Sensitivity
  status: string
  role: string
  siteUrl: string | null
  owners: string[]
  externalSharing: ExternalSharing
  templateId: string | null
  dealCode: string | null
  certificationDue: string | null
  createdAt: string
  controlGaps: ControlGapCard[]
}

/** Drives the conversation's options: which sensitivities a type permits, what
 *  it requires, and the step plan it will run. */
export interface WorkspaceTypeSpec {
  type: WorkspaceType
  description: string
  containerKind: string
  templateId: string
  templateName: string
  allowedSensitivities: Sensitivity[]
  defaultSensitivity: Sensitivity
  allowedExternalSharing: ExternalSharing[]
  defaultExternalSharing: ExternalSharing
  requiresSecondaryOwner: boolean
  requiresApproval: boolean
  requiresDealCode: boolean
  requiresJustification: boolean
  lockedDivisionCode: string | null
  retentionYears: number
  certificationIntervalDays: number
  steps: string[]
}

export interface Division {
  name: string
  code: string
}

export interface Principal {
  upn: string
  displayName: string
  id: string | null
  divisionCode: string | null
  /** Division name, resolved by the service. */
  division: string | null
  jobTitle: string | null
}

export interface AuditEvent {
  id: string
  actor: string
  action: string
  target: string
  detail: string
  correlationId: string | null
  occurredAt: string
}

export interface Metric {
  id: string
  label: string
  value: number
  hint: string
  tone: string
}

export interface PendingActionCard {
  id: string
  kind: 'ownership' | 'access-review' | 'certification' | 'violation'
  title: string
  count: number
  description: string
  emphasis: 'neutral' | 'governance' | 'warning' | 'risk'
}

export interface Health {
  status: string
  environment: string
  provisioner: string
  /** 'postgres' when a database is configured, 'memory' otherwise. */
  storage: string
  /** False when a database was configured but could not be used — the case
   *  where the service runs but nothing is being kept. */
  databaseReady: boolean
  /** True only when provisioning will write to a real tenant. */
  graphConfigured: boolean
  /** True when an app registration is configured, whether or not writes are
   *  armed. Absent on deployments older than this field. */
  graphCredentialsPresent?: boolean
  version: string
}

// --- migrations ------------------------------------------------------------

export type MigrationStatus =
  | 'Queued'
  | 'Enumerating'
  | 'Copying'
  | 'Succeeded'
  | 'PartiallySucceeded'
  | 'Failed'
  | 'Cancelled'

export type ConflictBehavior = 'skip' | 'overwrite' | 'rename'

/**
 * What the UI posts to request a migration.
 *
 * The source is any SharePoint library (optionally a folder in it). The
 * destination is always a Polaris-governed workspace — `destinationWorkspaceId`,
 * not a URL — so its site is resolved by the service, never typed in.
 */
export interface MigrationJobBody {
  displayName: string
  sourceSiteUrl: string
  sourceLibrary?: string
  sourceFolder?: string
  destinationWorkspaceId: string
  destinationFolder?: string
  conflictBehavior?: ConflictBehavior
  dryRun?: boolean
  /** Omit to start now. */
  scheduledAt?: string | null
}

export interface MigrationFailure {
  path: string
  detail: string | null
}

export interface MigrationJob {
  id: string
  displayName: string
  sourceSiteUrl: string
  sourceLibrary: string
  sourceFolder: string
  destinationWorkspaceId: string
  destinationFolder: string
  conflictBehavior: ConflictBehavior
  dryRun: boolean
  status: MigrationStatus
  isTerminal: boolean
  scheduledAt: string | null
  startedAt: string | null
  finishedAt: string | null
  filesTotal: number
  filesCopied: number
  filesSkipped: number
  filesFailed: number
  bytesCopied: number
  error: string | null
  message: string | null
  failures: MigrationFailure[]
  requestedBy: string
  createdAt: string
  updatedAt: string
}
