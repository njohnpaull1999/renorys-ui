/**
 * Client for the Polaris governance API.
 *
 * The browser calls the service directly, which is why the service needs the
 * frontend origin in its CORS allow-list. The base URL is baked in at build
 * time from `NEXT_PUBLIC_POLARIS_API_URL`.
 *
 * When that variable is unset the app has nothing to show and says so. There
 * is deliberately no sample-data fallback: a governance console that can render
 * invented workspaces when the service is unreachable can mislead exactly the
 * person who is checking whether something is governed.
 *
 * Note on authentication: there is deliberately no API key here. A key shipped
 * to a browser is not a secret, so gating the API that way would be theatre.
 * Real authentication arrives with Entra ID SSO; until then the acting user is
 * sent as a header, which is honest about being unverified.
 */

import { isAuthConfigured } from '@/lib/auth/msal-config'
import { identityInterruption, sessionHeader, setIdentityInterruption } from '@/lib/auth/window-identity'
import { displayText } from '@/lib/branding'
import type {
  AccessRole,
  ApiWorkspace,
  ArchiveEligibility,
  ArchiveInfo,
  ArchivedFile,
  FileArchiveJob,
  FileArchivePreview,
  FileEntry,
  Library,
  NotificationList,
  SiteRestore,
  AuditEvent,
  DirectoryPrincipal,
  EffectiveMembers,
  GroupDetail,
  Division,
  Health,
  Metric,
  ExceptionGroup,
  FileShareMigrationBody,
  LossReport,
  MigrationJob,
  MigrationJobBody,
  SharePointLibrary,
  SharePointListing,
  NamePreview,
  RequestStatus,
  PermissionOverview,
  PermissionScan,
  PermissionTreeLevel,
  PermissionScanSummary,
  ScopeFilters,
  ScopePage,
  UniqueScope,
  SiteTemplate,
  PendingActionCard,
  PolicyEvaluation,
  Principal,
  ProvisioningRequest,
  PrincipalKind,
  WorkspaceAccess,
  WorkspaceRequestBody,
  WorkspaceTypeSpec,
  PersonalData,
  DmsCreateBody,
  DmsItem,
  DmsPreview,
  DmsStructure,
} from '@/lib/api/types'

const RAW_BASE_URL = process.env.NEXT_PUBLIC_POLARIS_API_URL ?? ''

/** Base URL without a trailing slash, so path joins never double up. */
export const API_BASE_URL = RAW_BASE_URL.trim().replace(/\/+$/, '')

/** False when no backend is configured — callers fall back to demo data. */
export const isApiConfigured = API_BASE_URL.length > 0

/**
 * Identity of the acting user.
 *
 * Sent as `X-Polaris-User` and used by the service for audit records and
 * segregation-of-duties checks. Set once MSAL sign-in completes (see
 * `components/auth/auth-provider.tsx`).
 *
 * Empty until then rather than defaulting to a demo person: a governance
 * console that shows "Eleanor Vance" while nobody has actually signed in is
 * lying about whose session it is, which is exactly the kind of thing this
 * app exists to prevent. Callers that need a display name before sign-in
 * resolves should show a loading/unsigned-in state, not a fake identity.
 *
 * The one exception is explicit: `NEXT_PUBLIC_POLARIS_DEV_USER`, honoured
 * only when sign-in is not configured at all (local development against a
 * mock API, the E2E build). A build with MSAL configured ignores it, so it
 * can never stand in for — or hide the absence of — a real session.
 *
 * `export let` rather than `const`: ES module exports are live bindings, so
 * every file that imports `ACTING_USER` sees the updated value the moment
 * `setActingUser` runs, without needing its own subscription.
 */
export let ACTING_USER = isAuthConfigured ? '' : (process.env.NEXT_PUBLIC_POLARIS_DEV_USER ?? '')

/** Called by the auth provider once the signed-in user's UPN is known. */
export function setActingUser(upn: string): void {
  ACTING_USER = upn
}

/** Gets an access token for the API, or null; registered by the auth provider. */
type TokenProvider = () => Promise<string | null>
let tokenProvider: TokenProvider | null = null

/** Called by the auth provider when sign-in is configured with an API scope. */
export function setTokenProvider(provider: TokenProvider | null): void {
  tokenProvider = provider
}

/**
 * Headers that say who is calling: an Entra access token when sign-in has
 * one (the service verifies it), and `X-Polaris-User` for services that still
 * accept the header. Every call to the API goes through this.
 */
