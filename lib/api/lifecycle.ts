import { request, v1 } from '@/lib/api/client'
import type { ApprovalProgress, ApprovalRules } from '@/lib/api/governance'
import type { TermsAcceptance } from '@/lib/api/terms'

/**
 * Guest User Creation, Management and Renewal, Workspace Renewal, and the
 * lifecycle policies that schedule them (`services/api/app/api/routes/guests.py`
 * and `renewals.py`). Who may act on which guest, request or workspace is
 * decided by the server; these are its shapes.
 */

// --- guest creation --------------------------------------------------------------------------------

/** One guest row of a creation request, as typed. */
export interface GuestRow {
  key: string
  firstName: string
  lastName: string
  displayName: string
  email: string
  organisation: string
  primarySponsor: string
  secondarySponsor: string
}

/** A row as the server checked it: its problems (blocking) and notes (not blocking). */
export interface CheckedRow extends GuestRow {
  problems: string[]
  notes: string[]
  existing: { id: string; displayName: string; guest: boolean; invitation: string | null } | null
}

export interface CheckResult {
  rows: CheckedRow[]
  valid: boolean
}

/** A guest inside a request, with what happened to them once it was decided. */
export interface RequestGuest extends GuestRow {
  status: string
  result?: string | null
  userId?: string | null
}

export interface ApprovalStageView {
  key: string
  label: string
  approver: string
  current?: boolean
  decision?: string | null
  decidedBy?: string | null
  decidedAt?: string | null
  comment?: string | null
  override?: boolean
  selfApproval?: boolean
  requesterApproval?: { by: string; at: string; comment: string | null } | null
}

export interface GuestRequest extends ApprovalRules {
  id: string
  type: string
  requester: string
  division: string | null
  justification: string
  status: string
  guests: RequestGuest[]
  count: number
  stages: ApprovalStageView[]
  events: { at: string; actor: string; action: string; detail?: string }[]
  createdAt: string
  updatedAt: string
  isOwnRequest: boolean
  canDecide: boolean
  cannotDecideReason: string | null
  exceptionPending: boolean
  minExceptionJustification: number
  canCancel: boolean
  open: boolean
}

export const checkGuests = (guests: GuestRow[], signal?: AbortSignal) =>
  request<CheckResult>(v1('/guests/check'), { method: 'POST', body: { guests }, signal })

export const submitGuestRequest = (guests: GuestRow[], justification: string) =>
  request<GuestRequest>(v1('/guest-requests'), { method: 'POST', body: { guests, justification } })

/** The caller's own guest creation requests, newest first (whatever their status). */
export const getMyGuestRequests = (signal?: AbortSignal) =>
  request<{ items: GuestRequest[] }>(v1('/guest-requests/mine'), { signal })

export const getGuestRequestApprovals = (signal?: AbortSignal) =>
  request<{ items: GuestRequest[] }>(v1('/guest-requests/approvals'), { signal })

export const getGuestRequest = (id: string, signal?: AbortSignal) =>
  request<GuestRequest>(v1(`/guest-requests/${encodeURIComponent(id)}`), { signal })

export const approveGuestRequest = (id: string, comment: string, exclude: string[], terms?: TermsAcceptance) =>
  request<GuestRequest>(v1(`/guest-requests/${encodeURIComponent(id)}/approve`), {
    method: 'POST',
    body: { comment: comment || null, exclude, terms: terms ?? null },
  })

export const rejectGuestRequest = (id: string, text: string) =>
  request<GuestRequest>(v1(`/guest-requests/${encodeURIComponent(id)}/reject`), { method: 'POST', body: { text } })

/** Approve by override (a Service Administrator, where the setting allows it); justification required. */
export const overrideGuestRequest = (id: string, justification: string) =>
  request<GuestRequest>(v1(`/guest-requests/${encodeURIComponent(id)}/override`), {
    method: 'POST',
    body: { justification },
  })

export const cancelGuestRequest = (id: string) =>
  request<GuestRequest>(v1(`/guest-requests/${encodeURIComponent(id)}/cancel`), { method: 'POST' })

