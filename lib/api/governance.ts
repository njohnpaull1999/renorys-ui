/**
 * Governance and administration endpoints (services/api/app/api/routes/governance.py).
 *
 * Read models over data the service already keeps — workspaces, requests,
 * permission scans, the audit log — plus access-review sign-off. Approve and
 * reject still go through `approveRequest` / `rejectRequest` in the client.
 */

import { request, v1 } from '@/lib/api/client'
import type { AuditEvent } from '@/lib/api/types'

export type ViolationSeverity = 'High' | 'Medium' | 'Low'

interface WorkspaceRef {
  workspaceId: string
  /** The governed name, e.g. GA-ProjectAtlas-CONF. */
  workspaceName: string
  /** The friendly name, e.g. Project Atlas. */
  workspaceTitle: string
  workspaceType: string
  division: string
  sensitivity: string
  status: string
  owners: string[]
}

export interface Violation extends WorkspaceRef {
  id: string
  ruleId: string
  rule: string
  detail: string
  remedy: string
  severity: ViolationSeverity
  category: string
  /** Set for a control gap, which an owner can mark resolved. */
  stepKey: string | null
  canResolve: boolean
  /** The corrective action this person can open, if any. */
  action: ViolationAction | null
}

/**
 * Where a violation is put right: a Manage Workspace tab (an owner), a page such as Workspace Renewal
 * (`view`), or Workspace Renewal & Ownership for a Workspaces Administrator (`oversight`).
 */
export interface ViolationAction {
  kind: 'nominate-owner' | 'control-gaps' | 'access' | 'recertify' | 'answer' | 'oversight'
  label: string
  tab?: string
  view?: string
}

/** An optional governance question still unanswered: shown apart from violations, in neutral styling. */
export interface GovernanceQuestion {
  code: string
  question: string
  detail: string
  remedy: string
  editable: boolean
}

export const getQuestions = (workspaceId: string, signal?: AbortSignal) =>
  request<GovernanceQuestion[]>(v1(`/governance/questions?workspaceId=${encodeURIComponent(workspaceId)}`), { signal })

export interface ApprovalFinding {
  ruleId: string
  severity: string
  title: string
  detail: string
}

export interface ApprovalStage {
  key: string
  label: string
  /** The named approver (a proposed owner), or "delegated approvers". */
  approver: string
  resolve?: 'named' | 'site-owners' | 'delegated'
  /** How the decider was authorised (named owner, or the delegating role and scope). */
  basis?: string | null
  decision: 'approved' | 'rejected' | null
  decidedBy: string | null
  decidedAt: string | null
  current: boolean
  /** Decided by "Approved by Override" (a Service Administrator), not by an approver. */
  override?: boolean
  /** The requester is a nominee of this stage and may record their own approval. */
  selfApproval?: boolean
  /** The requester's own recorded approval (kept in the history; never completes the stage). */
  requesterApproval?: { by: string; at: string; comment: string | null } | null
  comment?: string | null
}

/** An approval still needed: the stage and who may give it. */
export interface OutstandingApproval {
  label: string
  who: string[]
  requesterApproved: boolean
}

/** Where a nominee approval stands, the same in every view: the stage ("Awaiting Primary Approval",
 *  "Awaiting Secondary Approval", "Approved – Processing", "Completed", "Rejected"), each nominee with
 *  their own status and time, and who it waits for now. Approvals are sequential: Primary, then Secondary. */
export interface ApprovalProgress {
  stage: string
  waitingFor: string[]
  approvers: {
    role: 'Primary' | 'Secondary' | 'Additional' | null
    label: string
    name: string | null
    /** "Approved", "Rejected", "Awaiting approval", "Waiting for an earlier approval", "Not decided"
     *  ("Approved by Override" only in the Service Administrators' All Requests view). */
    status: string
    at: string | null
    /** Who decided: the nominee; empty where the people involved aren't shown it. */
    by: string | null
    current: boolean
  }[]
}