export async function authHeaders(): Promise<Record<string, string>> {
  // A window whose identity is in question sends nothing until the person decides
  // (lib/auth/window-identity.ts, components/auth/identity-interruption.tsx).
  if (identityInterruption()) throw identityPaused()
  const headers: Record<string, string> = { 'X-Polaris-User': ACTING_USER }
  if (tokenProvider) {
    const token = await tokenProvider()
    if (identityInterruption()) throw identityPaused()
    if (token) headers.Authorization = `Bearer ${token}`
  }
  // The identity this window belongs to: the service refuses a request signed in as anyone else.
  return { ...headers, ...sessionHeader() }
}

function identityPaused(): ApiError {
  return new ApiError('This window has stopped sending requests until you confirm who you are.', 409, IDENTITY_MISMATCH)
}

const IDENTITY_MISMATCH = 'identity_mismatch'

/** Notes the service's refusal of a request made as someone other than this window's identity. */
export function noteIdentityRefusal(status: number, payload: unknown): void {
  const d = (payload as { detail?: { code?: unknown } } | null)?.detail
  if (status === 409 && d && typeof d === 'object' && d.code === IDENTITY_MISMATCH) {
    setIdentityInterruption({ reason: 'refused' })
  }
}

/**
 * An API failure. `message` is what the UI shows, with the legacy product
 * name normalised for display (`displayText`); `detail` keeps the service's
 * own text exactly as it was returned.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detail?: string,
    /** The error's JSON body, when it had one (e.g. a confirmation the server asks for). */
    readonly body?: unknown,
  ) {
    super(displayText(message))
    this.name = 'ApiError'
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

/**
 * What to tell a person when the service gave no reason of its own — never a
 * bare status code or an API path.
 */
function fallbackMessage(status: number): string {
  if (status === 401) return 'Your sign-in has expired. Sign in again to continue.'
  if (status === 403) return "You don't have permission to do that."
  if (status === 404) return "That couldn't be found. It may have been removed."
  if (status >= 500) return "The governance service couldn't complete this just now. Try again in a moment."
  return 'The request could not be completed.'
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!isApiConfigured) {
    throw new ApiError(
      'No API is configured. Set NEXT_PUBLIC_POLARIS_API_URL to the RENORYS API origin.',
      0,
    )
  }

  const { method = 'GET', body, signal } = options
  const identity = await authHeaders()

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...identity,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
  } catch (cause) {
    // A network-level failure here is usually one of two things, and the
    // distinction is invisible to JavaScript: the service is down, or the
    // browser blocked the response because the origin is not in the service's
    // CORS allow-list. Say both rather than reporting a bare "failed to fetch".
    throw new ApiError(
      `Could not reach the RENORYS API at ${API_BASE_URL}. It may be unreachable, ` +
        'or this origin may not be in its CORS_ORIGINS allow-list.',
      0,
      cause instanceof Error ? cause.message : undefined,
    )
  }

  if (!response.ok) {
    let detail: string | undefined
    let payload: unknown
    try {
      payload = await response.json()
      const d = (payload as { detail?: unknown })?.detail
      detail = typeof d === 'string' ? d
        : typeof (d as { message?: unknown })?.message === 'string' ? (d as { message: string }).message : undefined
    } catch {
      // Error bodies are not always JSON; the status alone still tells us enough.
    }
    noteIdentityRefusal(response.status, payload)
    throw new ApiError(detail ?? fallbackMessage(response.status), response.status, detail, payload)
  }

  // A change was made: whatever counts or summarises the person's work may now be out of date.
  if (method !== 'GET') notifyChanged()
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

const changeListeners = new Set<() => void>()
let changeTimer: ReturnType<typeof setTimeout> | null = null

/** Run `listener` (debounced) after any successful change through the API: a decision, a review, a
 *  request, a membership change. The badges and the summary use it to read themselves again, so they
 *  don't wait for a full page reload (UAT, 19 Dec). Returns the unsubscribe. */
export function onApiChanged(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}

function notifyChanged() {
  if (changeTimer) clearTimeout(changeTimer)
  changeTimer = setTimeout(() => {
    changeTimer = null
    changeListeners.forEach((fn) => fn())
  }, 400)
}

export const v1 = (path: string) => `/api/v1${path}`

// --- reference data ------------------------------------------------------

export const getHealth = (signal?: AbortSignal) =>
  request<Health>('/health', { signal })

export const getWorkspaceTypes = (signal?: AbortSignal) =>
  request<WorkspaceTypeSpec[]>(v1('/catalog/workspace-types'), { signal })

/** Repository site templates and whether each is published to the tenant. */
export const getSiteTemplates = (signal?: AbortSignal) =>
  request<SiteTemplate[]>(v1('/catalog/templates'), { signal })