// --- guest inventory and management ------------------------------------------------------------------

export interface GuestFlag {
  kind: string
  text: string
  at: string
}

/** One way a guest has access to a workspace. */
export interface GuestAccessPath {
  kind: 'direct' | 'sharepoint-group' | 'microsoft365-group' | 'inherited' | 'recorded'
  label: string
  /** In words, naming the group where there is one. */
  detail: string
  group: string | null
  role: string
  /** Whether RENORYS itself can take this access away. */
  removable: boolean
}

/** A way in that RENORYS doesn't remove, and what has to be done instead. */
export interface GuestAccessStep {
  kind: GuestAccessPath['kind']
  label: string
  detail: string
  how: string
}

/** A workspace the guest reaches: listed once, with every way in. */
export interface GuestWorkspace {
  workspaceId: string
  name: string
  type: string
  classification: string
  role: string
  source: string
  owners: string[]
  paths: GuestAccessPath[]
  cantRemove: GuestAccessStep[]
}

/** An access removal a sponsor asked for that people still have to carry out. */
export interface GuestAccessFollowUp {
  id: string
  workspaceId: string
  workspaceName: string
  askedBy: string
  askedAt: string
  askedOf: string[]
  steps: string[]
  problems: string[]
  escalatedAt: string | null
}

export interface GovernedGuest {
  id: string
  email: string
  displayName: string
  firstName: string
  lastName: string
  organisation: string
  primarySponsor: string
  secondarySponsor: string
  userId: string | null
  /** `Not sent`, `PendingAcceptance`, `Accepted`, or `Account not found`. */
  invitation: string | null
  enabled: boolean | null
  /** When the last invitation was sent, and what Microsoft Graph answered (never the email's delivery). */
  invitedAt?: string | null
  graphInvitation?: { invitationId: string | null; status: string; userId: string; at: string; resend: boolean } | null
  source: string
  createdAt: string
  lastRenewedAt: string | null
  nextRenewalDue: string | null
  justification: string
  flags: GuestFlag[]
  /** `Active`, `Renewal Due`, `Renewal Pending` or `Renewal Overdue`. */
  renewalStatus: string
  /** Never a made-up value: null with the reason while sign-in activity can't be read. */
  lastSignIn: string | null
  /** Why there's no date: sign-in unavailable (never inactivity), or none recorded. */
  lastSignInNote: string | null
  /** False: sign-in activity can't be read (permission or licence); never treated as inactivity. */
  signInAvailable: boolean
  inactiveDays: number | null
  /** No sign-in for at least the policy's inactivity threshold. */
  inactive: boolean
  inactivityThresholdDays: number
  /** Set when RENORYS disabled the guest: the sponsors can renew it until `until`. */
  recovery: { since: string; until: string; reason: string } | null
  deletedFromEntraAt: string | null
  /** What the workspace list covers (and doesn't). */
  workspaceCoverage: string
  workspaceCount?: number
  renewalOpen: boolean
  snoozedUntil: string | null
  renewals: { at: string; by: string; kept: string[]; removed: string[]; removalAsked: string[]; outcomes?: { workspaceId: string; name: string; result: 'removed' | 'partly' | 'asked'; removed: string[]; followUp: string[] }[]; note: string | null }[]
  events: { at: string; actor: string; action: string; detail?: string }[]
  isSponsor?: boolean
  workspaces?: GuestWorkspace[]
  accessFollowUps?: GuestAccessFollowUp[]
  pendingActions: string[]
  /** A change of sponsors waiting for both nominated sponsors (or done by override); only on the guest's own page. */
  sponsorChange?: SponsorChange | null
}

