import { request, v1 } from '@/lib/api/client'
import type { ApprovalProgress } from '@/lib/api/governance'
import type { TermsAcceptance } from '@/lib/api/terms'

/**
 * The signed-in person's RenSpace (`GET /me/renspace`): what the landing page
 * shows and which RenSpace pages the navigation offers them. Built by the
 * server from the same services as Home, the sidebar badges and My Requests,
 * so every figure agrees with the page it opens. Never a tenant-wide count.
 */

export interface RenSpaceCapabilities {
  /** Has, or can have, requests to decide: owns a workspace, or holds an approval permission. */
  approvals: boolean
  /** Has a review responsibility: owner, secondary owner or named reviewer of a workspace. */
  accessReviews: boolean
  /** Owns or administers a workspace whose guests they may review. */
  guestAccess: boolean
  /** Owns a registered workspace, or administers RenSpace: offered Manage Workspaces. */
  manageWorkspaces?: boolean
  /** Accountable for a workspace, or administers RenSpace: offered Certifications and Policy Violations. */
  governance?: boolean
  /** Administers RenSpace: offered the Guest Access list across workspaces. */
  guestOversight?: boolean
  /** May ask for guests and see the guests they sponsor (Guest Users). */
  guestUsers?: boolean
  /** Administers or reviews Workspaces governance (or is a Service Administrator): offered the governance
   *  overview pages (Access Reviews, Certifications, Policy Violations) in the navigation. */
  governanceOverview?: boolean
  /** May ask for a workspace. */
  createWorkspace: boolean
}

/** One row of a landing-page list. `view` is the page that acts on it. */
export interface RenSpaceItem {
  id: string
  title: string
  subtitle: string
  status: string
  /** `success` | `warning` | `danger` | `info` | `governance` | `neutral`. */
  tone: string
  view: string
  workspaceId: string | null
  /** The guest or workspace a renewal row opens on. */
  target?: string
}

export interface RenSpaceSummary {
  capabilities: RenSpaceCapabilities
  /** A key that is absent is not the person's to see; `null` means the source couldn't be read. */
  counters: {
    myWorkspaces: number | null
    sitesOwned: number | null
    teamsOwned: number | null
    myRequests: number
    actionsRequired: number
    pendingApprovals?: number
    reviewsDue?: number
    certificationsDue?: number
    violations?: number
    informationRequested?: number
  }
  /** The person's own requests that are still open. */
  requests: RenSpaceItem[]
  /** Requests waiting on this person's decision (empty for someone who approves nothing). */
  approvals: RenSpaceItem[]
  /** Access reviews due that this person may complete. */
  reviews: RenSpaceItem[]
}

export const getRenSpace = (signal?: AbortSignal) => request<RenSpaceSummary>(v1('/me/renspace'), { signal })

/* ------------------------------------------------------------- guest access */

export interface GuestAccessGuest {
  name: string
  upn: string
  /** The role or permission level the guest holds. */
  access: string
  /** How they hold it: directly, or through a named group. */
  via: string
  /** The Business Owner who asked for their access, where it was given by request. */
  sponsor: string | null
  /** When access given by request ends, if an end date was agreed. */
  expiresAt: string | null
  /** "Active", or that the workspace's policy doesn't permit it. */
  status: string
  /** Whether an owner can remove it here (membership RENORYS manages). */
  removable: boolean
  /** Why it can't be removed here, and what to do instead. */
  exception: string | null
}

export interface GuestAccessWorkspace {
  workspaceId: string
  name: string
  type: string
  sensitivity: string
  /** The workspace's external sharing setting, in words. */
  sharing: string
  /** False when the workspace's policy doesn't allow guests at all. */
  guestsAllowed: boolean
  guests: GuestAccessGuest[]
  /** When the permissions these guests come from were last read; null if never. */
  scannedAt: string | null
  canReview: boolean
  reviewDue: string | null
  /** A Business Owner of the workspace (and it isn't archived). */
  canManage: boolean
  /** May ask for a guest to be given access: an owner, and the workspace's policy allows guests. */
  canRequestGuest: boolean
  /** Why guests can't be given access to this workspace, or null. */
  guestBlock: string | null
  approvedDomains: string[]
  /** Open guest requests for this workspace. */
  pending: {
    id: string
    kind: WorkspaceChangeKind
    subject: string
    subjectName: string | null
    status: string
    requester: string
    error: string | null
    canCancel: boolean
  }[]
}