/**
 * Taxonomy's divisions, read now. Active ones only (new workspaces and new assignments), or with
 * `include: 'all'` the deprecated ones too (filters, history and existing configuration).
 */
export const getDivisions = (signal?: AbortSignal, include?: 'all') =>
  request<Division[]>(v1(`/divisions${include ? '?include=all' : ''}`), { signal })

/** The acting user, as the service sees them. */
export const getMe = (signal?: AbortSignal) =>
  request<Principal>(v1('/me'), { signal })

export const getUsers = (query?: string, signal?: AbortSignal) =>
  request<Principal[]>(
    v1(`/users${query ? `?q=${encodeURIComponent(query)}` : ''}`),
    { signal },
  )

// --- the create path -----------------------------------------------------

/** Live governed name and URLs. Accepts a partially-filled request. */
export const previewName = (body: WorkspaceRequestBody, signal?: AbortSignal) =>
  request<NamePreview>(v1('/workspaces/preview'), {
    method: 'POST',
    body,
    signal,
  })

/** Run the policy checklist without creating anything. */
export const policyCheck = (body: WorkspaceRequestBody, signal?: AbortSignal) =>
  request<PolicyEvaluation>(v1('/workspaces/policy-check'), {
    method: 'POST',
    body,
    signal,
  })

/** Submit a create request. Returns immediately with a request to poll. */
export const submitWorkspace = (body: WorkspaceRequestBody, signal?: AbortSignal) =>
  request<ProvisioningRequest>(v1('/workspaces'), {
    method: 'POST',
    body,
    signal,
  })

export const getRequest = (id: string, signal?: AbortSignal) =>
  request<ProvisioningRequest>(v1(`/requests/${id}`), { signal })

/** Workspace requests the person may act on in this state (their own, naming them; administrators: all). */
export const getRequests = (status?: RequestStatus, signal?: AbortSignal) =>
  request<ProvisioningRequest[]>(
    v1(`/requests${status ? `?status_filter=${encodeURIComponent(status)}` : ''}`),
    { signal },
  )

/** Close a failed request without deleting what it created in Microsoft 365 (audited). */
export const closeRequest = (id: string, reason?: string, signal?: AbortSignal) =>
  request<ProvisioningRequest>(v1(`/requests/${id}/close`), {
    method: 'POST',
    body: { reason: reason || null },
    signal,
  })

/**
 * Approve a gated request as the signed-in user.
 *
 * The service takes the approver from the validated sign-in, never from the
 * request body, and checks the permission itself: 403 when this person isn't
 * the designated approver (or an authorised administrator), 409 when the
 * request was already decided.
 */
export const approveRequest = (id: string, terms?: { template: string; version: number; hash: string }) =>
  request<ProvisioningRequest>(v1(`/requests/${id}/approve`), {
    method: 'POST',
    body: terms ? { terms } : {},
  })

/** Approve by override (a Service Administrator, where the setting allows it); justification required. */
export const overrideRequest = (id: string, justification: string) =>
  request<ProvisioningRequest>(v1(`/requests/${id}/override`), { method: 'POST', body: { justification } })

/** Reject a gated request as the signed-in user; the same permission rules as approval. */
export const rejectRequest = (id: string, comment?: string, signal?: AbortSignal) =>
  request<ProvisioningRequest>(v1(`/requests/${id}/reject`), {
    method: 'POST',
    body: { comment },
    signal,
  })

/**
 * Run a failed request again from the step that failed. What it already
 * created in Microsoft 365 is reused, not recreated. Poll it as for a new run.
 * 403 unless the caller is the requester, an owner or the approver.
 */
export const retryRequest = (id: string, signal?: AbortSignal) =>
  request<ProvisioningRequest>(v1(`/requests/${id}/retry`), {
    method: 'POST',
    signal,
  })

/**
 * Delete what a failed request created in Microsoft 365 and close it as
 * Discarded. Deletion is soft: Microsoft 365 can restore the group and its
 * site for 30 days, and the site address stays taken meanwhile. 502 if
 * Microsoft 365 refused a delete — the request stays Failed and can be
 * discarded again.
 */
export const discardRequest = (id: string, reason?: string, signal?: AbortSignal) =>
  request<ProvisioningRequest>(v1(`/requests/${id}/discard`), {
    method: 'POST',
    body: { reason: reason || null },
    signal,
  })

// --- dashboard -----------------------------------------------------------

export const listWorkspaces = (signal?: AbortSignal) =>
  request<ApiWorkspace[]>(v1('/workspaces'), { signal })

