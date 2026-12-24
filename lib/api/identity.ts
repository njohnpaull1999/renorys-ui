/**
 * Administration → Identity, Roles & Licensing (services/api/app/api/routes/identity.py).
 *
 * The Entra directory (users and groups), RENORYS roles, role assignments,
 * licence consumption, Explain Access and the identity audit. The server
 * decides every rule (delegation, approval, licence, eligibility); this client
 * only carries what it reports.
 */

import { ApiError, API_BASE_URL, authHeaders, noteIdentityRefusal, request, v1 } from '@/lib/api/client'
import type { ModuleId } from '@/lib/api/entitlements'

export type AccountType = 'member' | 'guest' | 'service'
export type AssignmentState = 'active' | 'scheduled' | 'expired' | 'pending' | 'rejected' | 'suspended'
export type ConsumptionState = 'seat-held' | 'eligible' | 'counted' | 'not-counted'

export interface PermissionInfo {
  id: string
  module: ModuleId | 'platform'
  label: string
  description: string
  privileged: boolean
  reserved: boolean
}

export interface Catalogue {
  permissions: PermissionInfo[]
  scopes: { id: string; label: string }[]
  modules: { id: ModuleId; label: string }[]
  builtinVersion: string
}

export interface Role {
  id: string
  name: string
  description: string
  builtin: boolean
  category: string
  permissions: string[]
  modules: ModuleId[]
  scopes: string[]
  assignableTo: 'users' | 'groups' | 'both'
  status: 'active' | 'disabled'
  version: number
  createdBy: string | null
  createdAt: string | null
  updatedAt: string | null
  privileged: boolean
  platformOnly: boolean
  systemOnly: boolean
  cloneable: boolean
  clonedFrom: string | null
  definitionVersion: string
  users: number
  groups: number
  pending: number
}

export interface RoleAssignment {
  id: string
  roleId: string
  roleName: string
  roleStatus: string
  modules: ModuleId[]
  principalType: 'user' | 'group'
  principalId: string
  principalName: string
  principalUpn: string | null
  scope: string
  scopeLabel: string
  status: 'active' | 'pending' | 'rejected' | 'suspended'
  state: AssignmentState
  startsAt: string | null
  endsAt: string | null
  justification: string
  createdBy: string
  createdAt: string | null
  decidedBy: string | null
  decidedAt: string | null
  decisionNote: string | null
  origin: 'direct' | 'migrated'
  legacyId: string | null
  highPrivilege: boolean
}

export interface RoleDetail extends Role {
  assignments: RoleAssignment[]
}

export interface HeldRole {
  assignmentId: string
  roleId: string
  roleName: string
  scope: string
  state: AssignmentState
  viaGroupId?: string
  viaGroupName?: string
}

export interface DirectoryUserRow {
  id: string
  displayName: string
  upn: string
  mail: string | null
  department: string | null
  jobTitle: string | null
  accountType: AccountType
  enabled: boolean | null
  lastSynced: string | null
  directRoles: HeldRole[]
  inheritedRoles: HeldRole[]
  modules: ModuleId[]
  consumption: Partial<Record<ModuleId, ConsumptionState>>
}

export interface GrantOut {
  permission: string
  label: string
  module: ModuleId | 'platform'
  scope: string
  scopeLabel: string
  roleId: string
  roleName: string
  assignmentId: string | null
  source: 'direct' | 'group' | 'deployment' | 'baseline'
  via: string
  viaId: string | null
}

export interface HistoryEntry {
  id: string
  occurredAt: string | null
  actor: string
  action: string
  detail: string
  area?: string
}

export interface UserDetail extends DirectoryUserRow {
  entitlement: {
    modules: ModuleId[]
    noSeat: ModuleId[]
    enforced: boolean
    unverified: string | null
    seatHeld: Partial<Record<ModuleId, boolean>>
  }
  permissions: GrantOut[]
  groups: { id: string; name: string; assigned: boolean }[] | null
  assignedGroups: { id: string; name: string }[]
  history: HistoryEntry[]
}

export interface Page<T> {
  items: T[]
  total: number
  nextCursor: string | null
}

export interface UserFilters {
  q?: string
  department?: string
  status?: 'enabled' | 'disabled'
  accountType?: AccountType
  role?: string
  module?: ModuleId
  noRole?: boolean
}

export interface GroupRow {
  id: string
  displayName: string
  mail: string | null
  description: string | null
  groupType: string
  securityEnabled: boolean
  onPremises: boolean
  roles: RoleAssignment[]
  members: number | null
  incomplete: boolean
}

