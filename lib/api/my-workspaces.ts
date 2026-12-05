import { request, v1 } from '@/lib/api/client'

/**
 * My Workspaces from the central inventory (`/me/workspaces`): a person's
 * registered workspaces (those RENORYS created or governs, and existing sites
 * and Teams an administrator registered), answered one keyset page at a time
 * from what they actually hold. Other sites in the tenant are never listed.
 */

export type InventoryView =
  | 'sites-owned'
  | 'teams-owned'
  | 'sites-access'
  | 'teams-member'
  | 'other-sites'
  | 'favourites'
  | 'all'

/** My Workspaces' one row of tabs, All Workspaces first (the default). */
export const INVENTORY_VIEWS: { id: InventoryView; label: string; hint: string }[] = [
  { id: 'all', label: 'All Workspaces', hint: 'Every registered site and Team you own, co-own or can open, once each' },
  { id: 'sites-owned', label: 'Sites I Own', hint: 'SharePoint sites where you are an owner or co-owner' },
  { id: 'teams-owned', label: 'Teams I Own', hint: 'Teams where you are an owner or co-owner' },
  { id: 'sites-access', label: 'Sites I Have Access To', hint: 'SharePoint sites you can open but don’t own' },
  { id: 'teams-member', label: 'Teams I Belong To', hint: 'Teams where you are a member but not an owner' },
  {
    id: 'other-sites',
    label: 'Manage My Other Sites',
    hint: 'Sites and Teams an administrator registered that you own and RENORYS doesn’t manage yet',
  },
  { id: 'favourites', label: 'Favourites', hint: 'Sites and Teams you have starred' },
]

/** Managed by RENORYS, not managed, or an enrolment waiting or under way. */
export type GovernanceStatus = 'managed' | 'not-managed' | 'pending'

export const GOVERNANCE_LABELS: Record<GovernanceStatus, string> = {
  managed: 'Managed by RENORYS',
  'not-managed': 'Not managed by RENORYS',
  pending: 'Enrolment pending',
}

/** A RENORYS workspace's governance columns on its row (null for sites RENORYS doesn't manage). */
export interface GovernedSummary {
  status: string
  type: string
  certificationDue: string | null
  personalData: string | null
  lastActivityAt: string | null
  controlGaps: number
  needsAttention: boolean
}

export type PermissionStatus = 'verified' | 'stale' | 'unresolved' | 'failed'

export interface InventoryItem {
  siteId: string
  name: string
  url: string
  product: 'sharepoint' | 'teams'
  kind: 'team' | 'group-site' | 'communication' | 'team-site' | 'classic' | 'channel'
  governance: 'managed' | 'not-managed' | 'onboarding' | 'excluded'
  /** "Not Managed by RENORYS" for everything RENORYS doesn't manage. */
  managedLabel: string | null
  workspaceId: string | null
  teamId: string | null
  lifecycle: 'active' | 'archived' | 'deleted'
  division: string | null
  sensitivity: string | null
  uniquePermissions: number | null
  role: string | null
  permissionStatus: PermissionStatus
  verifiedAt: string | null
  isFavourite: boolean
  canManage: boolean
  manageBlockedReason: string | null
  governanceStatus?: GovernanceStatus
  workspace?: GovernedSummary | null
}

export interface InventoryDetail extends InventoryItem {
  myGrants: { source: string; levels: string[]; role: string; viaGroup: boolean }[]
  lastError: string | null
  canRequestEnrolment: boolean
  enrolmentRequest: EnrolmentRequest | null
}

export interface EnrolmentRequest {
  id: string
  siteId: string
  siteName: string
  siteUrl: string
  requestedBy: string
  justification: string
  status: 'Pending' | 'Approved' | 'Rejected'
  createdAt: string
  decidedBy: string | null
  decidedAt: string | null
}

export interface InventoryPage {
  items: InventoryItem[]
  nextCursor: string | null
  /** False when Entra group membership couldn't be read: only direct grants counted. */
  membershipResolved: boolean
  /** Every row in the view with these filters (first page only): never depends on paging. */
  total?: number
}

export interface InventoryFilters {
  q?: string
  product?: 'sharepoint' | 'teams'
  unique?: boolean
  notScanned?: boolean
  division?: string
  sensitivity?: string
  governance?: GovernanceStatus
  /** Only RENORYS workspaces that need attention (certification due, violation, awaiting approval). */
  attention?: boolean
}

export function listMyInventory(
  view: InventoryView,
  filters: InventoryFilters = {},
  cursor?: string | null,
  signal?: AbortSignal,
  limit = 50,
): Promise<InventoryPage> {
  const params = new URLSearchParams({ view, limit: String(limit) })
  if (filters.q?.trim()) params.set('q', filters.q.trim())
  if (filters.product) params.set('product', filters.product)
  if (filters.unique) params.set('unique', 'true')
  if (filters.notScanned) params.set('notScanned', 'true')
  if (filters.division) params.set('division', filters.division)
  if (filters.sensitivity) params.set('sensitivity', filters.sensitivity)
  if (filters.governance) params.set('governance', filters.governance)
  if (filters.attention) params.set('attention', 'true')
  if (cursor) params.set('cursor', cursor)
  return request<InventoryPage>(v1(`/me/workspaces?${params}`), { signal })
}

