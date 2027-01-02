import type { GovernanceStatus } from '@/lib/api/my-workspaces'
import { request, v1 } from '@/lib/api/client'

/**
 * Find & Request Access (`services/api/app/api/routes/access_requests.py`):
 * search the central inventory, read a site's access options live, raise a
 * request, and decide one as an owner. The server decides who may see and do
 * what; these are thin calls.
 */

export type AccessStatus =
  | 'Awaiting Approval'
  | 'More Information Requested'
  | 'Approved'
  | 'Provisioning'
  | 'Completed'
  | 'Failed'
  | 'Rejected'
  | 'Cancelled'
  | 'Expired'

export interface AccessSearchItem {
  siteId: string
  name: string
  product: 'sharepoint' | 'teams'
  kind: string
  managed: boolean
  /** Managed, registered only, or enrolment pending (older APIs: absent). */
  governance?: GovernanceStatus
  division: string | null
  /** Only for sites the person can already open. */
  url: string | null
  currentRole: string | null
  accessState: 'has-access' | 'pending' | 'can-request'
  pendingRequestId: string | null
  /** How the access the person already has is held ("Visitor — IT-Group"). */
  accessVia?: string | null
  /** In the Team itself, not only its SharePoint site. */
  teamMember?: boolean
  isTeam?: boolean
  /** The RENORYS workspace, for a site the person can already open. */
  workspaceId?: string | null
}

export interface AccessOption {
  id: string
  kind: 'team-member' | 'group-member' | 'sharepoint-group'
  /** The group's own name, as Microsoft 365 has it. */
  label: string
  /** SharePoint permission levels, as read from the site. */
  levels: string[]
  role: 'Member' | 'Visitor' | string
  /** A Team's SharePoint group: the files, without joining the Team. */
  sharepointOnly: boolean
}

/** How a stage's deciders are found: a named person, the site's current owners, or delegated approvers. */
export type StageResolve = 'named' | 'site-owners' | 'delegated'

export interface AccessStage {
  key: string
  label: string
  /** The named approver, or "the site's owners" / "delegated approvers". */
  approver: string
  /** For a site-owner stage, the owners when the request was raised (who may decide is re-read live). */
  alternates: string[]
  resolve?: StageResolve
  /** How the decider was authorised (current site owner, or the delegating role and scope). */
  basis?: string | null
  decision: string | null
  decidedBy: string | null
  decidedAt: string | null
  /** What the approver wrote when deciding, if anything. */
  comment?: string | null
  current: boolean
}

export interface AccessRequest {
  id: string
  siteId: string
  siteName: string
  product: 'sharepoint' | 'teams'
  workspaceId: string | null
  requester: string
  requesterName: string | null
  /** Who gets the access: the guest for a request raised on their behalf, otherwise the requester. */
  requestedFor?: string
  requestedForName?: string | null
  /** 'self', 'internal' (another internal user) or 'guest'. */
  requestedForKind?: 'self' | 'internal' | 'guest'
  onBehalf?: boolean
  onBehalfOfGuest?: boolean
  requestedOption: AccessOption
  grantedOption: AccessOption | null
  justification: string
  durationDays: number | null
  status: AccessStatus
  createdAt: string
  updatedAt: string
  completedAt: string | null
  expiresAt: string | null
  /** Undecided requests expire on this date (the tenant's request expiry period). */
  respondBy?: string | null
  /** Expired without a decision, as opposed to granted access that ended. */
  requestExpired?: boolean
  /** The expired request this one asks again for. */
  resubmits?: string | null
  attempts: number
  lastError: string | null
  stages: AccessStage[]
  events: { at: string; actor: string; action: string; detail: string | null }[]
  canDecide: boolean
  cannotDecideReason: string | null
  canCancel: boolean
  canRespond: boolean
  canRetry: boolean
  canResubmit?: boolean
}

export interface SiteAccessOptions {
  site: AccessSearchItem
  currentAccess: string | null
  pendingRequest: AccessRequest | null
  options: AccessOption[]
  durations: (number | null)[]
  requester: { upn: string }
  requestable: boolean
  /**
   * On behalf of an existing guest: present for External Collaboration workspaces only. Options
   * and durations for the guest (guest access always ends); `reason` when the workspace's own
   * policy, or the caller, doesn't allow it.
   */
  /** On behalf of another internal user (any requestable site); `reason` when the caller may not. */
  internal?: {
    allowed: boolean
    reason: string | null
    options: AccessOption[]
    durations: (number | null)[]
  } | null
  guest?: {
    allowed: boolean
    reason: string | null
    options: AccessOption[]
    durations: number[]
    approvedDomains: string[]
  } | null
}

