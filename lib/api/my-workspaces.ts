import { request, v1 } from '@/lib/api/client'

/**
 * My Workspaces from the central inventory (`/me/workspaces`): a person's
 * registered workspaces (those RENORYS created or governs, and existing sites
 * and Teams an administrator registered), answered one keyset page at a time
 * from what they actually hold. Other sites in the tenant are never listed.
 */

/** The four tabs. A workspace is in exactly one of Owned by Me and Shared with Me. */
export type InventoryView = 'all' | 'owned' | 'shared' | 'favourites'

/** My Workspaces' one row of tabs, All Workspaces first (the default). */
export const INVENTORY_VIEWS: { id: InventoryView; label: string; hint: string }[] = [
  { id: 'all', label: 'All Workspaces', hint: 'Every registered site and Team you own, co-own or can open, once each' },
  { id: 'owned', label: 'Owned by Me', hint: 'Sites and Teams where you are an owner or co-owner' },
  { id: 'shared', label: 'Shared with Me', hint: 'Sites and Teams you can open but don’t own' },
  { id: 'favourites', label: 'Favourites', hint: 'Sites and Teams you have starred' },
]

/** Managed, registered only, or an enrolment waiting for a decision. */
export type GovernanceStatus = 'managed' | 'not-managed' | 'pending'

export const GOVERNANCE_LABELS: Record<GovernanceStatus, string> = {
  managed: 'Managed',
  'not-managed': 'Registered only',
  pending: 'Enrolment pending',
}

/** What each governance status means, for the tooltip beside it. */
export const GOVERNANCE_HINTS: Record<GovernanceStatus, string> = {
  managed: 'Governed in Workspaces: Business Owners, policies, access reviews and certification apply.',
  'not-managed':
    'In the Workspaces inventory so it can be found and its access seen, but not governed. An owner can request enrolment.',
  pending: 'An owner asked for this workspace to be governed. It stays registered only until an approver decides.',
}

export type RoleFilter = 'owner' | 'member' | 'visitor'

export const ROLE_LABELS: Record<RoleFilter, string> = { owner: 'Owner', member: 'Member', visitor: 'Visitor' }

/**
 * A tab and the filters it opens with. The seven tabs My Workspaces used to
 * have are still valid addresses (links, cards, bookmarks): each is one of the
 * four tabs with a filter.
 */