/** A change of a guest's sponsors: both nominated sponsors approve it, the requester too when nominated. */
export interface SponsorChange {
  id: string
  type: string
  family: 'sponsor-change'
  guestId: string
  guestEmail: string
  guestName: string
  requester: string
  previous: string[]
  primary: string
  secondary: string
  reason: string
  status: string
  stages: ApprovalStageView[]
  outstanding: { label: string; who: string[]; requesterApproved: boolean }[]
  waitingOn: string[]
  events: { at: string; actor: string | null; action: string; detail?: string }[]
  approvalProgress?: ApprovalProgress | null
  createdAt: string
  updatedAt: string
  isOwnRequest: boolean
  canDecide: boolean
  cannotDecideReason: string | null
  canCancel: boolean
  open: boolean
  canOverride?: boolean
  overrideReason?: string | null
}

export interface GuestInventory {
  items: GovernedGuest[]
  scope: 'mine' | 'all'
  isAdmin: boolean
  policy: { periodDays: number; invitations: boolean; secondSponsorRequired: boolean; disableEnforced: boolean }
}

export interface DirectoryGuest {
  id: string
  displayName: string
  email: string
  enabled: boolean
  invitation: string | null
  created: string | null
  organisation: string
}

export const getGuests = (scope: 'mine' | 'all', q: string, status: string, signal?: AbortSignal) => {
  const params = new URLSearchParams({ scope })
  if (q) params.set('q', q)
  if (status) params.set('status', status)
  return request<GuestInventory>(v1(`/guests?${params}`), { signal })
}

export const getGuest = (id: string, signal?: AbortSignal) =>
  request<GovernedGuest>(v1(`/guests/${encodeURIComponent(id)}`), { signal })

export const changeGuestSponsors = (id: string, primary: string, secondary: string, reason: string) =>
  request<GovernedGuest>(v1(`/guests/${encodeURIComponent(id)}/sponsors`), {
    method: 'POST',
    body: { primary, secondary: secondary || null, reason },
  })

/** Sponsor changes waiting on this person's own nomination. */
export const getSponsorChangeApprovals = (signal?: AbortSignal) =>
  request<{ items: SponsorChange[] }>(v1('/guest-sponsor-changes/approvals'), { signal })

export const getSponsorChange = (id: string, signal?: AbortSignal) =>
  request<SponsorChange>(v1(`/guest-sponsor-changes/${encodeURIComponent(id)}`), { signal })

export const approveSponsorChange = (id: string, comment?: string, terms?: TermsAcceptance) =>
  request<SponsorChange>(v1(`/guest-sponsor-changes/${encodeURIComponent(id)}/approve`), {
    method: 'POST',
    body: { comment: comment || null, terms: terms ?? null },
  })

export const rejectSponsorChange = (id: string, text: string) =>
  request<SponsorChange>(v1(`/guest-sponsor-changes/${encodeURIComponent(id)}/reject`), { method: 'POST', body: { text } })

/** Approve by override (a Service Administrator, where the setting allows it); justification required. */
export const overrideSponsorChange = (id: string, justification: string) =>
  request<SponsorChange>(v1(`/guest-sponsor-changes/${encodeURIComponent(id)}/override`), {
    method: 'POST',
    body: { justification },
  })

export const cancelSponsorChange = (id: string) =>
  request<SponsorChange>(v1(`/guest-sponsor-changes/${encodeURIComponent(id)}/cancel`), { method: 'POST' })

export const inviteGuest = (id: string) =>
  request<{ status: string; result: string; guest: GovernedGuest }>(v1(`/guests/${encodeURIComponent(id)}/invite`), {
    method: 'POST',
  })

export const getDirectoryGuests = (q: string, signal?: AbortSignal) =>
  request<{ items: DirectoryGuest[] }>(v1(`/guests/directory${q ? `?q=${encodeURIComponent(q)}` : ''}`), { signal })

export const enrolGuests = (userIds: string[], primary: string, secondary: string, reason: string) =>
  request<unknown>(v1('/guests/enrol'), {
    method: 'POST',
    body: { userIds, primary, secondary: secondary || null, reason },
  })

// --- guest renewal --------------------------------------------------------------------------------------