/** An owner records whether the workspace holds PII/GDPR information. */
export const setPersonalData = (workspaceId: string, personalData: PersonalData, signal?: AbortSignal) =>
  request<ApiWorkspace>(v1(`/workspaces/${workspaceId}/personal-data`), {
    method: 'PUT',
    body: { personalData },
    signal,
  })

/** An owner turns file archiving on or off for a workspace. */
export const setFileArchiving = (workspaceId: string, enabled: boolean, signal?: AbortSignal) =>
  request<ApiWorkspace>(v1(`/workspaces/${workspaceId}/file-archiving`), {
    method: 'PUT',
    body: { enabled },
    signal,
  })

/** Workspaces whose Microsoft 365 group was deleted (left out of `listWorkspaces`). */
export const listDeletedWorkspaces = (signal?: AbortSignal) =>
  request<ApiWorkspace[]>(v1('/workspaces?status_filter=Deleted'), { signal })

export const getWorkspace = (id: string, signal?: AbortSignal) =>
  request<ApiWorkspace>(v1(`/workspaces/${id}`), { signal })

/** An owner confirms a governance control (e.g. a Purview sensitivity label)
 *  was applied outside Polaris — see `README.md` on why Graph app-only
 *  credentials cannot write labels themselves. Clears the workspace back to
 *  `Active` once no gaps remain. */
/** Polaris tries the control again itself; the gap closes when it works. */
export const retryControlGap = (workspaceId: string, stepKey: string, signal?: AbortSignal) =>
  request<ApiWorkspace>(v1(`/workspaces/${workspaceId}/control-gaps/${stepKey}/retry`), {
    method: 'POST',
    signal,
  })

export const resolveControlGap = (workspaceId: string, stepKey: string, signal?: AbortSignal) =>
  request<ApiWorkspace>(v1(`/workspaces/${workspaceId}/control-gaps/${stepKey}/resolve`), {
    method: 'POST',
    signal,
  })

// --- Microsoft 365 Archive (docs/specs/m365-archive) ---------------------

/** Whether the workspace can be archived or reactivated now, and why not. */
export const getArchiveEligibility = (workspaceId: string, signal?: AbortSignal) =>
  request<ArchiveEligibility>(v1(`/workspaces/${workspaceId}/archive`), { signal })

/** Archive the workspace's site (owners). 409 lists every reason it can't. */
export const archiveWorkspace = (workspaceId: string, reason?: string, signal?: AbortSignal) =>
  request<ArchiveEligibility>(v1(`/workspaces/${workspaceId}/archive`), {
    method: 'POST',
    body: { reason: reason || null },
    signal,
  })

/** Bring an archived workspace back (owners). */
export const reactivateWorkspace = (workspaceId: string, signal?: AbortSignal) =>
  request<ArchiveEligibility>(v1(`/workspaces/${workspaceId}/reactivate`), { method: 'POST', signal })

/** Demonstration Mode: the simulated archived sites and files you can see, with sizes and the total. */
export interface ArchiveDemonstrationInventory {
  simulated: true
  sites: { workspaceId: string; workspaceName: string; state: ArchiveInfo['state']; archivedAt: string | null
    archivedBy: string | null; reason: string | null; sizeBytes: number | null }[]
  files: { count: number; bytes: number }
  totalBytes: number
  timings: { archivingSeconds: number; recentlyArchivedSeconds: number; reactivatingSeconds: number }
}

export const getArchiveDemonstrationInventory = (signal?: AbortSignal) =>
  request<ArchiveDemonstrationInventory>(v1('/archive-demonstration/inventory'), { signal })

/** "Keep active": stop suggesting this workspace for archiving for a while. */
export const snoozeArchiveSuggestion = (workspaceId: string, signal?: AbortSignal) =>
  request<ArchiveEligibility>(v1(`/workspaces/${workspaceId}/archive-suggestion/snooze`), {
    method: 'POST',
    signal,
  })

// --- Microsoft 365 Archive: files (docs/specs/m365-file-archive) ----------

export const getLibraries = (workspaceId: string, signal?: AbortSignal) =>
  request<Library[]>(v1(`/workspaces/${workspaceId}/libraries`), { signal })

/** A library folder's contents, with each file's archive state. */
export const getLibraryChildren = (workspaceId: string, driveId: string, folder = '', signal?: AbortSignal) =>
  request<FileEntry[]>(
    v1(`/workspaces/${workspaceId}/libraries/${encodeURIComponent(driveId)}/children?folder=${encodeURIComponent(folder)}`),
    { signal },
  )

