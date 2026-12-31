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
  | 'DMS Workspace'

export type Sensitivity = 'Internal' | 'Confidential' | 'Strictly Confidential' | 'External Limited'

export type ExternalSharing = 'Disabled' | 'Approved Domains' | 'Any Guest'

/** Answer to "Will the workspace contain PII/GDPR information?". */
export type PersonalData = 'Yes' | 'No' | 'Do not know'

export type RequestStatus =
  | 'Draft'
  | 'Policy Blocked'
  | 'Awaiting Approval'
  | 'Provisioning'
  | 'Completed'
  | 'Failed'
  | 'Rejected'
  /** A failed request whose Microsoft 365 objects were deleted on purpose. */
  | 'Discarded'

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
  personalData?: PersonalData | null
  /** "Will external guests need access to this workspace?" */
  externalGuestAccess?: boolean | null
  /** "Do you want to make this workspace AI-ready?" */
  aiReady?: boolean | null
  /** "Do you want to enable file archiving for this workspace?" */
  fileArchiving?: boolean | null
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
  /** For the types numbered in sequence, the form of the address until creation gives it a number (…/sites/RS######-U). */
  siteUrlPattern?: string | null
  ownersGroup: string | null
  membersGroup: string | null
  complete: boolean
  /** Why the name can't be used (an existing workspace, an open request, a site in the inventory). */
  conflicts?: string[]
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
  /** Microsoft 365 ids the run has created so far (group_id, site_url, …) —
   *  what a retry reuses and a discard deletes. */
  provisioned: Record<string, string>
  createdAt: string
  updatedAt: string
}

export interface ControlGapCard {
  stepKey: string
  label: string
  reason: string
  remedy: string
  /** Polaris can try this control again itself (Retry). */
  retryable?: boolean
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
  /** Null for workspaces created before the question was asked. */
  personalData?: PersonalData | null
  externalGuestAccess?: boolean | null
  aiReady?: boolean | null
  /** Null for workspaces created before it was asked (archiving stays available). */
  fileArchiving?: boolean | null
  /** "Monthly" when AI-ready; null otherwise. */
  rotCleanup?: string | null
  nextRotAssessment?: string | null
  certificationDue: string | null
  createdAt: string
  controlGaps: ControlGapCard[]
  /** When a person last changed content on the site; null until read. */
  lastActivityAt?: string | null
  /** Whether the signed-in user has starred this workspace. */
  isFavourite?: boolean
  /** Microsoft 365 Archive state; absent from older services. */
  archive?: ArchiveInfo | null
  /** No activity for long enough to suggest archiving (never automatic). */
  archiveCandidate?: boolean
  /** The service's one "Needs attention" rule (certification due, violation or gap, awaiting approval). */
  needsAttention?: boolean
  /** Set while its Microsoft 365 group (or site) is deleted. */
  deletedAt?: string | null
  /** Last day it can be restored from Microsoft 365's recycle bin; null if not known or not restorable. */
  restorableUntil?: string | null
  /** When the tenant sync last checked it against Microsoft 365. */
  lastSyncedAt?: string | null
}

/** Microsoft 365 Archive (docs/specs/m365-archive). */
export type ArchiveState = 'Active' | 'Archiving' | 'Recently archived' | 'Archived' | 'Reactivating'

export interface ArchiveInfo {
  state: ArchiveState
  archivedAt: string | null
  archivedBy: string | null
  reason: string | null
  reactivatedAt: string | null
  reactivatedBy: string | null
  /** Microsoft 365 refuses to archive it again before this. */
  rearchiveAfter: string | null
  suggestionSnoozedUntil: string | null
}

export interface ArchiveEligibility {
  workspaceId: string
  /** False while archiving isn't enabled for this organisation. */
  configured: boolean
  canArchive: boolean
  canReactivate: boolean
  candidate: boolean
  /** Every reason it can't be archived now, in words. */
  blockers: { code: string; message: string }[]
  /** How long reactivation takes from the current state. */
  reactivation: string | null
  archive: ArchiveInfo
  /** Demonstration Mode: simulated; nothing was archived in Microsoft 365. */
  simulated?: boolean
}

/** Drives the conversation's options: which sensitivities a type permits, what
 *  it requires, and the step plan it will run. */