/** Fields every request awaiting approval carries for the independent-approval and override rules. */
export interface ApprovalRules {
  /** The requester, a nominated sponsor or Business Owner, may record their own approval now. */
  canSelfApprove?: boolean
  outstanding?: OutstandingApproval[]
  /** A Service Administrator may approve by override now (the setting is on). */
  canOverride?: boolean
  overrideReason?: string | null
  /** Nominee approvals only: the stage, each nominee's status and who it waits for. */
  approvalProgress?: ApprovalProgress | null
}

export interface ApprovalOverrideSetting {
  enabled: boolean
  /** On outside production, off in production, while nobody has set it. */
  default: boolean
  configured: boolean
  canChange: boolean
  minJustification: number
}

export const getApprovalOverride = (signal?: AbortSignal) =>
  request<ApprovalOverrideSetting>(v1('/governance/approval-override'), { signal })

export const setApprovalOverride = (enabled: boolean, reason: string) =>
  request<ApprovalOverrideSetting>(v1('/governance/approval-override'), { method: 'PUT', body: { enabled, reason } })

/** Accounts that can't be nominated as Business Owner or Guest Sponsor (shared, service, support and
 *  automation accounts Entra can't tell apart from people). Nominations only, never membership. */
export interface NominationExclusion {
  objectId: string
  upn: string
  displayName: string
  reason: string
  addedBy: string
  addedAt: string
}

export const getNominationExclusions = (signal?: AbortSignal) =>
  request<{ items: NominationExclusion[] }>(v1('/governance/nomination-exclusions'), { signal })

export const addNominationExclusion = (upn: string, reason: string) =>
  request<{ items: NominationExclusion[] }>(v1('/governance/nomination-exclusions'), { method: 'POST', body: { upn, reason } })

export const removeNominationExclusion = (objectId: string, reason: string) =>
  request<{ items: NominationExclusion[] }>(
    v1(`/governance/nomination-exclusions/${encodeURIComponent(objectId)}?reason=${encodeURIComponent(reason)}`),
    { method: 'DELETE' },
  )

/** The classifications a workspace template offers (Administration → Templates). The defaults are
 *  RENORYS's built-in lists; a Service Administrator may change them, with a reason. */
export interface TemplateClassification {
  workspaceType: string
  /** False where the label is set automatically (External Collaboration). */
  configurable: boolean
  allowed: string[]
  default: string[]
  customised: boolean
  options: string[]
  guestSensitivity: string
  updatedBy: string | null
  updatedAt: string | null
}

export interface TemplateClassifications {
  items: TemplateClassification[]
  canChange: boolean
}

export const getTemplateClassifications = (signal?: AbortSignal) =>
  request<TemplateClassifications>(v1('/governance/template-classifications'), { signal })

/** ``allowed`` null restores the RENORYS default. */
export const setTemplateClassifications = (workspaceType: string, allowed: string[] | null, reason: string) =>
  request<TemplateClassifications>(v1(`/governance/template-classifications/${encodeURIComponent(workspaceType)}`), {
    method: 'PUT',
    body: { allowed, reason },
  })

/** Testing and Demonstration: approve new workspace requests automatically. Only offered in an
 *  environment designated for it, never in production; off until a Service Administrator turns it on. */
export interface AutoApprovalSetting {
  available: boolean
  enabled: boolean
  canChange: boolean
}

export const AUTO_APPROVED = 'Testing/Demo – Auto-approved'

/** Microsoft 365 Archive: Disabled, Demonstration Mode or Live Mode (Service Administrators change it). */
export type ArchiveMode = 'disabled' | 'demo' | 'live'
export interface ArchiveModeSetting {
  mode: ArchiveMode
  available: ArchiveMode[]
  liveAllowed: boolean
  demoAllowed: boolean
  canChange: boolean
}

export const getArchiveMode = (signal?: AbortSignal) =>
  request<ArchiveModeSetting>(v1('/governance/m365-archive-mode'), { signal })