export interface GuestAccess {
  workspaces: GuestAccessWorkspace[]
  totals: { workspaces: number; withGuests: number; guests: number; notScanned: number }
  /** Workspaces in scope (matching the search, when there is one); `workspaces` holds one page of them. */
  total: number
  /** Where this page starts, and the most rows a page holds. The server pages; the browser never holds the rest. */
  offset: number
  limit: number
}

export const getGuestAccess = (query?: string, offset = 0, signal?: AbortSignal) => {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (offset > 0) params.set('offset', String(offset))
  const qs = params.toString()
  return request<GuestAccess>(v1(`/me/renspace/guests${qs ? `?${qs}` : ''}`), { signal })
}

/* ---------------------------------------------------------------- ownership */

export interface OwnershipPerson {
  id: string
  name: string
  upn: string | null
}

/**
 * Business and technical ownership of one workspace
 * (`GET /workspaces/{id}/ownership`). A Business Owner is accountable in
 * RENORYS; native Microsoft 365 ownership is a separate thing, and `enforced`
 * says whether this deployment actually separates them.
 */
export interface WorkspaceOwnership {
  workspaceId: string
  model: 'native' | 'business'
  /** False when Business Owners still hold native Microsoft 365 ownership; `notes` says why. */
  enforced: boolean
  state: 'not-enforced' | 'compliant' | 'reconciliation-required' | 'unknown'
  primaryOwner: string | null
  secondaryOwners: string[]
  /** How a Business Owner holds access in Microsoft 365 under the model in force. */
  businessOwnerAccess: string
  technicalOwners: OwnershipPerson[]
  businessOwnersWithNativeOwnership: OwnershipPerson[]
  otherNativeOwners: OwnershipPerson[]
  /** What a reconciliation would do, in order. */
  actions: string[]
  notes: string[]
  canReconcile: boolean
  /** For administrators: why this workspace can't be reconciled now. */
  reconcileBlocked: string | null
  history: { at: string; actor: string; action: string; detail: string }[]
  /** Site collection administrators: returned to administrators only (Administration), null for anyone
   *  else or when SharePoint couldn't be read. Never shown in the Members view. */
  siteCollectionAdministrators?: OwnershipPerson[] | null
}

const ownershipUrl = (workspaceId: string) => v1(`/workspaces/${encodeURIComponent(workspaceId)}/ownership`)

export const getWorkspaceOwnership = (workspaceId: string, signal?: AbortSignal) =>
  request<WorkspaceOwnership>(ownershipUrl(workspaceId), { signal })

/** Administrators only, and only for a workspace the deployment has designated. */
export const reconcileWorkspaceOwnership = (workspaceId: string) =>
  request<WorkspaceOwnership>(`${ownershipUrl(workspaceId)}/reconcile`, { method: 'POST' })

/** Administrators only: what a reconciliation would change, before anything is changed. */
export interface OwnershipPreview {
  workspaceId: string
  workspaceName: string
  state: WorkspaceOwnership['state']
  enforced: boolean
  model: string
  groupConnected: boolean
  existingNativeOwners: { name: string; upn: string | null; kind: string }[]
  businessOwners: { upn: string; role: string }[]
  proposedNativeOwners: { name: string; upn: string | null; kind: string }[]
  membershipChanges: string[]
  accessImpact: string[]
  policyExceptions: string[]
  rollbackActions: string[]
  /**
   * Members' sharing, access requests and the Team's private channel setting, read now, where the
   * business model applies to the workspace (a pilot). Empty elsewhere.
   */
  nativeControls?: { key: string; label: string; state: 'In place' | 'Not in place' | 'Not read' | 'Not applicable'; detail: string }[]
  steps: string[]
  canExecute: boolean
  blockedReason: string | null
  notes: string[]
  lastRun: { id: string; actor: string; startedAt: string; finishedAt: string | null; outcome: string; rolledBackAt: string | null } | null
  canRollBack: boolean
  /**
   * For a standalone SharePoint site (no Microsoft 365 group): its privileged access as read
   * from SharePoint. Null for a group-connected workspace, and for a site SharePoint can't be
   * reached for.
   */
  standalone: {
    /** False: SharePoint couldn't be read, so the lists below are empty because nothing is known. */
    read: boolean
    ownersGroup: { title: string; members: StandalonePrincipal[] } | null
    membersGroup: { title: string; count: number } | null
    directFullControl: StandalonePrincipal[]
    otherFullControlGroups: string[]
    /** Null: they couldn't be read. Shown and never changed. */
    siteCollectionAdministrators: StandalonePrincipal[] | null
    businessOwnersInOwnersGroup: string[]
    businessOwnersWithDirectFullControl: string[]
    businessOwnersWhoAreSiteAdministrators: string[]
    businessOwnersNotInMembersGroup: string[]
    /** Privilege RENORYS reports and doesn't change, which stops the site being separated. */
    undermining: string[]
    requiredPermissions: string[]
    limitations: string[]
  } | null
}