export interface WorkspaceTypeSpec {
  type: WorkspaceType
  description: string
  containerKind: string
  templateId: string
  templateName: string
  /** Labels for a workspace without external guests. */
  allowedSensitivities: Sensitivity[]
  /** The label every workspace with external guest access carries. */
  guestSensitivity: Sensitivity
  /** ROT cleanup cadence an AI-ready workspace takes on. */
  aiReadyRotCleanup: string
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
  /** The label is applied without asking (External Collaboration: External Limited). */
  autoSensitivity?: boolean
  /** False: personal data may not be stored; the PII question isn't asked ("No"). */
  personalDataAllowed?: boolean
  /** Said as soon as the type is chosen. */
  selectionNotice?: string | null
}

export interface Division {
  name: string
  code: string
  /** "Information Technology (IT)": how a division is shown everywhere. */
  label?: string
  /** False for a division Taxonomy has deprecated (only listed with `include: 'all'`). */
  active?: boolean
}

/** "Information Technology (IT)"; the name alone when it is the code. */
export const divisionLabel = (name: string | null | undefined, code: string | null | undefined) =>
  !name ? (code ?? '') : !code || name.toUpperCase() === code.toUpperCase() ? name : `${name} (${code})`

export interface Principal {
  upn: string
  displayName: string
  id: string | null
  divisionCode: string | null
  /** Division name, resolved by the service. */
  division: string | null
  jobTitle: string | null
  /** An external (guest) account: never offered as a Business Owner or Guest Sponsor. */
  guest?: boolean
  /** Entra accountEnabled, when read. */
  enabled?: boolean | null
  /** Why this person can't be nominated as a Business Owner or Guest Sponsor; absent when they can. */
  nominationBlocked?: string | null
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
  /** True when archiving to Microsoft 365 Archive is live (Live Mode). */
  m365ArchiveConfigured?: boolean
  /** The Microsoft 365 Archive mode in effect. Demonstration Mode: Archive & Restore runs on a simulation. */
  m365ArchiveMode?: 'disabled' | 'demo' | 'live'
  /** The Migration mode in effect. Demonstration Mode: migrations run on a simulated engine. */
  migrationMode?: 'disabled' | 'demo' | 'live'
  /** The Blob Archive mode in effect. Demonstration Mode: storage is simulated, SharePoint only read. */
  blobArchiveMode?: 'disabled' | 'demo' | 'live'
  /** True when notifications are also emailed. */
  emailConfigured?: boolean
}

// --- migrations ------------------------------------------------------------

export type MigrationStatus =
  | 'Queued'
  | 'Enumerating'
  | 'Compiling'
  | 'AwaitingApproval'
  | 'Copying'
  | 'Verifying'
  | 'Succeeded'
  | 'PartiallySucceeded'
  | 'Failed'
  | 'Cancelled'
  | 'PolicyBlocked'

export type MigrationLocationKind = 'sharepoint' | 'azureFiles'

/** A directory in an Azure file share. */
export interface FileShareLocation {
  account: string
  share: string
  path: string
}

/**
 * An Azure Files → Azure Files migration. The engine compiles a plan and a
 * loss report before anything moves: blocking losses stop the job, degraded
 * ones wait for a second person when `requireApproval` is set.
 */
export interface FileShareMigrationBody {
  /** Demonstration Mode only: how the simulated migration ends. Ignored for a real migration. */
  demoOutcome?: MigrationDemoOutcome
  displayName: string
  source: FileShareLocation
  /** Another Azure file share, or… */
  destination?: FileShareLocation | null
  /** …a governed workspace's site, into a new folder of its library. */
  destinationWorkspaceId?: string | null
  destinationFolder?: string
  /** SharePoint only: Graph, the Migration API (bulk import), or auto. */
  sharepointWriter?: 'auto' | 'graph' | 'migrationApi'
  conflictBehavior?: ConflictBehavior
  dryRun?: boolean
  requireApproval?: boolean
  scheduledAt?: string | null
}

export interface LossSummary {
  blocking: number
  degraded: number
  info: number
}

export type LossSeverity = 'blocking' | 'degraded' | 'info'

/** One entry of the compiler's loss report (design doc §8.6). */
export interface LossEntry {
  id: string
  itemId: string | null
  path: string | null
  category: string
  code: string
  severity: LossSeverity
  detail: string
  affectedPrincipals: string[]
  decision: string
  remediation: string | null
  count: number | null
}

/** Something verification found at the destination the plan didn't expect. */
export interface VerificationFinding {
  path: string
  code: string
  detail: string
  widening: boolean
}