/** What "not modified for N days" would archive (owners). */
export const previewFileArchive = (
  workspaceId: string,
  body: { driveId: string; folder: string; olderThanDays: number },
  signal?: AbortSignal,
) => request<FileArchivePreview>(v1(`/workspaces/${workspaceId}/file-archive/preview`), { method: 'POST', body, signal })

/** Start archiving files by rule or by selection (owners). 409 says why not. */
export const createFileArchiveJob = (
  workspaceId: string,
  body: {
    kind: 'inactive' | 'selection'
    driveId: string
    folder: string
    olderThanDays?: number
    selection?: { itemId: string; path: string; isFolder: boolean }[]
    reason?: string
  },
  signal?: AbortSignal,
) => request<FileArchiveJob>(v1(`/workspaces/${workspaceId}/file-archive/jobs`), { method: 'POST', body, signal })

export const getFileArchiveJob = (jobId: string, signal?: AbortSignal) =>
  request<FileArchiveJob>(v1(`/file-archive/jobs/${jobId}`), { signal })

export const listFileArchiveJobs = (workspaceId: string, signal?: AbortSignal) =>
  request<FileArchiveJob[]>(v1(`/workspaces/${workspaceId}/file-archive/jobs`), { signal })

export const getArchivedFiles = (workspaceId: string, signal?: AbortSignal) =>
  request<ArchivedFile[]>(v1(`/workspaces/${workspaceId}/archived-files`), { signal })

/** Reactivate an archived file (owners and members). */
export const reactivateFile = (workspaceId: string, driveId: string, itemId: string, signal?: AbortSignal) =>
  request<{ result: 'active' | 'reactivating' }>(
    v1(`/workspaces/${workspaceId}/libraries/${encodeURIComponent(driveId)}/items/${encodeURIComponent(itemId)}/reactivate`),
    { method: 'POST', signal },
  )

/** Restores of archived sites for workspaces you have a role in. */
export const listSiteRestores = (openOnly = false, signal?: AbortSignal) =>
  request<SiteRestore[]>(v1(`/site-restores${openOnly ? '?open=true' : ''}`), { signal })

/** Your notifications, newest first, with the unread count. */
export const getNotifications = (signal?: AbortSignal) =>
  request<NotificationList>(v1('/notifications'), { signal })

export const markNotificationRead = (id: string, signal?: AbortSignal) =>
  request<{ unread: number }>(v1(`/notifications/${encodeURIComponent(id)}/read`), { method: 'POST', signal })

export const markAllNotificationsRead = (signal?: AbortSignal) =>
  request<{ unread: number }>(v1('/notifications/read-all'), { method: 'POST', signal })

/** Star or unstar a workspace for the signed-in user. Favourites are saved
 *  per user by the service, so they follow the user across devices. */
export const setFavourite = (workspaceId: string, favourite: boolean, signal?: AbortSignal) =>
  request<void>(v1(`/workspaces/${workspaceId}/favourite`), {
    method: favourite ? 'PUT' : 'DELETE',
    signal,
  })

// --- workspace access ----------------------------------------------------

/** Who can reach a workspace: Microsoft 365 group owners and members, and
 *  groups with access to its document library. */
export const getWorkspaceAccess = (workspaceId: string, signal?: AbortSignal) =>
  request<WorkspaceAccess>(v1(`/workspaces/${encodeURIComponent(workspaceId)}/access`), { signal })

/** Users and groups the access picker can offer. */
/** People and groups for a picker; `guests`: existing Entra guests only (filtered server-side). */
export const searchPrincipals = (query: string, signal?: AbortSignal, guests = false) => {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (guests) params.set('guests', 'true')
  const qs = params.toString()
  return request<DirectoryPrincipal[]>(v1(`/directory/principals${qs ? `?${qs}` : ''}`), { signal })
}

/** Owner-only. Checked against POL-003 and the sharing policy server-side. */
export const grantWorkspaceAccess = (
  workspaceId: string,
  principalId: string,
  kind: PrincipalKind,
  role: AccessRole,
  signal?: AbortSignal,
) =>
  request<WorkspaceAccess>(v1(`/workspaces/${encodeURIComponent(workspaceId)}/access`), {
    method: 'POST',
    body: { principalId, kind, role },
    signal,
  })

/** Removes everything this principal has through Polaris-managed access. */
export const revokeWorkspaceAccess = (workspaceId: string, principalId: string, signal?: AbortSignal) =>
  request<WorkspaceAccess>(
    v1(`/workspaces/${encodeURIComponent(workspaceId)}/access/${encodeURIComponent(principalId)}`),
    { method: 'DELETE', signal },
  )

// --- group members and permission scans --------------------------------