export const setArchiveMode = (mode: ArchiveMode, reason: string) =>
  request<ArchiveModeSetting>(v1('/governance/m365-archive-mode'), { method: 'PUT', body: { mode, reason } })

export const resetArchiveDemonstration = (reason: string) =>
  request<{ removed: Record<string, number> }>(v1('/governance/m365-archive-mode/reset-demonstration'), {
    method: 'POST', body: { reason },
  })

/** Migration: Disabled, Demonstration Mode or Live Mode (the same control as the archive mode). */
export const getMigrationMode = (signal?: AbortSignal) =>
  request<ArchiveModeSetting>(v1('/governance/migration-mode'), { signal })

export const setMigrationMode = (mode: ArchiveMode, reason: string) =>
  request<ArchiveModeSetting>(v1('/governance/migration-mode'), { method: 'PUT', body: { mode, reason } })

export const resetMigrationDemonstration = (reason: string) =>
  request<{ removed: Record<string, number> }>(v1('/governance/migration-mode/reset-demonstration'), {
    method: 'POST', body: { reason },
  })

export const getBlobArchiveMode = (signal?: AbortSignal) =>
  request<ArchiveModeSetting>(v1('/governance/blob-archive-mode'), { signal })

export const setBlobArchiveMode = (mode: ArchiveMode, reason: string) =>
  request<ArchiveModeSetting>(v1('/governance/blob-archive-mode'), { method: 'PUT', body: { mode, reason } })

export const resetBlobArchiveDemonstration = (reason: string) =>
  request<{ removed: Record<string, number> }>(v1('/governance/blob-archive-mode/reset-demonstration'), {
    method: 'POST', body: { reason },
  })

export const getAutoApproval = (signal?: AbortSignal) =>
  request<AutoApprovalSetting>(v1('/governance/auto-approval'), { signal })

export const setAutoApproval = (enabled: boolean, reason: string) =>
  request<AutoApprovalSetting>(v1('/governance/auto-approval'), { method: 'PUT', body: { enabled, reason } })

/** Which workspace templates need a governance approval after the Business Owners (none by default). */
export interface GovernanceApprovalTemplates {
  templates: { template: string; governanceApproval: boolean }[]
  canChange: boolean
  minReason: number
}

export const getGovernanceApprovalTemplates = (signal?: AbortSignal) =>
  request<GovernanceApprovalTemplates>(v1('/governance/governance-approval-templates'), { signal })

export const setGovernanceApprovalTemplates = (templates: string[], reason: string) =>
  request<GovernanceApprovalTemplates>(v1('/governance/governance-approval-templates'), {
    method: 'PUT',
    body: { templates, reason },
  })

export interface Approval extends ApprovalRules {
  id: string
  displayName: string
  workspaceName: string | null
  workspaceType: string
  divisionCode: string | null
  sensitivity: string | null
  externalSharing: string | null
  guestDomains: string[]
  primaryOwner: string | null
  secondaryOwner: string | null
  dealCode: string | null
  justification: string | null
  personalData: string | null
  externalGuestAccess: boolean | null
  aiReady: boolean | null
  fileArchiving: boolean | null
  requestedBy: string | null
  approver: string | null
  status: string
  /** The rejection reason, for a rejected request. */
  comment: string | null
  createdAt: string
  updatedAt: string
  findings: ApprovalFinding[]
  blockingCount: number
  warningCount: number
  isOwnRequest: boolean
  canDecide: boolean
  cannotDecideReason: string | null
  /** Required approvals in order, with each decision. */
  approvalStages: ApprovalStage[]
  /** Who the request is waiting on now: a named owner, or "delegated approvers". */
  waitingOn: string | null
}

export interface Approvals {
  pending: Approval[]
  recent: Approval[]
}

export interface AccessReviewRecord {
  id: string
  workspaceId: string
  workspaceName: string
  reviewer: string
  outcome: string
  notes: string | null
  completedAt: string
  /** The decision on each kind of access, and what couldn't be reviewed or changed in RenSpace. */
  decisions?: { key: string; label: string; decision: ReviewDecision; note: string | null }[]
  exceptions?: { category: string; reason: string; remediation: string }[]
}

