/**
 * RENORYS Administration (services/api/app/api/routes/administration.py): Service
 * Management, Users & Access, Licensing and administrative Audit. The API checks
 * every request; what a page hides is also refused there.
 */

import { ApiError, request, v1 } from '@/lib/api/client'
import type { ApprovalProgress, OutstandingApproval } from '@/lib/api/governance'

export type ServiceId = 'workspace' | 'archive' | 'migration' | 'environments' | 'agents'

export const SERVICE_ORDER: ServiceId[] = ['workspace', 'archive', 'migration', 'environments', 'agents']

export interface ServiceState {
  id: ServiceId
  label: string
  description: string
  modules: string[]
  licensed: boolean
  active: boolean
  licenceState: string
  changedBy: string | null
  changedAt: string | null
  purchased: number | null
  consumed: number | null
  available: number | null
  percent: number | null
  licensingModel: string
  licensingModelLabel: string
}

export interface ServicesResponse {
  items: ServiceState[]
  summary: { licensed: number; active: number; inactive: number; notLicensed: number }
  canManage: boolean
}

export type Availability = 'available' | 'disabled' | 'not-licensed'

export interface UserServiceCell {
  assigned: boolean
  direct: boolean
  inheritedFrom: string[]
  roles: string[]
  effective: boolean
  availability: Availability
}

export type AccessStatus = 'active' | 'administration-only' | 'no-access' | 'disabled-account'

export interface AccessUserRow {
  type: 'user'
  id: string
  name: string
  upn: string | null
  department: string | null
  enabled: boolean | null
  serviceAdmin: boolean
  /** A platform administrator named in the deployment (GOVERNANCE_ADMINS): every service's administration, outside RBAC. */
  deploymentAdmin?: boolean
  otherAdminRoles: string[]
  services: Record<ServiceId, UserServiceCell>
  status: AccessStatus
  consuming: ServiceId[]
}

export interface AccessSummary {
  users: number
  serviceAdmins: number
  active: number
  inherited: number
  capacity: Record<ServiceId, { purchased: number | null; consumed: number }>
}

export interface UsersPage {
  items: AccessUserRow[]
  total: number
  nextOffset: number | null
  summary: AccessSummary
}

export interface AccessGroupRow {
  type: 'group'
  id: string
  name: string
  members: number | null
  services: Partial<Record<ServiceId, string[]>>
}

export interface DirectRole {
  assignmentId: string
  roleId: string
  roleName: string
  scope: string
  state: string
  builtin: boolean
  endsAt: string | null
}

export interface PanelService {
  label: string
  licensed: boolean
  active: boolean
  availability: Availability
  on: boolean
  direct: DirectRole[]
  inheritedFrom: string[]
  workspaceRole: 'user' | 'administrator' | null
  effective: boolean
}

export interface PrincipalDetail {
  type: 'user' | 'group'
  id: string
  name: string
  upn: string | null
  department: string | null
  jobTitle?: string | null
  enabled: boolean | null
  accountType?: string
  members?: number | null
  consuming?: ServiceId[]
  serviceAdmin: boolean
  /** A platform administrator named in the deployment (GOVERNANCE_ADMINS): read only here. */
  deploymentAdmin?: boolean
  serviceAdminAssignmentId: string | null
  services: Record<ServiceId, PanelService>
  otherRoles: { assignmentId: string; roleName: string; scope: string; state: string }[]
  effective: { modules: string[]; adminModules: string[]; unverified: string | null; noSeat: string[]; enforced: boolean } | null
}

export interface AccessChange {
  serviceAdmin?: boolean
  services: Partial<Record<ServiceId, boolean>>
  workspaceRole?: 'user' | 'administrator' | null
  confirm?: boolean
}

export interface DirectoryHit {
  type: 'user' | 'group'
  id: string
  name: string
  detail: string | null
  guest: boolean
}

export interface LicensingResponse {
  subscription: {
    customer: string
    plan: string
    status: string
    start: string | null
    renewal: string | null
    mode: string
    source: string
    licenceId: string | null
    error: string | null
  }
  services: (ServiceState & {
    entitlements: { module: string; label: string; licensed: boolean; seats: number | null; state: string; expires: string | null; graceDays: number | null }[]
  })[]
  notifications: {
    thresholds: { percent: number; label: string; customer: boolean; commercial: boolean }[]
    customerRecipients: number
    commercial: {
      enabled: boolean
      configured: boolean
      /** 'pending' until REN-IT supplies a valid recipient (a deployment secret). */
      configuration: 'configured' | 'pending'
      recipientCount: number
      rejectedRecipients: number
      thresholds: number[]
      delivery: string
      controlledBy: string
    }
    canManage: boolean
  }
}

export interface ConsumptionRow {
  userId: string
  name: string
  upn: string | null
  service: ServiceId
  serviceLabel: string
  assignment: 'direct' | 'inherited' | 'direct and inherited'
  via: string[]
  consumption: number
}

export interface AdminAuditEvent {
  id: string
  at: string
  actor: string
  action: string
  target: string
  detail: string
  category: string
  correlationId: string | null
  outcome: 'succeeded' | 'refused' | 'failed'
}