export interface PlanDecision {
  approved: boolean
  decidedBy: string
  decidedAt: string
  note: string | null
  planHash: string
}

/** An exception group as a plan names it (design doc §8.7). */
export interface PlannedExceptionGroup {
  key: string
  displayName: string
  mailNickname: string
  baseGroup: string
  baseDisplay: string | null
  excluded: string[]
  memberCount: number
  items: number
  /** Set once the engine has created it. */
  objectId?: string | null
}

/** A created exception group and its latest drift check. */
export interface ExceptionGroup {
  key: string
  objectId: string | null
  displayName: string
  mailNickname: string
  baseGroup: string
  baseDisplay: string | null
  excluded: string[]
  memberCount: number
  items: number
  migrationId: string
  createdAt: string
  /** In the group, but out of the base group or now denied: the certifier removes them. */
  shouldRemove: string[]
  /** New base-group members the snapshot lacks (narrower, so safe). */
  missing: string[]
  driftCheckedAt: string | null
  drifted: boolean
}

export interface LossReport {
  migrationId: string
  planHash: string | null
  verdict: 'ready' | 'needsApproval' | 'blocked' | null
  summary: LossSummary | null
  entries: LossEntry[]
  entriesTotal: number
  truncated: boolean
  findings: VerificationFinding[]
  findingsTotal: number
  decision: PlanDecision | null
  exceptionGroups: PlannedExceptionGroup[]
}

export type ConflictBehavior = 'skip' | 'overwrite' | 'rename'

/**
 * What the UI posts to request a migration.
 *
 * The source is any SharePoint library (optionally a folder in it). The
 * destination is always a Polaris-governed workspace — `destinationWorkspaceId`,
 * not a URL — so its site is resolved by the service, never typed in.
 */
/** How a simulated (Demonstration Mode) migration ends. */
export type MigrationDemoOutcome = 'success' | 'approval' | 'partial' | 'failed' | 'blocked'

export interface MigrationJobBody {
  /** Demonstration Mode only: how the simulated migration ends. Ignored for a real migration. */
  demoOutcome?: MigrationDemoOutcome
  displayName: string
  sourceSiteUrl: string
  sourceLibrary?: string
  sourceFolder?: string
  /** Files and folders picked in the source library (paths from its root). */
  sourceItems?: string[]
  destinationWorkspaceId: string
  /** The library in the workspace's site to copy into. */
  destinationLibrary?: string
  destinationFolder?: string
  conflictBehavior?: ConflictBehavior
  dryRun?: boolean
  /** Omit to start now. */
  scheduledAt?: string | null
}

/** A document library on a SharePoint site (migration picker). */
export interface SharePointLibrary {
  id: string
  name: string
  webUrl: string
}

/** One file or folder in a library listing (migration picker). */
export interface SharePointEntry {
  name: string
  /** Relative to the library root. */
  path: string
  kind: 'folder' | 'file'
  size: number
  childCount: number | null
  modified: string | null
}