const ws = (id: string) => `/workspaces/${encodeURIComponent(id)}`

/**
 * A nested group's path: the group IDs from the one granting access down to
 * its parent. The service re-checks it on every call.
 */
const viaQuery = (via?: readonly string[]) =>
  via && via.length ? `?via=${encodeURIComponent(via.join(','))}` : ''

/** `via`, plus `refresh=true` to read Microsoft 365 now rather than the API's short display cache. */
export const groupQuery = (via?: readonly string[], refresh?: boolean) =>
  `${viaQuery(via)}${refresh ? `${via && via.length ? '&' : '?'}refresh=true` : ''}`

/**
 * A group that grants access to the workspace (`sitegroup:<id>` or an Entra
 * object ID), or a group nested inside one, opened through `via`.
 */
export const getGroup = (
  workspaceId: string,
  ref: string,
  signal?: AbortSignal,
  via?: readonly string[],
  refresh?: boolean,
  page?: MemberPage,
) =>
  request<GroupDetail>(
    v1(`${ws(workspaceId)}/groups/${encodeURIComponent(ref)}${withPage(groupQuery(via, refresh), page)}`),
    { signal },
  )

/** Search and paging for a large group's members (Part 6, addendum C). */
export interface MemberPage {
  q?: string
  offset?: number
  limit?: number
}

function withPage(query: string, page?: MemberPage): string {
  if (!page) return query
  const params = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query)
  if (page.q) params.set('q', page.q)
  params.set('offset', String(page.offset ?? 0))
  params.set('limit', String(page.limit ?? 50))
  return `?${params.toString()}`
}

/** Read-only: every user in an Entra group, through its nested groups too. */
export const getEffectiveMembers = (
  workspaceId: string,
  ref: string,
  via?: readonly string[],
  signal?: AbortSignal,
  page?: MemberPage,
) =>
  request<EffectiveMembers>(
    v1(`${ws(workspaceId)}/groups/${encodeURIComponent(ref)}/effective-members${withPage(viaQuery(via), page)}`),
    { signal },
  )

export const addGroupMember = (
  workspaceId: string,
  ref: string,
  principalId: string,
  kind: PrincipalKind,
  signal?: AbortSignal,
  via?: readonly string[],
) =>
  request<GroupDetail>(v1(`${ws(workspaceId)}/groups/${encodeURIComponent(ref)}/members${viaQuery(via)}`), {
    method: 'POST',
    body: { principalId, kind },
    signal,
  })

export const removeGroupMember = (
  workspaceId: string,
  ref: string,
  memberId: string,
  signal?: AbortSignal,
  via?: readonly string[],
) =>
  request<GroupDetail>(
    v1(
      `${ws(workspaceId)}/groups/${encodeURIComponent(ref)}/members/${encodeURIComponent(memberId)}${viaQuery(via)}`,
    ),
    { method: 'DELETE', signal },
  )

/** The latest unique-permission scan of every workspace (summaries). */
export const listPermissionScans = (signal?: AbortSignal) =>
  request<PermissionScanSummary[]>(v1('/permission-scans'), { signal })

/** Scans every workspace with a site, in the background. */
export const scanAllPermissions = (signal?: AbortSignal) =>
  request<{ started: number }>(v1('/permission-scans'), { method: 'POST', signal })

export const getPermissionScan = (workspaceId: string, signal?: AbortSignal) =>
  request<PermissionScan>(v1(`${ws(workspaceId)}/permission-scan`), { signal })

export const startPermissionScan = (workspaceId: string, signal?: AbortSignal) =>
  request<PermissionScan>(v1(`${ws(workspaceId)}/permission-scan`), { method: 'POST', signal })

// --- Part 6, addendum C: the stored inventory, read only (no scan, no Microsoft 365 call) ---

function inventoryQuery(values: Record<string, string | number | undefined | null>): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(values)) if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  const s = params.toString()
  return s ? `?${s}` : ''
}

export const getPermissionOverview = (workspaceId: string, signal?: AbortSignal) =>
  request<PermissionOverview>(v1(`${ws(workspaceId)}/permission-scan/overview`), { signal })

export const getPermissionItems = (
  workspaceId: string,
  filters: ScopeFilters,
  offset: number,
  limit: number,
  signal?: AbortSignal,
) =>
  request<ScopePage>(
    v1(`${ws(workspaceId)}/permission-scan/items${inventoryQuery({ ...filters, offset, limit })}`),
    { signal },
  )

export const getPermissionItem = (workspaceId: string, library: string, path: string, signal?: AbortSignal) =>
  request<UniqueScope>(v1(`${ws(workspaceId)}/permission-scan/item${inventoryQuery({ library, path })}`), { signal })