const one = (id: string) => v1(`/access-requests/${encodeURIComponent(id)}`)

export const searchAccess = (q: string, signal?: AbortSignal) =>
  request<{ items: AccessSearchItem[]; minLength: number }>(v1(`/access/search?q=${encodeURIComponent(q)}`), {
    signal,
  })

export const getAccessOptions = (siteId: string, signal?: AbortSignal) =>
  request<SiteAccessOptions>(v1(`/access/sites/${encodeURIComponent(siteId)}/options`), { signal })

export const raiseAccessRequest = (body: {
  siteId: string
  optionId: string
  justification: string
  durationDays: number | null
  /** Who the access is for when not the caller (UPN or object id). */
  onBehalfOf?: string
  /** Another internal user, or an existing Entra guest (External Collaboration workspaces only). */
  recipientType?: 'internal' | 'guest'
}) => request<AccessRequest>(v1('/access-requests'), { method: 'POST', body })

/** One request, with its stages and history: its requester, the people it's routed to, or an administrator. */
export const getAccessRequest = (id: string, signal?: AbortSignal) => request<AccessRequest>(one(id), { signal })

export const listMyAccessRequests = (signal?: AbortSignal) =>
  request<{ items: AccessRequest[] }>(v1('/access-requests/mine'), { signal })

export const listAccessApprovals = (signal?: AbortSignal) =>
  request<{ pending: AccessRequest[]; recent: AccessRequest[] }>(v1('/access-requests/approvals'), { signal })

export const getDecisionOptions = (id: string, signal?: AbortSignal) =>
  request<{ options: AccessOption[] }>(`${one(id)}/options`, { signal })

export const approveAccess = (id: string, optionId?: string | null, comment?: string | null) =>
  request<AccessRequest>(`${one(id)}/approve`, {
    method: 'POST',
    body: { optionId: optionId ?? null, comment: comment ?? null },
  })

/** Approve by override (a Service Administrator, where the setting allows it); justification required. */
export const overrideAccess = (id: string, justification: string) =>
  request<AccessRequest>(`${one(id)}/override`, { method: 'POST', body: { justification } })

export const rejectAccess = (id: string, reason: string) =>
  request<AccessRequest>(`${one(id)}/reject`, { method: 'POST', body: { text: reason } })

export const askMoreInfo = (id: string, question: string) =>
  request<AccessRequest>(`${one(id)}/more-info`, { method: 'POST', body: { text: question } })

export const respondMoreInfo = (id: string, answer: string) =>
  request<AccessRequest>(`${one(id)}/respond`, { method: 'POST', body: { text: answer } })

export const cancelAccessRequest = (id: string) => request<AccessRequest>(`${one(id)}/cancel`, { method: 'POST' })

/** Ask again for what a request that expired undecided asked for (a new request, checked afresh). */
export const resubmitAccessRequest = (id: string) =>
  request<AccessRequest>(`${one(id)}/resubmit`, { method: 'POST' })

export const retryAccessRequest = (id: string) => request<AccessRequest>(`${one(id)}/retry`, { method: 'POST' })

/** A site owner's stand-in for access requests, for a fixed period or until the owner ends it. */
export interface StandIn {
  owner: string
  delegate: string
  delegateName: string | null
  startedAt: string
  endsAt: string
}

export interface StandInView {
  /** The caller owns at least one site, so may name a stand-in. */
  canDelegate: boolean
  days: number
  delegation: StandIn | null
  coveringFor: StandIn[]
}

const STAND_IN = '/access-requests/delegation'

export const getStandIn = (signal?: AbortSignal) => request<StandInView>(v1(STAND_IN), { signal })

/** Name a stand-in (UPN or object id); replaces the one in force and starts the period again. */
export const nameStandIn = (delegate: string) =>
  request<StandInView>(v1(STAND_IN), { method: 'PUT', body: { delegate } })

export const endStandIn = () => request<StandInView>(v1(STAND_IN), { method: 'DELETE' })

export function durationLabel(days: number | null): string {
  if (days == null) return 'Until removed (reviewed in access reviews)'
  if (days % 365 === 0) return days === 365 ? '1 year' : `${days / 365} years`
  return `${days} days`
}

export function optionText(o: AccessOption): string {
  return `${o.label} · ${o.levels.join(', ')}`
}