export function resolveInventoryView(
  asked: string | null | undefined,
): { view: InventoryView; filters: Pick<InventoryFilters, 'product' | 'governance'> } | null {
  switch (asked) {
    case 'all':
    case 'owned':
    case 'shared':
    case 'favourites':
      return { view: asked, filters: {} }
    case 'sites-owned':
      return { view: 'owned', filters: { product: 'sharepoint' } }
    case 'teams-owned':
      return { view: 'owned', filters: { product: 'teams' } }
    case 'sites-access':
      return { view: 'shared', filters: { product: 'sharepoint' } }
    case 'teams-member':
      return { view: 'shared', filters: { product: 'teams' } }
    case 'other-sites':
      return { view: 'owned', filters: { governance: 'not-managed' } }
    default:
      return null
  }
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
  /** "Registered only" for everything RenSpace doesn't govern. */
  managedLabel: string | null
  /** The effective role and how it is held ("Visitor — IT-Group", "Member — Multiple sources (2)"). */
  accessVia?: string | null
  /** The person's registered Business Ownership of a RENORYS workspace ("Primary Business Owner"),
   *  shown apart from their effective Microsoft 365 access; null when they hold none. */
  businessOwner?: string | null
  /** How many distinct ways the person has access. */
  accessPaths?: number | AccessPath[]
  /** In the Team itself (its Microsoft 365 group), not only its SharePoint site. */
  teamMember?: boolean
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

/** One way a person has access to a site, as it was read from Microsoft 365. */
export interface AccessPath {
  source: string
  role: string
  levels: string[]
  /** A few words: "Direct", the group's name, "Nested security group", "Microsoft 365 group"… */
  label: string
  direct: boolean
  viaGroup: boolean
  groupName: string | null
  groupType: string | null
  /** Through a group inside the named group (null: not read). */
  nested: boolean | null
  /** The groups the person is directly in that lead to the named group. */
  through: string[]
  sharePointGroup: string | null
  everyone: boolean
  m365Group: boolean
  /** You → group(s) → SharePoint group → permission level. */
  chain: string[]
  scope: string
}

export interface InventoryDetail extends Omit<InventoryItem, 'accessPaths'> {
  accessPaths: AccessPath[]
  effectiveRole: string | null
  permissionLevels: string[]
  /** Set when group membership couldn't be read just now. */
  accessNote: string | null
  /** Set when the site has items with their own permissions (not shown here). */
  itemLevelNote: string | null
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
  isOwnRequest?: boolean
  canDecide?: boolean
  /** Who can decide it: named only to the requester and to those who can; `requiredRole` says it in words. */
  approvers?: string[]
  requiredRole?: string
  /** Set when nobody is authorised to decide it, with how to put that right. */
  blockedReason?: string | null
}

/** What approving an enrolment would record, and anything mandatory still missing. */
export interface OnboardingPlan {
  /** The two Business Owners the approver named (empty until they do). */
  businessOwners?: string[]
  /** Microsoft 365 owners, offered as suggestions only; never site collection administrators. */
  suggestedOwners?: string[]
  division?: string | null
  divisionCode?: string | null
  sensitivity?: string | null
  personalData?: string | null
  externalSharing?: string | null
  workspaceType?: string
  certificationDue?: string | null
  policies?: string
  unchanged?: string
  missing: string[]
  ready: boolean
}

/** An enrolment request as the signed-in person sees it (`GET /inventory/enrolments`). */
export interface EnrolmentItem extends EnrolmentRequest {
  comment: string | null
  product: 'sharepoint' | 'teams' | null
  division: string | null
  governanceStatus: GovernanceStatus
  requestedGovernance: GovernanceStatus
  stage: string
  requiredRole: string
  /** People who could decide it (never the requester). */
  approvers: string[]
  /** Why nobody can decide it now, with the authorised way to fix that. */
  blockedReason: string | null
  nextAction: string
  infoRequest: { by: string; at: string; comment: string; answeredAt: string | null; answer: string | null } | null
  isOwnRequest: boolean
  canDecide: boolean
  cannotDecideReason: string | null
  canAnswer: boolean
  history: { at: string | null; actor: string | null; action: string; comment: string | null }[]
  onboarding?: OnboardingPlan
}

export interface EnrolmentOnboarding {
  division?: string
  sensitivity?: string
  personalData?: string
  externalSharing?: string
  /** Both named by the approver (Part 6, addendum D). */
  primaryOwner?: string
  secondaryOwner?: string
}

export interface InventoryPage {
  items: InventoryItem[]
  nextCursor: string | null
  /** False when Entra group membership couldn't be read: only direct grants counted. */
  membershipResolved: boolean
  /** Every row in the view with these filters (first page only): never depends on paging. */
  total?: number
}

/**
 * The order the service lists workspaces in (it pages in that order, so Load more, search and the
 * filters keep it). Newest and oldest go by when the workspace came into RENORYS; Recently active
 * by the last activity RENORYS already holds for its own workspaces.
 */
export type WorkspaceSort = 'newest' | 'oldest' | 'name' | 'name-desc' | 'active'

export const WORKSPACE_SORTS: { id: WorkspaceSort; label: string; hint: string }[] = [
  { id: 'newest', label: 'Newest first', hint: 'Most recently registered in RENORYS first' },
  { id: 'oldest', label: 'Oldest first', hint: 'Earliest registered in RENORYS first' },
  { id: 'name', label: 'Name (A–Z)', hint: 'Alphabetical' },
  { id: 'name-desc', label: 'Name (Z–A)', hint: 'Reverse alphabetical' },
  {
    id: 'active',
    label: 'Recently active',
    hint: 'Latest SharePoint activity first; sites without an activity reading come last',
  },
]

export const DEFAULT_WORKSPACE_SORT: WorkspaceSort = 'newest'

export interface InventoryFilters {
  q?: string
  /** The list's order; the service's default (newest first) when absent. */
  sort?: WorkspaceSort
  product?: 'sharepoint' | 'teams'
  unique?: boolean
  notScanned?: boolean
  division?: string
  sensitivity?: string
  governance?: GovernanceStatus
  /** The person's own role on the workspace. */
  role?: RoleFilter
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
  if (filters.role) params.set('role', filters.role)
  if (filters.attention) params.set('attention', 'true')
  if (filters.sort) params.set('sort', filters.sort)
  if (cursor) params.set('cursor', cursor)
  return request<InventoryPage>(v1(`/me/workspaces?${params}`), { signal })
}

/** Three different times: none of them stands in for another. */
export interface InventoryTimes {
  /** When this person last pressed Refresh. */
  refreshedAt: string | null
  /** When the registered workspaces were last synchronised with Microsoft 365 in the background. */
  inventorySyncedAt: string | null
  /** When this person's group memberships were last read (they decide what is listed). */
  membershipCheckedAt: string | null
}

export interface InventoryCounts extends InventoryTimes {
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
  request<InventoryCounts & { checked: number; throttled: boolean }>(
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

/** Where to open the Team in Microsoft Teams (members of the Team only; read from Microsoft 365). */
export const getTeamLink = (id: string) => request<{ url: string }>(`${site(id)}/team-link`)

/** The person's own enrolment requests and those in the scope of their approver roles. */
export const listEnrolments = (signal?: AbortSignal) =>
  request<EnrolmentItem[]>(v1('/inventory/enrolments'), { signal })

/** The person's own enrolment requests only (My Requests): nobody else's is read. */
export const listMyEnrolments = (signal?: AbortSignal) =>
  request<EnrolmentItem[]>(v1('/inventory/enrolments?mine=true'), { signal })

export const decideEnrolment = (
  id: string,
  decision: 'approve' | 'reject' | 'request-info',
  comment?: string,
  onboarding: EnrolmentOnboarding = {},
) =>
  request<EnrolmentItem>(v1(`/inventory/enrolments/${encodeURIComponent(id)}/${decision}`), {
    method: 'POST',
    body: { comment: comment?.trim() || null, ...onboarding },
  })

/** The requester's answer to an approver's request for more information. */
export const answerEnrolment = (id: string, comment: string) =>
  request<EnrolmentItem>(v1(`/me/workspaces/enrolments/${encodeURIComponent(id)}/answer`), {
    method: 'POST',
    body: { comment },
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