const base = (p: string) => v1(`/administration${p}`)
const enc = encodeURIComponent
const qs = (o: Record<string, string | number | null | undefined>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const getServices = (signal?: AbortSignal) => request<ServicesResponse>(base('/services'), { signal })
export const setServiceActive = (id: ServiceId, active: boolean, confirm = false) =>
  request<ServiceState>(base(`/services/${id}`), { method: 'PUT', body: { active, confirm } })
export const getServiceOperations = (id: ServiceId) =>
  request<{ activeOperations: string[] }>(base(`/services/${id}/operations`))

export const listAccessUsers = (f: { q?: string; service?: string; view?: string; offset?: number; limit?: number }, signal?: AbortSignal) =>
  request<UsersPage>(base(`/users${qs(f)}`), { signal })
export const listAccessGroups = (signal?: AbortSignal) => request<{ items: AccessGroupRow[] }>(base('/groups'), { signal })
export const searchDirectory = (q: string, signal?: AbortSignal) =>
  request<{ items: DirectoryHit[] }>(base(`/directory/search${qs({ q })}`), { signal })
export const getPrincipal = (kind: 'user' | 'group', id: string, signal?: AbortSignal) =>
  request<PrincipalDetail>(base(`/principals/${kind}/${enc(id)}`), { signal })
export const savePrincipal = (kind: 'user' | 'group', id: string, body: AccessChange) =>
  request<PrincipalDetail>(base(`/principals/${kind}/${enc(id)}`), { method: 'PUT', body })

export const getLicensing = (signal?: AbortSignal) => request<LicensingResponse>(base('/licensing'), { signal })
export const getConsumption = (f: { q?: string; service?: string; offset?: number; limit?: number }, signal?: AbortSignal) =>
  request<{ items: ConsumptionRow[]; total: number; nextOffset: number | null }>(base(`/licensing/consumption${qs(f)}`), { signal })
export const setLicenceNotifications = (thresholds: Record<string, boolean>) =>
  request<{ thresholds: Record<string, boolean> }>(base('/licensing/notifications'), { method: 'PUT', body: { thresholds } })

export const getAdminAudit = (f: { category?: string; q?: string; limit?: number } = {}, signal?: AbortSignal) =>
  request<{ items: AdminAuditEvent[] }>(base(`/audit${qs(f)}`), { signal })

export const getAdminOverview = (signal?: AbortSignal) =>
  request<{ services: { active: number; licensed: number; total: number }; users: AccessSummary; serviceAdmin: boolean; serviceAdministrators: number }>(base('/overview'), { signal })

/** CSV exports go through the API with the signed-in person's token, then save as a file. */
export async function downloadCsv(path: '/users/export' | '/licensing/consumption/export' | '/requests/export', params: Record<string, string | undefined>) {
  const { downloadFile } = await import('@/lib/api/client')
  return downloadFile(base(`${path}${qs(params)}`))
}

/** The server asks for confirmation (409 with `needsConfirmation`): the reasons to show. */
export function confirmationOf(e: unknown): { message: string; details: string[] } | null {
  if (!(e instanceof ApiError)) return null
  const d = e.body as { detail?: { needsConfirmation?: boolean; message?: string; confirm?: string[] } } | undefined
  if (d?.detail?.needsConfirmation) return { message: d.detail.message ?? 'Confirm', details: d.detail.confirm ?? [] }
  return null
}

// --- All Requests: every request in the services the caller oversees (read only) ---------------

export interface AdminRequestRow {
  family: string
  id: string
  reference: string
  module: string
  type: string
  target: string
  requester: string | null
  createdAt: string | null
  updatedAt: string | null
  status: string
  moduleStatus: string
  stage: string | null
  pendingApprover: string | null
  reason: string | null
  view: string | null
  open: boolean
}

export interface AdminRequestsPage {
  items: AdminRequestRow[]
  total: number
  offset: number
  limit: number
  totals: { all: number; open: number; failed: number; awaiting: number }
  types: string[]
  statuses: string[]
  services: string[]
  unread: string[]
}

export interface AdminRequestFilters {
  q?: string
  type?: string
  status?: string
  service?: string
  state?: 'open' | 'closed'
  offset?: number
  limit?: number
}

export interface AdminRequestDetail {
  item: AdminRequestRow
  facts: Record<string, string | number>
  decisions: {
    stage: string | null
    approver: string | null
    decision: string | null
    decidedBy: string | null
    decidedAt: string | null
    comment: string | null
    basis: string | null
    current: boolean
    override?: boolean
    requesterApproval?: { by: string; at: string; comment: string | null } | null
  }[]
  /** Approvals still needed and who may give them (new workspaces and new guests). */
  outstanding?: OutstandingApproval[]
  /** Nominee approvals: the stage and each nominee, an override shown for what it was. */
  approvalProgress?: ApprovalProgress | null
  /** Set when a Service Administrator approved by override: who, when, why and which stages. */
  override?: { by: string | null; at: string | null; justification: string | null; stages: string[] } | null
  /** A Service Administrator may approve by override now (the setting is on). */
  canOverride?: boolean
  overrideReason?: string | null
  history: { at: string | null; actor: string | null; action: string | null; detail: string | null }[]
  execution: { step: string | null; status: string | null; detail: string | null }[]
  audit: { at: string | null; actor: string; action: string; target: string; detail: string }[]
}

export const getAllRequests = (f: AdminRequestFilters, signal?: AbortSignal) =>
  request<AdminRequestsPage>(base(`/requests${qs({ ...f })}`), { signal })

export const getAdminRequest = (family: string, id: string, signal?: AbortSignal) =>
  request<AdminRequestDetail>(base(`/requests/${enc(family)}/${enc(id)}`), { signal })