export type ReviewDecision = 'confirmed' | 'changes-required' | 'exception-acknowledged'

/** One kind of access a review covers. An `exception` can't be reviewed or changed in RenSpace:
 *  it is acknowledged or sent back for changes, never confirmed. */
export interface ReviewCategory {
  key: string
  label: string
  applicable: boolean
  mandatory: boolean
  count: number | null
  summary: string
  source: string
  changeable: string | null
  exception: { reason: string; remediation: string } | null
}

export interface AccessReviewItem extends WorkspaceRef {
  /** What the review covers, kind by kind, from RENORYS's records. */
  scope?: ReviewCategory[]
  externalSharing: string
  uniquePermissions: number | null
  guests: number | null
  scannedAt: string | null
  certificationDue: string | null
  certificationDays: number | null
  /** The findings' labels (search, summaries). */
  reasons: string[]
  /** Governance findings, each new, reviewed or authorised: independent of the renewal status. */
  findings: GovernanceFinding[]
  /** Any finding new since the owners last reviewed them (or since the last full renewal). */
  needsAttention: boolean
  findingsReviewedAt: string | null
  findingsReviewedBy: string | null
  /** From the renewal date and the lifecycle policy only; findings never change it. */
  renewalStatus: RenewalStatus
  lastRenewalAt: string | null
  risk: ViolationSeverity
  /** "Due" only for an actual renewal due or overdue (what Home and My Tasks count). */
  state: 'Due' | Exclude<RenewalStatus, 'Due' | 'Overdue'>
  lastReview: AccessReviewRecord | null
  canReview: boolean
  /** Visible to a governance administrator for oversight; not their review to sign off. */
  oversight?: boolean
  /** Why "No changes needed" / "Access removed" can't be chosen yet (guests or
   *  external sharing on an internal-only site), or null. */
  signOffBlock?: string | null
  /** Access added through Find & Request Access that still stands: reviewed like any other access. */
  requestedAccess?: RequestedAccess[]
}

export type RenewalStatus = 'Not due' | 'Upcoming' | 'Due' | 'Overdue' | 'Certified'

export interface GovernanceFinding {
  kind: 'unique' | 'guests' | 'access' | 'sharing'
  status: 'new' | 'reviewed' | 'authorised'
  count: number
  label: string
}

/** Access Reviews filters: renewal statuses (exclusive), Needs attention (findings) and renewal work (Due or Overdue). */
export type AccessReviewFilter = 'all' | 'attention' | 'renewal' | 'upcoming' | 'due' | 'overdue' | 'certified' | 'not-due'

/** A Business Owner or reviewer marks the current findings reviewed: not a certification, the renewal date is kept. */
export const reviewGovernanceFindings = (workspaceId: string, note?: string) =>
  request<{ workspaceId: string; reviewedAt: string; reviewedBy: string; certificationDue: string | null }>(
    v1(`/governance/access-reviews/${encodeURIComponent(workspaceId)}/findings-review`),
    { method: 'POST', body: { note: note ?? null } },
  )

export interface RequestedAccess {
  requestId: string
  person: string
  access: string
  levels: string[]
  approvedBy: string[]
  grantedAt: string | null
  expiresAt: string | null
  justification: string | null
}

export interface AccessRow extends WorkspaceRef {
  ownerCount: number
  memberCount: number
  reviewerCount: number
  externalSharing: string
  externalGuestAccess: boolean | null
  /** Null unless the latest scan completed (unknown, never zero). */
  uniquePermissions: number | null
  uniqueState?: import('./types').UniqueState
  guests: number | null
  scannedAt: string | null
  lastReviewAt: string | null
  canManage: boolean
}