export interface InventoryCounts {
  counts: Record<InventoryView, number>
  membershipResolved: boolean
  /** When the registered workspaces were last synchronised (daily; never a tenant listing). */
  discoveredAt: string | null
}

export const getMyInventoryCounts = (signal?: AbortSignal) =>
  request<InventoryCounts>(v1('/me/workspaces/counts'), { signal })

/**
 * Refresh: re-reads the person's group memberships and brings their RENORYS
 * workspaces that aren't verified yet up to date from Microsoft 365 (targeted,
 * never a tenant scan), then returns the counts.
 */
export const refreshMyWorkspaces = () =>
  request<InventoryCounts & { refreshedAt: string; checked: number; throttled: boolean }>(
    v1('/me/workspaces/refresh'),
    { method: 'POST' },
  )

/** Dispatched on `window` after a refresh, so every list and count on the page reloads. */
export const WORKSPACES_REFRESHED = 'renorys:workspaces-refreshed'

const site = (id: string) => v1(`/me/workspaces/sites/${encodeURIComponent(id)}`)

export const getMySite = (id: string, signal?: AbortSignal) => request<InventoryDetail>(site(id), { signal })

export const verifyMySite = (id: string) => request<InventoryDetail>(`${site(id)}/verify`, { method: 'POST' })

export const setSiteFavourite = (id: string, on: boolean) =>
  request<void>(`${site(id)}/favourite`, { method: on ? 'PUT' : 'DELETE' })

export const requestEnrolment = (id: string, justification: string) =>
  request<EnrolmentRequest>(`${site(id)}/enrolment`, { method: 'POST', body: { justification } })

export const listEnrolments = (signal?: AbortSignal) =>
  request<EnrolmentRequest[]>(v1('/inventory/enrolments'), { signal })

export const decideEnrolment = (id: string, decision: 'approve' | 'reject', comment?: string) =>
  request<EnrolmentRequest>(v1(`/inventory/enrolments/${encodeURIComponent(id)}/${decision}`), {
    method: 'POST',
    body: { comment: comment ?? null },
  })

export interface InventoryStatus {
  last: {
    trigger: string
    actor: string | null
    startedAt: string
    finishedAt: string
    sites: number
    verified: number
    failed: number
    permissionsReadable: boolean
  } | null
  running: boolean
  /** Registered workspaces (RENORYS's own and administrator-registered), live. */
  sites: number
  registered: number
  managed: number
  teams: number
  verified: number
  /** Rows an earlier version discovered and nobody registered: kept, never shown. */
  outOfScope: number
}

export const getInventoryStatus = (signal?: AbortSignal) =>
  request<InventoryStatus>(v1('/inventory/status'), { signal })

export const scanInventory = () => request<{ running: boolean }>(v1('/inventory/scan'), { method: 'POST' })

// --- registration: administrators add existing sites and Teams to Workspace Governance ----------

export type RegistrationStatus =
  | 'registered'
  | 'duplicate'
  | 'already-managed'
  | 'not-found'
  | 'invalid'
  | 'failed'
  | 'removed'

export interface RegistrationResult {
  input: string
  status: RegistrationStatus
  message: string | null
  siteId: string | null
  name: string | null
  url: string | null
  product: 'sharepoint' | 'teams' | null
  owners: number | null
  members: number | null
}

export interface RegistrationHistoryEntry extends RegistrationResult {
  id: string
  at: string
  by: string
  batchId: string | null
}

export interface RegisteredSite {
  siteId: string
  name: string
  url: string
  product: 'sharepoint' | 'teams'
  registeredAt: string | null
  registeredBy: string | null
  /** The division whose delegated approvers cover the site, if one was given. */
  division: string | null
  governanceStatus: GovernanceStatus
  permissionStatus: PermissionStatus
  owners: number
  members: number
}

export interface Registrations {
  sites: RegisteredSite[]
  history: RegistrationHistoryEntry[]
  stats: Omit<InventoryStatus, 'last' | 'running'>
}

export interface BulkRegistration {
  batchId: string
  summary: Record<Exclude<RegistrationStatus, 'removed'>, number>
  results: RegistrationResult[]
}

export const listRegistrations = (signal?: AbortSignal) =>
  request<Registrations>(v1('/inventory/registrations'), { signal })

/** Register one site or Team by its URL, Graph site ID, or Microsoft 365 group / Team ID. */
/** ``division``: optional code; the division's delegated approvers then cover the site. */
export const registerWorkspace = (ref: string, division?: string) =>
  request<RegistrationResult>(v1('/inventory/registrations'), {
    method: 'POST',
    body: division ? { ref, division } : { ref },
  })

export const registerWorkspaces = (csv: string) =>
  request<BulkRegistration>(v1('/inventory/registrations/bulk'), { method: 'POST', body: { csv } })

export const unregisterWorkspace = (siteId: string) =>
  request<RegistrationResult>(v1(`/inventory/registrations/${encodeURIComponent(siteId)}`), { method: 'DELETE' })