export const getPermissionTree = (
  workspaceId: string,
  library: string | null,
  parent: string,
  offset = 0,
  signal?: AbortSignal,
) =>
  request<PermissionTreeLevel>(
    v1(`${ws(workspaceId)}/permission-scan/tree${inventoryQuery({ library, parent, offset })}`),
    { signal },
  )

/** Downloads the stored inventory as an Excel workbook; returns the file name. */
export const exportPermissions = (workspaceId: string) =>
  downloadFile(v1(`${ws(workspaceId)}/permission-scan/export`))

/** Workspaces the acting user actually has a relationship to — owner,
 *  secondary owner, member or reviewer — resolved server-side from the
 *  `X-Polaris-User` header. This is what "My Workspaces" should always call;
 *  `listWorkspaces` above returns the whole tenant and is for lookup/admin
 *  contexts (migrations picker, direct workspace management). */
export const listMyWorkspaces = (signal?: AbortSignal) =>
  request<ApiWorkspace[]>(v1('/workspaces?mine=true'), { signal })

export const getMetrics = (signal?: AbortSignal) =>
  request<Metric[]>(v1('/dashboard/metrics'), { signal })

export const getPendingActions = (signal?: AbortSignal) =>
  request<PendingActionCard[]>(v1('/dashboard/pending-actions'), { signal })

export const getAudit = (limit = 20, signal?: AbortSignal) =>
  request<AuditEvent[]>(v1(`/audit?limit=${limit}`), { signal })

// --- migrations ------------------------------------------------------------

/** Start a migration. The service hands it to the migration engine
 *  immediately (or for `scheduledAt`); progress arrives on later reads. */
/** Which of these site URLs still exist in the tenant: "present", "deleted" or "unknown". */
export const getSitePresence = (siteUrls: string[], signal?: AbortSignal) =>
  request<{ results: Record<string, 'present' | 'deleted' | 'unknown'> }>(v1('/governance/site-presence'), {
    method: 'POST',
    body: { siteUrls },
    signal,
  })

/** The document libraries on a SharePoint site (migration picker). */
export const listSharePointLibraries = (siteUrl: string, signal?: AbortSignal) =>
  request<SharePointLibrary[]>(v1(`/migrations/sharepoint/libraries?siteUrl=${encodeURIComponent(siteUrl)}`), {
    signal,
  })

/** One level of a library: the folders and files in `path` (the root when empty). */
export const listSharePointItems = (siteUrl: string, library: string, path = '', signal?: AbortSignal) =>
  request<SharePointListing>(
    v1(
      `/migrations/sharepoint/items?siteUrl=${encodeURIComponent(siteUrl)}&library=${encodeURIComponent(library)}` +
        `&path=${encodeURIComponent(path)}`,
    ),
    { signal },
  )

export const createMigration = (body: MigrationJobBody, signal?: AbortSignal) =>
  request<MigrationJob>(v1('/migrations'), {
    method: 'POST',
    body,
    signal,
  })

/** Start an Azure Files → Azure Files migration. The engine compiles a plan
 *  first; see `getLossReport` and `decidePlan`. */
export const createFileShareMigration = (body: FileShareMigrationBody, signal?: AbortSignal) =>
  request<MigrationJob>(v1('/migrations/file-share'), {
    method: 'POST',
    body,
    signal,
  })

/** The plan's loss report and verification findings, as last reported. */
export const getLossReport = (id: string, signal?: AbortSignal) =>
  request<LossReport>(v1(`/migrations/${id}/loss-report`), { signal })

/** Approve or reject a plan awaiting approval. 403 for the requester (they
 *  can't approve their own plan); 409 if it's no longer awaiting a decision. */
export const decidePlan = (id: string, approved: boolean, note?: string, signal?: AbortSignal) =>
  request<MigrationJob>(v1(`/migrations/${id}/decision`), {
    method: 'POST',
    body: { approved, note: note || null },
    signal,
  })

/** Groups migrations created for Deny carve-outs, with their drift. */
export const listExceptionGroups = (signal?: AbortSignal) =>
  request<ExceptionGroup[]>(v1('/exception-groups'), { signal })

export const listMigrations = (statusFilter?: string, signal?: AbortSignal) =>
  request<MigrationJob[]>(
    v1(`/migrations${statusFilter ? `?status_filter=${encodeURIComponent(statusFilter)}` : ''}`),
    { signal },
  )

export const getMigration = (id: string, signal?: AbortSignal) =>
  request<MigrationJob>(v1(`/migrations/${id}`), { signal })