export interface GovernanceSettings {
  environment: string
  storage: string
  databaseReady: boolean
  graphCredentialsPresent: boolean
  graphConfigured: boolean
  sharepointRestConfigured: boolean
  aiEngine: string
  notificationSenderSet: boolean
  m365ArchiveEnabled: boolean
  archiveSuggestAfterDays: number | null
  migrationEngineConfigured: boolean
  recordsDivisions: string[]
  governanceAdmins: number
  retentionLabels: { workspaceType: string; label: string }[]
  sensitivityLabelsMapped: string[]
  accessReviewValidDays: number
  reviewOutcomes: string[]
}

export const getViolations = (signal?: AbortSignal, workspaceId?: string) =>
  request<Violation[]>(
    v1(`/governance/violations${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`),
    { signal },
  )

export const getApprovals = (signal?: AbortSignal) =>
  request<Approvals>(v1('/governance/approvals'), { signal })

export const getAccessReviews = (signal?: AbortSignal) =>
  request<AccessReviewItem[]>(v1('/governance/access-reviews'), { signal })

export interface AccessReviewPage {
  items: AccessReviewItem[]
  /** Every row matching the state and search, whatever the page size. */
  total: number
  /** Each filter's count for the search, before the chosen filter: the renewal statuses add up to All. */
  counts: Record<AccessReviewFilter, number>
  offset: number
  limit: number
}

/**
 * One page of the Access Reviews list. Filtering, search and counting are the
 * service's; a row carries what the list shows (what a review covers is read
 * when it is opened).
 */
export function getAccessReviewsPage(
  { state, q, offset = 0, limit = 50 }: { state?: AccessReviewFilter; q?: string; offset?: number; limit?: number },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) })
  if (state && state !== 'all') params.set('state', state)
  if (q?.trim()) params.set('q', q.trim())
  return request<AccessReviewPage>(v1(`/governance/access-reviews/page?${params}`), { signal })
}

/** The most recent completed reviews (the page shows the latest; the audit log holds them all). */
export const getAccessReviewHistory = (signal?: AbortSignal) =>
  request<AccessReviewRecord[]>(v1('/governance/access-reviews/history?limit=50'), { signal })

/** What a review of this workspace covers, with native ownership read now where the model is enforced. */
export const getAccessReviewScope = (workspaceId: string, signal?: AbortSignal) =>
  request<{ workspaceId: string; workspaceName: string; categories: ReviewCategory[] }>(
    v1(`/governance/access-reviews/${encodeURIComponent(workspaceId)}/scope`),
    { signal },
  )

export const getAccessOverview = (signal?: AbortSignal) =>
  request<AccessRow[]>(v1('/governance/access'), { signal })

export const getAuditLog = (limit = 1000, signal?: AbortSignal) =>
  request<AuditEvent[]>(v1(`/governance/audit?limit=${limit}`), { signal })

export const getGovernanceSettings = (signal?: AbortSignal) =>
  request<GovernanceSettings>(v1('/governance/settings'), { signal })

/** Settings an administrator switches at run time (Settings page). */
export interface FeatureSettings {
  /** Ask "Which partner domains should be allowed?" when a workspace has guests. */
  askPartnerDomains: boolean
  /** Clickable group names, Refresh in the group dialog, and the API's short display cache (staged rollout). */
  enhancedGroupView?: boolean
  /** Days an access request may wait for a decision before it expires (0: never). */
  accessRequestExpiryDays?: number
  /** Months between certifications, by sensitivity. */
  certificationMonths?: Record<string, number>
  /** Who approves access to registered workspaces (owners first; delegated approvers by policy). */
  approvalPolicy?: ApprovalPolicy
  /**
   * Guest access domains: `tenant` (Microsoft 365 tenant policies only, no extra RENORYS restriction)
   * or `approved` (RENORYS also restricts guests to the workspace's approved domains).
   */
  guestDomainPolicy?: 'tenant' | 'approved'
  /** Whether the signed-in user may change them. */
  canChange: boolean
}

/**
 * Approval policy. Owners of a registered workspace approve access to it (ownership read from
 * Microsoft 365 when they decide); administrators are never approvers by default.
 */