export interface SharePointListing {
  path: string
  items: SharePointEntry[]
  truncated: boolean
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
  /** Null for a file-share destination (see `destinationLocation`). */
  destinationWorkspaceId: string | null
  destinationFolder: string
  sourceKind: MigrationLocationKind
  destinationKind: MigrationLocationKind
  sourceLocation: FileShareLocation | null
  destinationLocation: FileShareLocation | null
  /** SharePoint source: the files and folders picked (empty: the whole folder or library). */
  sourceItems?: string[]
  destinationLibrary?: string
  planHash: string | null
  verdict: LossReport['verdict']
  lossSummary: LossSummary | null
  findingsTotal: number
  decision: PlanDecision | null
  exceptionGroups: PlannedExceptionGroup[]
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

// --- workspace access -------------------------------------------------------

export type PrincipalKind = 'user' | 'group'
/** People are owners or members of the workspace's Microsoft 365 group;
 *  groups get Edit or Read on its document library. */
/** `Full control` is read only: SharePoint's Full Control (the Owners site group); never offered as a role to give. */
export type AccessRole = 'Owner' | 'Member' | 'Edit' | 'Read' | 'Full control'

export interface DirectoryPrincipal {
  id: string
  kind: PrincipalKind
  displayName: string
  email: string | null
  guest: boolean
  /** Groups: "Security", "Microsoft 365" or "SharePoint". */
  groupType: string | null
  jobTitle: string | null
  /** Users: why they can't be nominated as a Business Owner or Guest Sponsor; absent when they can. */
  nominationBlocked?: string | null
}

export interface AccessEntry {
  principal: DirectoryPrincipal
  role: AccessRole
  source: string
  /** False for SharePoint site groups, which are managed in SharePoint. */
  revocable: boolean
}

export interface WorkspaceAccess {
  workspaceId: string
  entries: AccessEntry[]
  /** The caller is an owner and Microsoft 365 is readable and writable. */
  canManage: boolean
  /** False when Microsoft 365 couldn't be read; `note` says why. */
  live: boolean
  note: string | null
  minimumOwners: number
  roles: Record<PrincipalKind, AccessRole[]>
  externalSharing: ExternalSharing
  /**
   * RENORYS's Business Owners from its own record, not from Microsoft 365 ownership: the first is the
   * Primary Business Owner. Absent from older APIs.
   */
  businessOwners?: { upn: string; position: 'Primary' | 'Secondary' }[]
}

// --- group members ------------------------------------------------------------

export interface GroupMember {
  /** Removal handle: SharePoint's user ID, or the Entra object ID. */
  id: string
  displayName: string
  kind: PrincipalKind
  email: string | null
  guest: boolean
  /** Why it can't be removed here, if it can't. */
  locked: string | null
  /** Nested Entra groups: the object ID to open it by (null when it can't be opened). */
  groupRef?: string | null
  /** Nested Entra groups: "Security group" or "Microsoft 365 group". */
  groupType?: string | null
  /** Nested Entra groups: direct member count, when the directory reports it. */
  memberCount?: number | null
  /** Inside a site group: the workspace's own Microsoft 365 group claim, whose people are its owners or members. */
  claim?: 'owners' | 'members' | null
}

/** Read-only: every user in a group, through its nested groups. */
export interface EffectiveMembers {
  ref: string
  displayName: string
  members: GroupMember[]
  /** More users than were returned. */
  truncated: boolean
  /** With search or paging: how many match (`members` is then one page). */
  memberTotal?: number | null
}

export interface GroupDetail {
  /** `sitegroup:<id>` or an Entra object ID. */
  ref: string
  displayName: string
  source: 'SharePoint group' | 'Security group' | 'Microsoft 365 group'
  description: string | null
  members: GroupMember[]
  editable: boolean
  /** Why it can't be edited, when it can't. */
  reason: string | null
  accepts: PrincipalKind[]
  /** Entra groups: who owns it, so people can contact them. Empty for SharePoint groups. */
  owners?: GroupOwner[]
  /** Entra groups only; null for SharePoint groups (and from older APIs). */
  ownersStatus?: GroupOwnersStatus | null
  /** Whether the signed-in person is one of `owners`. */
  callerIsOwner?: boolean
  /** When Microsoft 365 was read for this (ISO). Reopening may reuse a read up to about 30 s old; Refresh reads now. */
  retrievedAt?: string | null
  /** With search or paging: how many members match (`members` is then one page). */
  memberTotal?: number | null
}

/**
 * `listed`, or why there are none: `none` (no owners in Entra ID), `not-exposed`
 * (owned in on-premises AD or Exchange), `forbidden` (RENORYS may not read them),
 * `unavailable` (Microsoft 365 didn't answer).
 */
export type GroupOwnersStatus = 'listed' | 'none' | 'not-exposed' | 'forbidden' | 'unavailable'

export interface GroupOwner {
  id: string
  displayName: string
  /** 'user' or 'service principal' (an app can own a group). */
  kind: string
  upn: string | null
  /** Mail address; users without a mailbox have none. */
  email: string | null
  /** The signed-in person is this owner. */
  isCaller?: boolean
}

// --- unique-permission scans -------------------------------------------------

export type GrantKind =
  | 'user'
  | 'security group'
  | 'Microsoft 365 group'
  | 'SharePoint group'
  /** A SharePoint sharing link (its hidden SharingLinks group): not a permission given to a person or group. */
  | 'sharing link'
  | 'everyone'
  | 'other'

export interface PermissionGrant {
  key: string
  displayName: string
  kind: GrantKind
  roles: string[]
  email: string | null
  /** Opens the group-members dialog. */
  groupRef: string | null
}

export interface GrantChange {
  change: 'added' | 'removed' | 'changed'
  grant: PermissionGrant
  previousRoles: string[]
}

export interface UniqueScope {
  library: string
  /** Library-relative; "" for the library itself. */
  path: string
  kind: 'library' | 'folder' | 'file' | 'list' | 'list item'
  url: string
  grants: PermissionGrant[]
  /** What it would otherwise inherit from: "the site", a library, or a folder. */
  comparedWith: string
  changes: GrantChange[]
}

export type ScanStatus = 'running' | 'complete' | 'failed'

export interface PermissionScanSummary {
  workspaceId: string
  status: ScanStatus
  startedAt: string
  finishedAt: string | null
  itemsScanned: number
  librariesScanned: number
  uniqueCount: number
  /** More unique items than the scan details; the count is still exact. */
  truncated: boolean
  error: string | null
  /** The one rule for "has unique permissions": yes or no only after a completed scan, otherwise unknown. */
  uniqueState?: UniqueState
  /** Principals granted directly on the site (not its Owners, Members or Visitors groups); null when not determined. */
  directSiteCount?: number | null
}

export type UniqueState = 'yes' | 'no' | 'unknown'

export interface PermissionScan extends PermissionScanSummary {
  scopes: UniqueScope[]
  siteGrants: PermissionGrant[]
}

/** Part 6, addendum C: figures over the stored unique-permission inventory. */
export interface PermissionStats {
  uniqueTotal: number
  detailed: number
  itemsScanned: number
  librariesScanned: number
  libraries: number
  folders: number
  files: number
  withAdded: number
  withRemoved: number
  withChanged: number
  samePeople: number
  groups: number
  guests: number
  everyone: number
}

export type InventoryCompleteness = 'complete' | 'partial' | 'running' | 'failed' | 'not scanned'

/** The scan without its items: figures, completeness and the age of the results. */
export interface PermissionOverview {
  scan: PermissionScanSummary | null
  siteGrants: PermissionGrant[]
  /** Site grants other than the site's own Owners, Members and Visitors groups; null when the scan didn't read them (rescan). */
  directSiteGrants?: PermissionGrant[] | null
  stats: PermissionStats
  completeness: InventoryCompleteness
  lastCompleteAt: string | null
  ageSeconds: number | null
  /** Whether the detail is held in the indexed store (migration 0027). */
  indexed: boolean
}

export interface ScopePage {
  total: number
  offset: number
  limit: number
  items: UniqueScope[]
}

/** One level of the hierarchy: a unique item, or a folder on the way to one. */
export interface PermissionTreeNode {
  library: string
  path: string
  name: string
  kind: 'library' | 'folder' | 'file' | 'list' | 'list item'
  unique: boolean
  /** Items with unique permissions at or below it. */
  count: number
  hasChildren: boolean
  added: number
  removed: number
  changed: number
}

export interface PermissionTreeLevel {
  total: number
  offset: number
  limit: number
  nodes: PermissionTreeNode[]
}

export interface ScopeFilters {
  q?: string
  kind?: 'library' | 'folder' | 'file' | 'list' | 'list item'
  change?: 'added' | 'removed' | 'changed' | 'none'
  principal?: 'user' | 'security group' | 'Microsoft 365 group' | 'SharePoint group' | 'sharing link' | 'everyone' | 'guest'
}

// --- site templates -----------------------------------------------------------

export interface TemplateList {
  title: string
  kind: 'library' | 'list'
  description: string
  columns: { name: string; type: string }[]
  folders: string[]
}

/** A repository site template (`services/api/app/site_templates/`) and its state in the tenant. */
export interface SiteTemplate {
  id: string
  name: string
  version: number
  description: string
  workspaceTypes: WorkspaceType[]
  actionCount: number
  folders: Record<string, string[]>
  /** published: this version is in SharePoint; outdated: an older one is;
   *  missing: not published; unknown: the API can't reach SharePoint REST. */
  status: 'published' | 'outdated' | 'missing' | 'unknown'
  publishedVersion: number | null
  siteTemplateId: string | null
  lists: TemplateList[]
  settings: string[]
  inUseBy: number
}

// --- Microsoft 365 Archive: files (docs/specs/m365-file-archive) ----------

export interface Library {
  id: string
  name: string
}

/** A file or folder in a library, with its Microsoft 365 Archive state. */
export interface FileEntry {
  itemId: string
  name: string
  path: string
  size: number
  modified: string | null
  isFolder: boolean
  /** '' when active; recentlyArchived, fullyArchived or reactivating otherwise. */
  archiveStatus: string
}

export interface FileArchivePreview {
  library: string
  files: number
  bytes: number
  sample: FileEntry[]
  skipped: { file: FileEntry; reason: string }[]
}

export type FileArchiveJobStatus = 'Queued' | 'Running' | 'Completed' | 'Completed with problems' | 'Failed'

export interface FileArchiveJob {
  id: string
  workspaceId: string
  kind: 'inactive' | 'selection'
  library: string
  folder: string
  olderThanDays: number | null
  status: FileArchiveJobStatus
  totals: { files: number; archived: number; skipped: number; failed: number; bytesArchived: number }
  requestedBy: string
  reason: string | null
  error: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  items?: { itemId: string; name: string; path: string; size: number; status: string; detail: string | null }[] | null
}

export interface ArchivedFile {
  driveId: string
  library: string
  itemId: string
  name: string
  path: string
  size: number
  archiveStatus: string
}

// --- site restores and notifications (docs/specs/m365-site-restore) ----------

export type SiteRestoreState = 'Reactivating' | 'Restored' | 'Failed'

/** A restore of an archived site: one per reactivation. */
export interface SiteRestore {
  id: string
  workspaceId: string
  workspaceName: string
  /** Null when the site was reactivated outside Polaris. */
  startedBy: string | null
  startedAt: string
  fromState: string
  /** "Immediate" or "Up to 24 hours". */
  expected: string
  state: SiteRestoreState
  completedAt?: string | null
  /** In words, once restored. */
  duration?: string | null
  /** Still reactivating after the expected time. */
  overdue: boolean
  error?: string | null
}

export interface AppNotification {
  id: string
  kind: 'restore_completed' | 'restore_overdue' | 'restore_failed' | string
  title: string
  body: string
  workspaceId?: string | null
  createdAt: string
  read: boolean
  /** Where it leads within RENORYS; the email's button opens the same place. */
  link?: string | null
}

export interface NotificationList {
  items: AppNotification[]
  unread: number
  /** Moves whenever anything changes through the API: the bell then has the counts and task lists read again. */
  stamp?: string | null
}

// --- DMS workspaces (services/api/app/api/routes/dms.py) -----------------------

export interface DmsColumn {
  name: string
  type: string
  choices: string[]
}

export interface DmsStructure {
  libraries: string[]
  columns: DmsColumn[]
  views: string[]
  newMenu: string[]
  proposalTemplate: string
  dealSetDefaultContent: string[]
  dealFields: string[]
  dealTypes: string[]
  dealStages: string[]
  classifications: string[]
  recordsEnabled: boolean
  recordDescription: string
  canEdit: boolean
  canReleaseRecords: boolean
}

export interface DmsApprovalEvent {
  action: 'submitted' | 'approved' | 'rejected' | 'published' | 'notified' | string
  actor: string
  at: string
  comment: string | null
}

export interface DmsItem {
  id: string
  library: string
  name: string
  kind: 'file' | 'folder' | 'document_set'
  contentType: string
  parentId: string | null
  fileType: string | null
  template: string | null
  assignedTo: string | null
  approver: string | null
  status: 'Draft' | 'Pending Approval' | 'Approved' | 'Rejected' | 'Published' | null
  effectiveDate: string | null
  reviewDate: string | null
  classification: string | null
  deal: Record<string, string>
  checkedOutBy: string | null
  version: string
  createdBy: string
  createdAt: string
  modifiedBy: string
  modifiedAt: string
  approval: DmsApprovalEvent[]
  record: { isRecord: boolean; declaredAt: string | null; declaredBy: string | null; label: string | null }
  publishedFrom: string | null
  lastViewedByMe: string | null
  canSubmit: boolean
  canDecide: boolean
  /** Convert to record: created from a template and not yet converted. */
  canConvert: boolean
}

/** What the in-app document viewer shows (GET …/items/{id}/preview). */
export interface DmsPreview {
  name: string
  fileType: string | null
  /** `template`: the file's own text; `properties`: only its properties are known. */
  source: 'template' | 'properties'
  sections: { heading: string; text: string }[]
  properties: string
  history: string
}

export interface DmsCreateBody {
  library: string
  contentType: string
  name: string
  parentId?: string | null
  fields?: Partial<Record<'assignedTo' | 'approver' | 'effectiveDate' | 'reviewDate' | 'classification', string>>
  deal?: Record<string, string>
}