export interface StandalonePrincipal {
  name: string
  upn: string | null
  group: boolean
}

/** One configured technical ownership identity, checked against the directory (reads only). */
export interface TechnicalIdentity {
  configured: string
  suppliedAs: 'UPN' | 'object ID'
  /** Null: the directory couldn't be read. */
  found: boolean | null
  displayName: string | null
  upn: string | null
  objectId: string | null
  accountEnabled: boolean | null
  guest: boolean | null
  problems: string[]
}

export interface TechnicalIdentities {
  model: string
  enforced: boolean
  unenforcedReason: string | null
  /** The deployment setting that holds the identities: a name, never a credential. */
  setting: string
  identities: TechnicalIdentity[]
}

export const getTechnicalIdentities = (signal?: AbortSignal) =>
  request<TechnicalIdentities>(v1('/ownership/technical-identities'), { signal })

export const getOwnershipPreview = (workspaceId: string, signal?: AbortSignal) =>
  request<OwnershipPreview>(`${ownershipUrl(workspaceId)}/preview`, { signal })

export const rollbackWorkspaceOwnership = (workspaceId: string) =>
  request<WorkspaceOwnership>(`${ownershipUrl(workspaceId)}/rollback`, { method: 'POST' })

/** The administrator's list: registered workspaces in scope, from RENORYS's records only. */
export interface OwnershipWorkspaces {
  model: string
  enforced: boolean
  unenforcedReason: string | null
  /** Identities, never credentials. */
  technicalOwners: string[]
  designatedWorkspaces: number | 'all'
  total: number
  items: {
    workspaceId: string
    name: string
    type: string
    sensitivity: string
    division: string | null
    primaryOwner: string | null
    businessOwners: number
    groupConnected: boolean
    /** A SharePoint site with no Microsoft 365 group, whose own groups RENORYS can read. */
    standalone: boolean
    designated: boolean
    archived: boolean
  }[]
}

export const getOwnershipWorkspaces = (query: string, signal?: AbortSignal) =>
  request<OwnershipWorkspaces>(v1(`/ownership/workspaces${query ? `?q=${encodeURIComponent(query)}` : ''}`), { signal })

/* --------------------------------------------- ownership and guest requests */

export type WorkspaceChangeKind =
  | 'owner-add' | 'owner-replace' | 'owner-remove' | 'owner-transfer' | 'guest-add' | 'guest-remove' | 'classification-change'

/**
 * A governed change to a workspace: its Business Owners or its guests. Nothing
 * changes until every stage is approved (removing a guest is the exception: it
 * only reduces access).
 */
export interface WorkspaceChange {
  id: string
  kind: WorkspaceChangeKind
  type: string
  family: 'ownership' | 'guest' | 'classification'
  /** Classification changes: from and to. */
  from?: string | null
  to?: string | null
  certification?: ClassificationCertification | null
  workspaceId: string
  workspaceName: string
  requester: string
  subject: string
  subjectName: string | null
  replaces: string | null
  /** What the change does, in words. */
  summary: string
  justification: string
  sponsor: string | null
  expiresAt: string | null
  status: 'Awaiting Approval' | 'Approved' | 'Completed' | 'Rejected' | 'Cancelled' | 'Failed'
  error: string | null
  administrative: boolean
  /** The stage now waiting is an administrator exception: approving it needs a justification. */
  exceptionPending: boolean
  /** It was approved as an administrator exception. */
  exception: boolean
  minExceptionJustification: number
  stages: { key: string; label: string; approver?: string | null; decision: string | null; decidedBy: string | null; waitingOn?: string | null }[]
  events: { at: string; actor: string; action: string; detail: string }[]
  createdAt: string
  updatedAt: string
  isOwnRequest: boolean
  canDecide: boolean
  cannotDecideReason: string | null
  canCancel: boolean
  canRetry: boolean
  open: boolean
  /** Who may decide the stage now waiting: named people, groups whose members may, and `none` when
   *  nobody but the people involved could (the request is then refused when asked). */
  waitingOn?: { stage: string; people: string[]; groups: string[]; none: boolean } | null
  /** A Business Owner addition or replacement: both nominated owners approve it, the Primary first. */
  nominated?: boolean
  approvalProgress?: ApprovalProgress | null
  /** A sole owner's replacement: the Secondary Business Owner nominated with it. */
  secondary?: string | null
  secondaryName?: string | null
}