export interface ApprovalPolicy {
  /** Owners who must approve: 1, or 2 different owners. */
  ownerApprovals: 1 | 2
  /** Sensitivity labels whose sites need two owners even when one is the rule. */
  twoOwnerLabels: string[]
  /** Delegated (division or workspace) approvers: never, only when no other owner can decide, or as well. */
  divisionApprovals: 'off' | 'escalation' | 'additional'
}

/** The tenant sync's last run (scheduled every few minutes, or Sync now). */
export interface TenantSyncRun {
  trigger: 'schedule' | 'manual'
  actor: string | null
  startedAt: string
  finishedAt?: string
  checked?: number
  deleted?: number
  restored?: number
  archiveChanged?: number
  retentionBound?: number
  contentTypesAdded?: number
  unknown?: number
  error?: string
}

export interface TenantSyncStatus {
  last: TenantSyncRun | null
  running: boolean
  scheduleMinutes: number
  canRun: boolean
}

export const getTenantSync = (signal?: AbortSignal) =>
  request<TenantSyncStatus>(v1('/governance/tenant-sync'), { signal })

/** Sync now: the same pass the schedule runs. Returns when it has finished. */
export const runTenantSync = () => request<TenantSyncStatus>(v1('/governance/tenant-sync'), { method: 'POST' })

/** One policy of the single catalogue both evaluations read (`app.domain.policy.CATALOGUE`). */
export interface CataloguePolicy {
  code: string
  name: string
  description: string
  /** High, Medium, Low (live), or Blocking / Info for request-only checks. */
  severity: string
  appliesTo: string
  remediation: string
  /** At request, on live workspaces, or both. */
  evaluated: string
  /** `question`: an optional governance answer, shown apart and never as a violation. */
  kind: 'violation' | 'question'
  switchable: boolean
  enabled: boolean
}

/** The policy catalogue and its switches (Service Administration → Policies). */
export interface PolicySwitches {
  disabled: string[]
  switchable: string[]
  canChange: boolean
  catalogue: CataloguePolicy[]
}

export const getPolicySwitches = (signal?: AbortSignal) =>
  request<PolicySwitches>(v1('/governance/policies'), { signal })

export const setPolicySwitch = (code: string, enabled: boolean) =>
  request<PolicySwitches>(v1(`/governance/policies/${encodeURIComponent(code)}`), { method: 'PUT', body: { enabled } })

export const getFeatureSettings = (signal?: AbortSignal) =>
  request<FeatureSettings>(v1('/governance/features'), { signal })

export const updateFeatureSettings = (
  changes: Partial<
    Pick<FeatureSettings, 'askPartnerDomains' | 'enhancedGroupView' | 'accessRequestExpiryDays' | 'certificationMonths' | 'guestDomainPolicy'>
  > & { approvalPolicy?: Partial<ApprovalPolicy> },
) =>
  request<FeatureSettings>(v1('/governance/features'), { method: 'PUT', body: changes })

/** The only configuration values ordinary pages need (any signed-in user). Settings itself reads
 *  `getFeatureSettings`, which is for Service Administrators only. */
export interface RuntimeFlags {
  askPartnerDomains: boolean
  enhancedGroupView: boolean
}

export const getRuntimeFlags = (signal?: AbortSignal) =>
  request<RuntimeFlags>(v1('/governance/runtime-flags'), { signal })

// --- Controlled Ownership (Service Administrators) ------------------------

export type ControlledMode = 'off' | 'named' | 'new' | 'adopt'

export interface ControlledWorkspaceRef {
  /** As saved: a workspace id or name. */
  key: string
  workspaceId: string | null
  name: string
  exists: boolean
  controlled: boolean
}

export interface ControlledExemption extends ControlledWorkspaceRef {
  reason: string | null
  approver: string | null
  /** yyyy-mm-dd */
  expires: string | null
  active: boolean
}