export interface GroupDetail extends Omit<GroupRow, 'members' | 'incomplete'> {
  memberCount: number | null
  disabledMembers: number | null
  truncated: boolean
  members: { id: string; name: string; email: string | null; enabled: boolean | null }[]
  nested: { id: string; name: string; members: number | null }[] | null
  overlaps: { roleName: string; with: string; withType: string; scope: string; people: number }[]
}

export interface ModuleConsumption {
  id: ModuleId
  label: string
  state: string
  seats: number | null
  eligible: number
  held: number | null
  available?: number | null
  overLicence?: boolean
}

export interface Overview {
  you: { upn: string; authority: 'root' | 'deployment' | 'delegated' | null; scopes: string[]; manageRoles: boolean }
  directory: DirectoryStats
  roles: { builtin: number; custom: number; disabled: number }
  assignments: { total: number; users: number; groups: number } & Partial<Record<AssignmentState, number>>
  pending: RoleAssignment[]
  modules: ModuleConsumption[]
  enforced: boolean
  seatPolicy: string
  breakGlass: boolean
  incomplete: string[]
  disabledInGroups: number
  eligibility: Eligibility
  migration: {
    migrated: number
    review: { legacyId: string; group: string; reason: string }[]
    notes: { legacyId: string; group: string; note: string }[]
  }
}

export interface SyncOutcome {
  status: 'running' | 'completed' | 'failed'
  startedAt?: string
  finishedAt?: string
  actor?: string
  source?: 'microsoft-graph' | 'demo'
  users?: number
  groups?: number
  removedUsers?: number
  removedGroups?: number
  error?: string
}

export interface DirectoryStats {
  users: number
  groups: number
  disabled: number
  guests: number
  service: number
  lastSync: SyncOutcome | null
}

export interface Eligibility {
  allowGuests: boolean
  allowServiceAccounts: boolean
}

export interface Consumption {
  modules: ModuleConsumption[]
  seatPolicy: string
  seatsEnforced: boolean
  enforced: boolean
  incomplete: string[]
  disabledInGroups: number
}

export interface PrincipalRef {
  type: 'user' | 'group'
  id: string
}

export interface AssignInput {
  roleId: string
  principals: PrincipalRef[]
  scope: string
  startsAt?: string | null
  endsAt?: string | null
  justification: string
}

export interface Preview {
  role: string
  privileged: boolean
  requiresApproval: boolean
  refusal: string | null
  people: number
  modules: {
    module: ModuleId
    label: string
    licensed: boolean
    seats: number | null
    held: number | null
    eligibleNow: number
    additionalEligible: number
    available: number | null
    overLimit: boolean
  }[]
  seatPolicy: string
  seatsEnforced: boolean
  incomplete: string[]
  platformOnly: boolean
}

/** Several roles, each at its own scope, for the same users and groups. */
export interface AssignManyInput {
  roles: { roleId: string; scope: string }[]
  principals: PrincipalRef[]
  startsAt?: string | null
  endsAt?: string | null
  justification: string
}

/** What a multi-role assignment would do, before it's applied. */
export interface BatchPreview {
  items: {
    roleId: string
    roleName?: string
    scope: string
    scopeLabel?: string
    privileged?: boolean
    platformOnly?: boolean
    requiresApproval?: boolean
    refusal: string | null
    /** Chosen people or groups who already hold this role at this scope. */
    alreadyHeldBy?: string[]
  }[]
  /** Enabled people reached, each counted once. */
  people: number
  /** Per module, across every chosen role: a person counts once however many roles. */
  modules: (Preview['modules'][number] & { roles: string[] })[]
  /** The roles each chosen user or group holds now. */
  principals: { id: string; name: string; roles: { roleId: string; roleName: string; scope: string; state: string }[] }[]
  seatPolicy: string
  seatsEnforced: boolean
  incomplete: string[]
  requiresApproval: boolean
  blocked: boolean
}

export interface Explanation {
  allowed: boolean
  permission: string
  label: string
  steps: { layer: string; passed: boolean; detail: string }[]
  grant: GrantOut | null
}

export interface RoleInput {
  name: string
  description: string
  permissions: string[]
  scopes: string[]
  assignableTo: 'users' | 'groups' | 'both'
  version?: number
}

const base = (path: string) => v1(`/identity${path}`)
const enc = encodeURIComponent

function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '' && v !== false) q.set(k, String(v))
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}

export const getCatalogue = (signal?: AbortSignal) => request<Catalogue>(base('/permissions'), { signal })
export const getOverview = (signal?: AbortSignal) => request<Overview>(base('/overview'), { signal })
export const getDepartments = (signal?: AbortSignal) => request<string[]>(base('/departments'), { signal })
export const syncDirectory = () => request<SyncOutcome>(base('/directory/sync'), { method: 'POST' })
export const getDirectoryStatus = (signal?: AbortSignal) => request<DirectoryStats>(base('/directory/status'), { signal })