/** Ask the engine to stop a migration that has not finished. Accepted (202),
 *  not done: the job shows 'Cancelled' once the engine confirms. 409 if it
 *  already finished. */
export const cancelMigration = (id: string, signal?: AbortSignal) =>
  request<MigrationJob>(v1(`/migrations/${id}/cancel`), {
    method: 'POST',
    signal,
  })

/** A migration engineer starts a SharePoint migration that was requested by
 *  someone without the right to execute it (Phase 7 roles). */
export const startMigration = (id: string, signal?: AbortSignal) =>
  request<MigrationJob>(v1(`/migrations/${id}/start`), {
    method: 'POST',
    signal,
  })

/** Requested, waiting for a migration engineer to start it: the engine hasn't seen it yet. */
export const isHeldMigration = (job: Pick<MigrationJob, 'status' | 'sourceKind' | 'planHash'>) =>
  job.status === 'AwaitingApproval' && job.sourceKind !== 'azureFiles' && !job.planHash

// --- DMS workspaces -------------------------------------------------------------

const dms = (workspaceId: string, path = '') => v1(`/workspaces/${workspaceId}/dms${path}`)

export const getDmsStructure = (workspaceId: string, signal?: AbortSignal) =>
  request<DmsStructure>(dms(workspaceId), { signal })

export const listDmsItems = (
  workspaceId: string,
  library: string,
  view: string,
  parentId: string | null,
  signal?: AbortSignal,
) => {
  const q = new URLSearchParams({ library, view })
  if (parentId) q.set('parentId', parentId)
  return request<DmsItem[]>(dms(workspaceId, `/items?${q.toString()}`), { signal })
}

export const createDmsItem = (workspaceId: string, body: DmsCreateBody) =>
  request<DmsItem>(dms(workspaceId, '/items'), { method: 'POST', body })

export const updateDmsItem = (workspaceId: string, itemId: string, fields: Record<string, unknown>) =>
  request<DmsItem>(dms(workspaceId, `/items/${itemId}`), { method: 'PATCH', body: { fields } })

export const deleteDmsItem = (workspaceId: string, itemId: string) =>
  request<void>(dms(workspaceId, `/items/${itemId}`), { method: 'DELETE' })

export type DmsAction = 'open' | 'checkout' | 'checkin' | 'submit' | 'approve' | 'reject' | 'record' | 'convert'

export const dmsAction = (workspaceId: string, itemId: string, action: DmsAction, comment?: string) =>
  request<DmsItem>(dms(workspaceId, `/items/${itemId}/${action}`), {
    method: 'POST',
    body: comment ? { comment } : {},
  })

export const removeDmsRecord = (workspaceId: string, itemId: string) =>
  request<DmsItem>(dms(workspaceId, `/items/${itemId}/record`), { method: 'DELETE' })

/** The document's text, properties and history, for the in-app viewer. */
export const getDmsPreview = (workspaceId: string, itemId: string, signal?: AbortSignal) =>
  request<DmsPreview>(dms(workspaceId, `/items/${itemId}/preview`), { signal })

/** Download the file (a record's PDF, or the template it came from); returns its name. */
export async function downloadDmsFile(workspaceId: string, itemId: string): Promise<string> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${dms(workspaceId, `/items/${itemId}/file`)}`, {
      headers: await authHeaders(),
      cache: 'no-store',
    })
  } catch (cause) {
    throw new ApiError('Could not reach the RENORYS API to download the file.', 0, String(cause))
  }
  if (!response.ok) {
    let detail: string | undefined
    try {
      const body = await response.json()
      noteIdentityRefusal(response.status, body)
      detail = body?.detail
    } catch {
      // not JSON
    }
    throw new ApiError(typeof detail === 'string' ? detail : 'The file could not be downloaded.', response.status)
  }
  const filename = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'document'
  const url = URL.createObjectURL(await response.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}


/** Download a file the API serves (an export), with the signed-in person's token; returns its name. */
export async function downloadFile(path: string): Promise<string> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { headers: await authHeaders(), cache: 'no-store' })
  } catch (cause) {
    throw new ApiError('Could not reach the RENORYS API to download the file.', 0, String(cause))
  }
  if (!response.ok) {
    let detail: string | undefined
    try {
      const body = await response.json()
      noteIdentityRefusal(response.status, body)
      detail = body?.detail
    } catch {
      // not JSON
    }
    throw new ApiError(typeof detail === 'string' ? detail : 'The file could not be downloaded.', response.status)
  }
  const filename = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'export.csv'
  const url = URL.createObjectURL(await response.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}