export interface GuestRenewal extends GovernedGuest {
  workspaces: GuestWorkspace[]
  /** `flag`: can't be nominated today (excluded, technical identity); shown for review, doesn't block renewal. */
  sponsorChecks: { role: string; upn: string; problem: string | null; flag?: string | null }[]
  secondSponsorRequired: boolean
  progress: { stage?: string; decisions?: Record<string, 'keep' | 'remove'>; snoozedUntil?: string }
  periodText: string
  nextIfRenewedNow: string
  recoveryDays: number
  deadlineAction: 'record' | 'disable'
  disableEnforced: boolean
  deleteEnforced: boolean
}

const guestPath = (id: string, rest = '') => v1(`/guests/${encodeURIComponent(id)}/renewal${rest}`)

export const getGuestRenewal = (id: string, signal?: AbortSignal) => request<GuestRenewal>(guestPath(id), { signal })

export const saveGuestRenewal = (id: string, stage: string, decisions: Record<string, string>) =>
  request<GuestRenewal>(guestPath(id), { method: 'POST', body: { stage, decisions } })

export const completeGuestRenewal = (id: string, decisions: Record<string, string>, note: string, terms?: TermsAcceptance) =>
  request<GuestRenewal>(guestPath(id, '/complete'), { method: 'POST', body: { decisions, note: note || null, terms: terms ?? null } })

export const snoozeGuestRenewal = (id: string) => request<GuestRenewal>(guestPath(id, '/snooze'), { method: 'POST' })

export const notResponsibleForGuest = (id: string, text: string) =>
  request<unknown>(guestPath(id, '/not-responsible'), { method: 'POST', body: { text } })

/** The invitation link (Microsoft Graph inviteRedeemUrl), asked afresh, never stored; its issue is audited. */
export const getInvitationLink = (id: string) =>
  request<{ url: string; email: string; invitationId: string | null }>(
    v1(`/guests/${encodeURIComponent(id)}/invitation-link`),
    { method: 'POST' },
  )

/** Delete the record of a guest never created in Entra ID; refused otherwise. Its history goes to the audit log. */
export const deleteGuestRecord = (id: string, text: string) =>
  request<{ deleted: string; email: string }>(v1(`/guests/${encodeURIComponent(id)}/delete-record`), {
    method: 'POST',
    body: { text },
  })

export const disableGuest = (id: string, text: string) =>
  request<GovernedGuest>(v1(`/guests/${encodeURIComponent(id)}/disable`), { method: 'POST', body: { text } })

export const enableGuest = (id: string, text: string) =>
  request<GovernedGuest>(v1(`/guests/${encodeURIComponent(id)}/enable`), { method: 'POST', body: { text } })

export const askGuestRemoval = (id: string, text: string) =>
  request<unknown>(guestPath(id, '/remove-request'), { method: 'POST', body: { text } })

// --- workspace renewal ------------------------------------------------------------------------------------

export interface RenewalTask {
  id: string
  kind: 'workspace' | 'guest' | 'owner'
  title: string
  subtitle: string
  status: string
  due: string | null
  view: 'workspace-renewal' | 'guest-renewal'
  target: string
  /** Workspace renewals: locked (and how), so the Business Owner raises a Service Desk ticket. */
  locked?: boolean
  lockStatus?: string
  /** Guest renewals: the facts a sponsor decides on. */
  lastSignIn?: string | null
  lastSignInNote?: string | null
  signInAvailable?: boolean
  inactiveDays?: number | null
  inactive?: boolean
  workspaceCount?: number
  workspaces?: string[]
  primarySponsor?: string
  secondarySponsor?: string
  invitation?: string | null
  recoveryUntil?: string | null
}

export interface OwnerCheck {
  upn: string
  position: 'Primary' | 'Secondary'
  /** null: the directory couldn't be asked (never guessed invalid). */
  valid: boolean | null
  problem: string | null
  /** Couldn't be nominated today (external guest, technical identity, excluded). For attention only:
   *  the owner isn't removed and the workspace's state doesn't change. */
  flag?: string | null
  replacement?: { id: string; subject: string; status: string } | null
}