const changesUrl = (workspaceId: string) => v1(`/workspaces/${encodeURIComponent(workspaceId)}/changes`)
const changeUrl = (id: string) => v1(`/workspace-changes/${encodeURIComponent(id)}`)

export interface WorkspaceChangeInput {
  kind: WorkspaceChangeKind
  subject: string
  replaces?: string | null
  /** Replacing the sole Business Owner: the Secondary Business Owner nominated in the same request. */
  secondary?: string | null
  justification: string
  expiresDays?: number | null
}

export const requestWorkspaceChange = (workspaceId: string, body: WorkspaceChangeInput) =>
  request<WorkspaceChange>(changesUrl(workspaceId), { method: 'POST', body })

/** Only where the organisation's policy permits it; refused otherwise. */
export const administrativeWorkspaceChange = (workspaceId: string, body: WorkspaceChangeInput) =>
  request<WorkspaceChange>(`${changesUrl(workspaceId)}/administrative`, { method: 'POST', body })

/* --------------------------------------------- classification change */

/** What a classification change does to the certification date (never restarts the clock). */
export interface ClassificationCertification {
  base: string
  baseKind: 'last certification' | 'creation date'
  interval: string
  due: string
  /** The new interval has already passed: certification is required at once, with a remediation period. */
  elapsed: boolean
  remediationDays: number
  remediationUntil: string | null
  recordedDue: string
}

export interface ClassificationOptions {
  workspaceId: string
  current: string
  name: string
  url: string | null
  canRequest: boolean
  /** An open classification change request, if any. */
  pending: string | null
  choices: { value: string; code: string; name: string; problems: string[]; certification: ClassificationCertification }[]
}

const classificationUrl = (workspaceId: string) => v1(`/workspaces/${encodeURIComponent(workspaceId)}/classification-change`)

export const getClassificationOptions = (workspaceId: string, signal?: AbortSignal) =>
  request<ClassificationOptions>(classificationUrl(workspaceId), { signal })

export const requestClassificationChange = (workspaceId: string, to: string, justification: string) =>
  request<WorkspaceChange>(classificationUrl(workspaceId), { method: 'POST', body: { to, justification } })

export const getWorkspaceChanges = (workspaceId: string, family?: 'ownership' | 'guest' | 'classification', signal?: AbortSignal) =>
  request<{ items: WorkspaceChange[] }>(`${changesUrl(workspaceId)}${family ? `?family=${family}` : ''}`, { signal })

export const getWorkspaceChangeApprovals = (signal?: AbortSignal) =>
  request<{ items: WorkspaceChange[] }>(v1('/workspace-changes/approvals'), { signal })

export const getMyWorkspaceChanges = (signal?: AbortSignal) =>
  request<{ items: WorkspaceChange[] }>(v1('/workspace-changes/mine'), { signal })

export const approveWorkspaceChange = (id: string, comment?: string, terms?: TermsAcceptance) =>
  request<WorkspaceChange>(`${changeUrl(id)}/approve`, { method: 'POST', body: { comment: comment || null, terms: terms ?? null } })

export const rejectWorkspaceChange = (id: string, text: string) =>
  request<WorkspaceChange>(`${changeUrl(id)}/reject`, { method: 'POST', body: { text } })

/** Approve by override (a Service Administrator, where the setting allows it); justification required. */
export const overrideWorkspaceChange = (id: string, justification: string) =>
  request<WorkspaceChange>(`${changeUrl(id)}/override`, { method: 'POST', body: { justification } })

export const cancelWorkspaceChange = (id: string) =>
  request<WorkspaceChange>(`${changeUrl(id)}/cancel`, { method: 'POST' })

export const retryWorkspaceChange = (id: string) =>
  request<WorkspaceChange>(`${changeUrl(id)}/retry`, { method: 'POST' })
