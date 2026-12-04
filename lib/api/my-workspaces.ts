import { request, v1 } from '@/lib/api/client'

/**
 * My Workspaces from the central tenant inventory (`/me/workspaces`): a
 * person's SharePoint sites and Teams, RENORYS-managed or not, answered one
 * keyset page at a time from what they actually hold. The browser never gets
 * the whole inventory.
 */

export type InventoryView =
  | 'sites-owned'
  | 'teams-owned'
  | 'sites-access'
  | 'teams-member'
  | 'other-sites'
  | 'favourites'
  | 'all'

export const INVENTORY_VIEWS: { id: InventoryView; label: string; hint: string }[] = [
  { id: 'sites-owned', label: 'Sites I Own', hint: 'SharePoint sites where you are an owner or site administrator' },
  { id: 'teams-owned', label: 'Teams I Own', hint: 'Teams where you are an owner' },
  { id: 'sites-access', label: 'Sites I Have Access To', hint: 'SharePoint sites you can open but don’t own' },
  { id: 'teams-member', label: 'Teams I Belong To', hint: 'Teams where you are a member' },
  { id: 'other-sites', label: 'Manage My Other Sites', hint: 'Sites you own that RENORYS doesn’t manage yet' },
  { id: 'favourites', label: 'Favourites', hint: 'Sites and Teams you have starred' },
  { id: 'all', label: 'Everything I can access', hint: 'Every site and Team you have access to' },
]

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
}

export interface InventoryFilters {
  q?: string
  product?: 'sharepoint' | 'teams'
  unique?: boolean
  notScanned?: boolean
  division?: string
  sensitivity?: string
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
  if (cursor) params.set('cursor', cursor)
  return request<InventoryPage>(v1(`/me/workspaces?${params}`), { signal })
}

export interface InventoryCounts {
  counts: Record<InventoryView, number>
  membershipResolved: boolean
  /** When the tenant's sites were last listed in full (the daily discovery). */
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
  sites: number
  managed: number
  teams: number
  verified: number
}

export const getInventoryStatus = (signal?: AbortSignal) =>
  request<InventoryStatus>(v1('/inventory/status'), { signal })

export const scanInventory = () => request<{ running: boolean }>(v1('/inventory/scan'), { method: 'POST' })