export interface RenewalPerson {
  /** The removal handle the API accepts. */
  key: string
  name: string
  email: string | null
  source: string
  guest: boolean
  removable: boolean
  notRemovable: string | null
  valid: boolean | null
  problem: string | null
  /** A Business Owner who couldn't be nominated today; flagged for review, never removed for it. */
  flag?: string | null
}

export interface WorkspaceRenewal {
  workspaceId: string
  name: string
  type: string
  url: string | null
  division: string | null
  classification: string
  classificationCode: string | null
  minimumOwners: number
  owners: OwnerCheck[]
  ownerState: 'valid' | 'one-invalid' | 'none-valid' | 'unknown'
  ownerStateLabel: string
  lastRenewal: string | null
  lastRenewedBy: string | null
  due: string | null
  deadline: string | null
  status: string
  snoozedUntil: string | null
  lock: {
    locked: boolean
    status: string
    reasons: string[]
    note: string | null
    /** Locked in SharePoint now (not pending, not temporarily unlocked). */
    inForce?: boolean
    applied?: boolean
    /** When a temporary unlock ends (ISO), while one is running. */
    temporaryUntil?: string | null
    /** The customer's Service Desk instructions (cleaned HTML), while locked. */
    serviceDesk?: string | null
  }
  policy: { classification: string | null; period: string; version: number; action: string }
  consequence: string
  reviewExceptions: { label: string; reason: string }[]
  people: {
    sections: { key: 'owners' | 'members' | 'visitors'; title: string; level: string; people: RenewalPerson[] }[]
    /** Groups with access, kept or removed as a whole (28 Dec 2026). Removing one revokes only this workspace's
     *  assignment: never the Entra group, its membership or other workspaces. ``key`` null: can't be removed here. */
    groups: RenewalGroup[]
    invalid: number
    truncated: boolean
    live: boolean
    error: string | null
  }
  /** Unique permissions, item by item, for the owner's decision (controlled ownership, 27 Dec 2026). */
  permissions: RenewalPermissions
  /** Completing it is the only way the workspace is certified (one Renewal & Recertification process). */
  canRenew: boolean
  canManage: boolean
  lastCompleted: { at: string; by: string; nextDue: string | null } | null
}

export interface RenewalPermissionItem {
  /** `library|path`: what a decision is recorded against. */
  key: string
  library: string
  path: string
  kind: 'library' | 'folder' | 'file' | 'list' | 'list item'
  url: string
  comparedWith: string
  who: string[]
  whoCount: number
  differences: string[]
}

export interface RenewalPermissions {
  /** When the scan the items come from completed (ISO); null when there is none. */
  scannedAt: string | null
  fresh: boolean
  /** A fresh scan is running in the background; reopen the renewal to see its results. */
  refreshing: boolean
  failed: boolean
  uniqueCount: number | null
  items: RenewalPermissionItem[]
  listed: number
  notListed: number
  truncated: boolean
  /** The organisation's Service Desk instructions (cleaned HTML). */
  serviceDesk: string
  freshForHours: number
}

export type PermissionDecision = { decision: 'appropriate' | 'remediation'; note?: string; ticket?: string }

export const getRenewalTasks = (signal?: AbortSignal) =>
  request<{ items: RenewalTask[] }>(v1('/renewals/tasks'), { signal })

const wsPath = (id: string, rest = '') => v1(`/workspaces/${encodeURIComponent(id)}/renewal${rest}`)

export const getWorkspaceRenewal = (id: string, signal?: AbortSignal) => request<WorkspaceRenewal>(wsPath(id), { signal })

export const snoozeWorkspaceRenewal = (id: string) => request<WorkspaceRenewal>(wsPath(id, '/snooze'), { method: 'POST' })

export const nominateOwner = (id: string, replaces: string, subject: string, reason: string) =>
  request<WorkspaceRenewal>(wsPath(id, '/owner'), { method: 'POST', body: { replaces, subject, reason } })