export const listUsers = (f: UserFilters, cursor: string | null, limit = 25, signal?: AbortSignal) =>
  request<Page<DirectoryUserRow>>(base(`/users${query({ ...f, cursor, limit })}`), { signal })
export const getUser = (id: string, signal?: AbortSignal) =>
  request<UserDetail>(base(`/users/${enc(id)}`), { signal })
export const refreshUser = (id: string) =>
  request<DirectoryUserRow>(base(`/users/${enc(id)}/refresh`), { method: 'POST' })
export const explainAccess = (id: string, body: { permission: string; resourceKind?: string; resourceId?: string }) =>
  request<Explanation>(base(`/users/${enc(id)}/explain`), { method: 'POST', body })

export const listGroups = (q: string, cursor: string | null, limit = 25, signal?: AbortSignal) =>
  request<Page<GroupRow>>(base(`/groups${query({ q, cursor, limit })}`), { signal })
export const getGroup = (id: string, signal?: AbortSignal) =>
  request<GroupDetail>(base(`/groups/${enc(id)}`), { signal })

export const listRoles = (signal?: AbortSignal) => request<Role[]>(base('/roles'), { signal })
export const getRole = (id: string, signal?: AbortSignal) => request<RoleDetail>(base(`/roles/${enc(id)}`), { signal })
export const createRole = (body: RoleInput) => request<Role>(base('/roles'), { method: 'POST', body })
export const updateRole = (id: string, body: RoleInput) =>
  request<Role>(base(`/roles/${enc(id)}`), { method: 'PUT', body })
export const cloneRole = (id: string, name: string) =>
  request<Role>(base(`/roles/${enc(id)}/clone`), { method: 'POST', body: { name } })
export const setRoleEnabled = (id: string, enabled: boolean) =>
  request<Role>(base(`/roles/${enc(id)}/status`), { method: 'POST', body: { enabled } })
export const deleteRole = (id: string) => request<void>(base(`/roles/${enc(id)}`), { method: 'DELETE' })
export const reassignRole = (id: string, toRoleId: string, justification: string) =>
  request<{ moved: { from: string; to: string; status: string }[]; failed: { id: string; principal: string; reason: string }[] }>(
    base(`/roles/${enc(id)}/reassign`), { method: 'POST', body: { toRoleId, justification } })

export const listRoleAssignments = (f: { state?: string; role?: string; principal?: string } = {}, signal?: AbortSignal) =>
  request<RoleAssignment[]>(base(`/assignments${query(f)}`), { signal })
export const previewAssignment = (body: AssignInput, signal?: AbortSignal) =>
  request<Preview>(base('/assignments/preview'), { method: 'POST', body, signal })
export const assignRole = (body: AssignInput) =>
  request<RoleAssignment[]>(base('/assignments'), { method: 'POST', body })
export const previewAssignments = (body: AssignManyInput, signal?: AbortSignal) =>
  request<BatchPreview>(base('/assignments/batch/preview'), { method: 'POST', body, signal })
/** Every role is checked before any is saved: one refusal leaves nothing applied. */
export const assignRoles = (body: AssignManyInput) =>
  request<RoleAssignment[]>(base('/assignments/batch'), { method: 'POST', body })
export const decideAssignment = (id: string, approve: boolean, note?: string) =>
  request<RoleAssignment>(base(`/assignments/${enc(id)}/${approve ? 'approve' : 'reject'}`),
    { method: 'POST', body: { note: note || null } })
export const removeAssignment = (id: string, reason?: string) =>
  request<void>(base(`/assignments/${enc(id)}${query({ reason })}`), { method: 'DELETE' })

export const getConsumption = (signal?: AbortSignal) => request<Consumption>(base('/consumption'), { signal })
export const getIdentityAudit = (signal?: AbortSignal) => request<HistoryEntry[]>(base('/audit'), { signal })
export const setEligibility = (body: Partial<Eligibility>) =>
  request<Eligibility>(base('/eligibility'), { method: 'PUT', body })

/** The filtered directory as CSV (audited by the service). */
export async function exportUsers(f: UserFilters): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${base(`/users/export${query({ ...f })}`)}`, {
      headers: await authHeaders(),
      cache: 'no-store',
    })
  } catch (cause) {
    throw new ApiError('Could not reach the RENORYS API to export.', 0, String(cause))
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
    throw new ApiError(typeof detail === 'string' ? detail : 'The export could not be downloaded.', response.status)
  }
  const url = URL.createObjectURL(await response.blob())
  const a = Object.assign(document.createElement('a'), { href: url, download: 'renorys-identity-users.csv' })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