export interface ControlledOwnershipView {
  deployment: { model: string; configured: boolean; technicalOwners: number; note: string }
  /** False until a configuration is saved (or seeded from the deployment's pilot list). */
  saved: boolean
  mode: ControlledMode
  templates: string[]
  /** Every division, including divisions added later. */
  allDivisions: boolean
  divisions: string[]
  included: ControlledWorkspaceRef[]
  exempt: ControlledExemption[]
  batchSize: number
  /** Workspaces actually under Controlled Ownership today (secured at creation or reconciled). */
  controlled: { workspaceId: string; name: string; type: string | null }[]
  version: number | null
  updatedAt: string | null
  updatedBy: string | null
  history: { version: number; at: string; by: string; reason: string; summary: string }[]
  options: {
    modes: { value: ControlledMode; label: string; description: string }[]
    templates: { value: string; piloted: boolean }[]
    divisions: { code: string; name: string }[]
    maxBatch: number
    /** Every workspace, for the searchable picker. */
    workspaces: ControlledPickable[]
  }
  canChange: boolean
  minReason: number
  /** How the configuration was last read. `unavailable`: decisions that depend on it are refused. */
  status: {
    state: 'ok' | 'not-saved' | 'stale' | 'unavailable' | 'not-loaded'
    error: string | null
    since?: string
    loadedAt?: string
    readError: string | null
    unavailable: string | null
  }
}

export interface ControlledPickable {
  workspaceId: string
  name: string
  type: string | null
  division: string | null
  controlled: boolean
}

export interface ControlledImpactRow {
  workspaceId: string
  name: string
  type: string | null
  division: string | null
}

/** What saving a draft would change (POST /governance/controlled-ownership/preview). Nothing is saved. */
export interface ControlledOwnershipImpact {
  /** Always 0: saving never converts an existing workspace. */
  converted: number
  newRule: string
  stayControlled: ControlledImpactRow[]
  adoptableAfter: number
  adoptableByTemplate: Record<string, number>
  newlyAdoptable: ControlledImpactRow[]
  newlyAdoptableCount: number
  noLongerAdoptable: ControlledImpactRow[]
  noLongerAdoptableCount: number
  recent: { total: number; controlledBefore: number; controlledAfter: number; byTemplate: Record<string, number>; days: number; beforeKnown: boolean }
  pending: { total: number; decidedControlled: number }
  unknownIncluded: string[]
  unknownExempt: string[]
  deploymentApplies: boolean
  summary: string
  /** Identifies the draft previewed; sent with Save. */
  fingerprint: string
}

export interface ControlledOwnershipChange {
  mode: ControlledMode
  templates: string[]
  allDivisions: boolean
  divisions: string[]
  included: string[]
  exempt: { workspace: string; reason: string; approver: string; expires: string }[]
  batchSize: number
  reason: string
  /** From the preview of exactly this draft. */
  fingerprint?: string
}

export const previewControlledOwnership = (change: Omit<ControlledOwnershipChange, 'reason' | 'fingerprint'>) =>
  request<ControlledOwnershipImpact>(v1('/governance/controlled-ownership/preview'), { method: 'POST', body: { ...change, reason: '' } })

export const getControlledOwnership = (signal?: AbortSignal) =>
  request<ControlledOwnershipView>(v1('/governance/controlled-ownership'), { signal })

export const saveControlledOwnership = (change: ControlledOwnershipChange) =>
  request<ControlledOwnershipView>(v1('/governance/controlled-ownership'), { method: 'PUT', body: change })

// --- certifications ------------------------------------------------------

export type CertificationState =
  | 'Overdue'
  | 'Remediation outstanding'
  /** A classification change made certification due at once (the workspace stays active meanwhile). */
  | 'Certification required – Classification changed'
  | 'Due'
  /** Due within the Needs certification window, before the renewal task opens (28 Dec 2026). */
  | 'Upcoming'
  /** Never certified, and its first date isn't near yet (set when the workspace was created). */
  | 'Awaiting first certification'
  | 'Not scheduled'
  | 'Certified'

export interface CertificationRecord extends AccessReviewRecord {
  /** The next certification date this sign-off set (clean outcomes only). */
  certifiedUntil?: string | null
}