export const completeWorkspaceRenewal = (
  id: string,
  body: {
    remove: string[]
    classification: { decision: string; to?: string; reason?: string }
    notes?: string | null
    permissions?: Record<string, PermissionDecision>
  },
) =>
  request<{ review: Record<string, unknown>; renewal: { removed: string[]; invalidRemoved: string[]; nextDue: string | null } }>(
    wsPath(id, '/complete'),
    { method: 'POST', body },
  )

// --- Administration: workspace renewal and ownership -------------------------------------------------------

export type OversightView = 'all' | 'upcoming' | 'overdue' | 'invalid-owners' | 'no-valid-owners' | 'locked'

export interface OversightRow {
  id: string
  name: string
  url: string | null
  type: string
  division: string
  label: string
  classification: string | null
  externalSharing: string
  primaryOwner: OwnerCheck | null
  secondaryOwner: OwnerCheck | null
  ownerState: WorkspaceRenewal['ownerState']
  ownerStateLabel: string
  ownersCheckedAt: string | null
  lastRenewal: string | null
  nextRenewal: string | null
  renewalStatus: string
  invalidUsers: number | null
  invalidUsersAt: string | null
  locked: boolean
  lockStatus: string
  lockReasons: string[]
  lockNote: string | null
  lockHistory?: { at: string; by: string; what: string; detail: string }[]
  lockResolved?: string[]
  lockApplied?: boolean
  temporaryUnlock?: { from: string; until: string; ticket: string | null; by: string; source: 'renorys' | 'external'; justification: string } | null
  ownerRemediation?: { since: string; until: string; expired: boolean } | null
  /** Service Administrators only: unlock and override the ownership approval. */
  canUnlock?: boolean
  unlockDays?: { default: number; max: number }
}

export interface Oversight {
  counts: Record<OversightView, number>
  view: OversightView
  total: number
  offset: number
  limit: number
  items: OversightRow[]
  ownersCheckedAt: string | null
  enforcement: { workspaceLock: boolean; guestDisable: boolean }
}

const ovPath = (id = '', rest = '') => v1(`/workspace-oversight${id ? `/${encodeURIComponent(id)}` : ''}${rest}`)

export const getOversight = (view: OversightView, q: string, offset: number, signal?: AbortSignal) => {
  const params = new URLSearchParams({ view, offset: String(offset), limit: '50' })
  if (q.trim()) params.set('q', q.trim())
  return request<Oversight>(`${ovPath()}?${params}`, { signal })
}

export const getOversightRow = (id: string, signal?: AbortSignal) => request<OversightRow>(ovPath(id), { signal })

export const checkOwnersNow = (id: string) => request<OversightRow>(ovPath(id, '/check'), { method: 'POST' })

export const escalateWorkspace = (id: string, text: string) =>
  request<OversightRow & { escalatedTo: string[] }>(ovPath(id, '/escalate'), { method: 'POST', body: { text } })

export const lockWorkspace = (id: string, text: string) =>
  request<OversightRow>(ovPath(id, '/lock'), { method: 'POST', body: { text } })

/** Service Administrators only: against a Service Desk ticket; temporary while a renewal or owner replacement is outstanding. */
export const unlockWorkspace = (id: string, ticket: string, justification: string, days?: number) =>
  request<OversightRow>(ovPath(id, '/unlock'), { method: 'POST', body: { ticket, justification, days } })

/** Service Administrators only: assign a replacement Business Owner without approval, and optionally unlock. */
export const overrideOwner = (
  id: string,
  body: { subject: string; replaces: string | null; justification: string; unlock: boolean; ticket?: string; days?: number },
) => request<OversightRow>(ovPath(id, '/owner-override'), { method: 'POST', body })

// --- Settings: workspace locking and Service Desk instructions ------------------------------------------------

export interface LockSettings {
  temporaryUnlockDays: number
  temporaryUnlockMaxDays: number
  ownerRemediationDays: number
  classificationRemediationDays: number
  serviceDeskInstructions: string
  canChange: boolean
  ceilingDays: number
  defaultInstructions: string
}

