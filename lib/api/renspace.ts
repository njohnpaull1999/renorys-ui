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
}

export interface GuestAccess {
  workspaces: GuestAccessWorkspace[]
  totals: { workspaces: number; withGuests: number; guests: number; notScanned: number }
}

export const getGuestAccess = (signal?: AbortSignal) => request<GuestAccess>(v1('/me/renspace/guests'), { signal })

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