export interface CertificationItem extends WorkspaceRef {
  primaryOwner: string | null
  secondaryOwner: string | null
  /** Months between certifications for this sensitivity (tenant setting). */
  intervalMonths: number | null
  certificationDue: string | null
  certificationDays: number | null
  needsCertification: boolean
  /** Due by the one rule on a workspace this person owns, co-owns or reviews: what Home's figure counts. */
  dueForMe?: boolean
  state: CertificationState
  /** A clean review has signed it off at least once. */
  everCertified?: boolean
  lastCertifiedAt: string | null
  certifiedBy: string | null
  lastOutcome: string | null
  lastNotes: string | null
  uniquePermissions: number | null
  guests: number | null
  /** Security and Microsoft 365 groups with access (reviewed through the group). */
  groups: number | null
  scannedAt: string | null
  memberCount: number
  accessGrantedSinceCertified: number
  externalSharing: string
  canCertify: boolean
  /** Visible to a governance administrator for oversight; not their certification. */
  oversight?: boolean
  signOffBlock: string | null
  history: CertificationRecord[]
}

export interface Certifications {
  items: CertificationItem[]
  summary: Record<CertificationState, number>
  /** What the sidebar's Certifications badge counts. */
  needsCertification: number
  intervalMonths: Record<string, number>
  windowDays: number
  isAdmin: boolean
}

export const getCertifications = (signal?: AbortSignal) =>
  request<Certifications>(v1('/governance/certifications'), { signal })

/* ---------------------------------------------- access policies (26 Dec 2026) */

export interface DivisionOption {
  code: string
  name: string
}

export interface BarrierSegment {
  id?: string
  name: string
  groupId: string
  groupName: string
  divisions: string[]
}

export interface InformationBarriers {
  segments: BarrierSegment[]
  barriers: { a: string; b: string }[]
  divisions: DivisionOption[]
  canChange: boolean
  minReason: number
}

export const getInformationBarriers = (signal?: AbortSignal) =>
  request<InformationBarriers>(v1('/governance/information-barriers'), { signal })

export const setInformationBarriers = (segments: BarrierSegment[], barriers: { a: string; b: string }[], reason: string) =>
  request<InformationBarriers>(v1('/governance/information-barriers'), { method: 'PUT', body: { segments, barriers, reason } })

export interface CreationRestriction {
  groupId: string
  groupName: string
  /** Workspace types the group's members may not create. */
  workspaceTypes: string[]
  /** Workspace types the group's members may not be given access to, whatever the division. */
  accessTypes?: string[]
}

export interface CreationRestrictions {
  rules: CreationRestriction[]
  workspaceTypes: string[]
  canChange: boolean
  minReason: number
}

export const getCreationRestrictions = (signal?: AbortSignal) =>
  request<CreationRestrictions>(v1('/governance/creation-restrictions'), { signal })

export const setCreationRestrictions = (rules: CreationRestriction[], reason: string) =>
  request<CreationRestrictions>(v1('/governance/creation-restrictions'), { method: 'PUT', body: { rules, reason } })

/** The workspace types the signed-in person may not create, each with the reason. */
export const getMyCreationRestrictions = (signal?: AbortSignal) =>
  request<{ blocked: Record<string, string> }>(v1('/me/creation-restrictions'), { signal })

export interface InitialApprovalRule {
  division: string | null
  workspaceType: string | null
  groupId: string
  groupName: string
}

export interface InitialApprovals {
  rules: InitialApprovalRule[]
  workspaceTypes: string[]
  divisions: DivisionOption[]
  canChange: boolean
  minReason: number
}

export const getInitialApprovals = (signal?: AbortSignal) =>
  request<InitialApprovals>(v1('/governance/initial-approvals'), { signal })

export const setInitialApprovals = (rules: InitialApprovalRule[], reason: string) =>
  request<InitialApprovals>(v1('/governance/initial-approvals'), { method: 'PUT', body: { rules, reason } })
