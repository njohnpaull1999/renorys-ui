import { request, v1 } from '@/lib/api/client'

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
  /** Workspaces in scope (matching the search, when there is one); `workspaces` holds the first of them. */
  total: number
}

export const getGuestAccess = (query?: string, signal?: AbortSignal) =>
  request<GuestAccess>(v1(`/me/renspace/guests${query ? `?q=${encodeURIComponent(query)}` : ''}`), { signal })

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
  steps: string[]
  canExecute: boolean
  blockedReason: string | null
  notes: string[]
  lastRun: { id: string; actor: string; startedAt: string; finishedAt: string | null; outcome: string; rolledBackAt: string | null } | null
  canRollBack: boolean
  /** For a site with no Microsoft 365 group: an assessment only. */
  standalone: {
    scanned: boolean
    scannedAt: string | null
    ownersGroups: string[]
    membersGroups: string[]
    directFullControl: string[]
    businessOwnersWithFullControl: string[]
    businessOwners: string[]
    uniquePermissions: number | null
    siteCollectionAdministrators: string[] | null
    technicalAdministrators: { technicalOwners: string[]; configuredSiteCollectionAdministrators: string[] }
    limitations: string[]
    recommended: string[]
  } | null
}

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
    designated: boolean
    archived: boolean
  }[]
}

export const getOwnershipWorkspaces = (query: string, signal?: AbortSignal) =>
  request<OwnershipWorkspaces>(v1(`/ownership/workspaces${query ? `?q=${encodeURIComponent(query)}` : ''}`), { signal })

/* --------------------------------------------- ownership and guest requests */

export type WorkspaceChangeKind =
  | 'owner-add' | 'owner-replace' | 'owner-remove' | 'owner-transfer' | 'guest-add' | 'guest-remove'

/**
 * A governed change to a workspace: its Business Owners or its guests. Nothing
 * changes until every stage is approved (removing a guest is the exception: it
 * only reduces access).
 */
export interface WorkspaceChange {
  id: string
  kind: WorkspaceChangeKind
  type: string
  family: 'ownership' | 'guest'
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
  stages: { key: string; label: string; decision: string | null; decidedBy: string | null; waitingOn?: string | null }[]
  events: { at: string; actor: string; action: string; detail: string }[]
  createdAt: string
  updatedAt: string
  isOwnRequest: boolean
  canDecide: boolean
  cannotDecideReason: string | null
  canCancel: boolean
  canRetry: boolean
  open: boolean
}

const changesUrl = (workspaceId: string) => v1(`/workspaces/${encodeURIComponent(workspaceId)}/changes`)
const changeUrl = (id: string) => v1(`/workspace-changes/${encodeURIComponent(id)}`)

export interface WorkspaceChangeInput {
  kind: WorkspaceChangeKind
  subject: string
  replaces?: string | null
  justification: string
  expiresDays?: number | null
}

export const requestWorkspaceChange = (workspaceId: string, body: WorkspaceChangeInput) =>
  request<WorkspaceChange>(changesUrl(workspaceId), { method: 'POST', body })

/** Only where the organisation's policy permits it; refused otherwise. */
export const administrativeWorkspaceChange = (workspaceId: string, body: WorkspaceChangeInput) =>
  request<WorkspaceChange>(`${changesUrl(workspaceId)}/administrative`, { method: 'POST', body })

export const getWorkspaceChanges = (workspaceId: string, family?: 'ownership' | 'guest', signal?: AbortSignal) =>
  request<{ items: WorkspaceChange[] }>(`${changesUrl(workspaceId)}${family ? `?family=${family}` : ''}`, { signal })

export const getWorkspaceChangeApprovals = (signal?: AbortSignal) =>
  request<{ items: WorkspaceChange[] }>(v1('/workspace-changes/approvals'), { signal })

export const getMyWorkspaceChanges = (signal?: AbortSignal) =>
  request<{ items: WorkspaceChange[] }>(v1('/workspace-changes/mine'), { signal })

export const approveWorkspaceChange = (id: string, comment?: string) =>
  request<WorkspaceChange>(`${changeUrl(id)}/approve`, { method: 'POST', body: { comment: comment || null } })

export const rejectWorkspaceChange = (id: string, text: string) =>
  request<WorkspaceChange>(`${changeUrl(id)}/reject`, { method: 'POST', body: { text } })

export const cancelWorkspaceChange = (id: string) =>
  request<WorkspaceChange>(`${changeUrl(id)}/cancel`, { method: 'POST' })

export const retryWorkspaceChange = (id: string) =>
  request<WorkspaceChange>(`${changeUrl(id)}/retry`, { method: 'POST' })