export const getLockSettings = (signal?: AbortSignal) => request<LockSettings>(v1('/governance/lock-settings'), { signal })

export const saveLockSettings = (
  body: Partial<Omit<LockSettings, 'canChange' | 'ceilingDays' | 'defaultInstructions'>> & { reason: string },
) => request<LockSettings>(v1('/governance/lock-settings'), { method: 'PUT', body })

export interface LifecycleRun {
  source: 'job' | 'api'
  at: string
  ms: number
  outcome: 'succeeded' | 'failed' | 'skipped'
  failed: string[]
}

export interface LifecycleRuns {
  last: Partial<Record<'job' | 'api', LifecycleRun>>
  runs: LifecycleRun[]
}

/** The last lifecycle passes (scheduled job and the API's background loop): Service Administrators. */
export const getLifecycleRuns = (signal?: AbortSignal) => request<LifecycleRuns>(v1('/governance/lifecycle-runs'), { signal })

export const remediateOwner = (id: string, subject: string, replaces: string | null, reason: string) =>
  request<OversightRow>(ovPath(id, '/owner'), { method: 'POST', body: { subject, replaces, reason } })

// --- lifecycle policies ------------------------------------------------------------------------------------

export type Unit = 'hours' | 'days' | 'months'
export interface Duration {
  value: number
  unit: Unit
}

export interface Schedule {
  period: Duration
  leadTime: Duration
  notices: number
  interval: Duration
  grace: Duration
  overdueInterval: Duration
  action: string
  /** Workspaces only: the SharePoint lock state used when the action is "lock". */
  lockMode?: 'NoAccess' | 'ReadOnly'
}

export interface LifecyclePolicy {
  version?: number
  updatedAt?: string
  updatedBy?: string
  workspace: Record<'Internal' | 'Confidential' | 'Strictly Confidential' | 'External Limited', Schedule>
  workspaceEscalation: string[]
  guest: Schedule & {
    allowedDomains: string[]
    blockedDomains: string[]
    invitations: boolean
    protected: string[]
    /** Days without a successful sign-in before a guest is disabled (sign-in that can't be read never counts). */
    inactivityDays: number
    /** Days a sponsor has to renew a guest RENORYS disabled, before it is deleted. */
    recoveryDays: number
  }
  guestEscalation: string[]
  /** Whether locks, disablements and deletions are carried out in Microsoft 365 (off: recorded as pending). */
  enforcement: { workspaceLock: boolean; guestDisable: boolean; guestDelete: boolean }
}

export interface PolicyHistoryEntry {
  version: number
  at: string
  by: string
  reason: string
  changes: string[]
}

export interface PolicyPage {
  policy: LifecyclePolicy
  history: PolicyHistoryEntry[]
  canChange: boolean
  timelines: Record<string, string[]>
  lockModes: string[]
}

export const getLifecyclePolicy = (signal?: AbortSignal) => request<PolicyPage>(v1('/lifecycle-policy'), { signal })

export const previewLifecyclePolicy = (policy: LifecyclePolicy, signal?: AbortSignal) =>
  request<{ valid: boolean; problem?: string; timelines?: Record<string, string[]> }>(v1('/lifecycle-policy/preview'), {
    method: 'POST',
    body: { policy, reason: 'preview' },
    signal,
  })

export const saveLifecyclePolicy = (policy: LifecyclePolicy, reason: string) =>
  request<{ policy: LifecyclePolicy; history: PolicyHistoryEntry[] }>(v1('/lifecycle-policy'), {
    method: 'PUT',
    body: { policy, reason },
  })

export interface RenewalGroup {
  key: string | null
  name: string
  /** Permission level: Full control, Edit or Read. */
  level: string
  /** Where the access comes from (a SharePoint group, or granted directly). */
  source: string
  kind: 'group'
  removable: boolean
  /** Why it can't be removed here, and the Service Desk route; null when it can. */
  notRemovable: string | null
  note: string
}
