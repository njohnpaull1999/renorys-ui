/**
 * RENORYS licensing and module entitlements (services/api/app/api/routes/entitlements.py).
 *
 * `getMyEntitlements` drives the navigation; the rest is Administration →
 * Licensing & Entitlements. The server enforces every rule: what the
 * navigation hides is also refused by the API.
 */

import { request, v1 } from '@/lib/api/client'
import type { AuditEvent } from '@/lib/api/types'

export type ModuleId = 'workspace' | 'migration' | 'archive' | 'copilot' | 'agents' | 'environments'

export interface ModuleInfo {
  id: ModuleId
  label: string
}

export interface MyEntitlements {
  modules: ModuleId[]
  adminModules: ModuleId[]
  /** Module administrator of at least one module: only those modules' administration. */
  administrator: boolean
  /** Platform administrator: all of Administration. */
  platformAdmin: boolean
  /** Enforcement suspended by break-glass recovery. */
  breakGlass: boolean
  /** May open Licensing & Entitlements. */
  licensingAdmin: boolean
  /** Off: everyone keeps every licensed module (the rollout default). */
  enforced: boolean
  sources: Partial<Record<ModuleId, string[]>>
  /** Set when group membership couldn't be checked. */
  unverified: string | null
  graceModules: ModuleId[]
  /** Entitled through a group, but every licensed seat is in use (seat policy "enforce"). */
  noSeat?: ModuleId[]
  allModules: ModuleInfo[]
  /** RENORYS permissions held at some scope (Phase 7 roles); older APIs send none. */
  permissions?: string[]
  /** Permission → the scopes it is held at (`tenant`, `own`, `division:FIN` …). */
  scopes?: Record<string, string[]>
  /** A RENORYS Service Administrator: Service Management, Users & Access, Licensing and Audit. */
  serviceAdmin?: boolean
  /** Modules whose service the organisation has switched off (Service Management). */
  inactiveModules?: ModuleId[]
}

export const getMyEntitlements = (signal?: AbortSignal) =>
  request<MyEntitlements>(v1('/me/entitlements'), { signal })

export type LicenceState = 'active' | 'grace' | 'expired' | 'unlicensed'

export interface ModuleLicence {
  id: ModuleId
  label: string
  state: LicenceState
  seats: number | null
  consumed: number | null
  /** Seats held (seat policy "enforce"). */
  held?: number | null
  expires: string | null
  graceDays: number
}

export interface TenantLicence {
  modules: ModuleLicence[]
  enforced: boolean
  cacheSeconds: number
  /** `commercial` or `development`. */
  mode: string
  /** `signed` (verified REN-IT licence) or `settings` (development, unsigned). */
  origin: string
  licenceError: string | null
  licenceId: string
  customer: string
  fingerprint: string
  breakGlass: boolean
  /** `report`: seats counted, never refused. `enforce`: a seat per person; refused when none is free. */
  seatPolicy: SeatPolicy
  source: string
}

export type SeatPolicy = 'report' | 'enforce'

export interface EntitlementConfigInput {
  enforced?: boolean
  cacheSeconds?: number
  seatPolicy?: SeatPolicy
}

export const getActivationCheck = (signal?: AbortSignal) =>
  request<{ ready: boolean; problems: string[] }>(v1('/entitlements/activation-check'), { signal })

export const getTenantLicence = (consumption = false, signal?: AbortSignal) =>
  request<TenantLicence>(v1(`/entitlements/licence${consumption ? '?consumption=true' : ''}`), { signal })

export type AssignmentRole = 'user' | 'administrator' | 'licensing-administrator'

export interface Assignment {
  id: string
  groupId: string
  groupName: string
  modules: ModuleId[]
  role: AssignmentRole
  enabled: boolean
  expiresAt: string | null
  createdBy: string
  createdAt: string | null
  updatedAt: string | null
}

export interface AssignmentInput {
  groupId: string
  groupName: string
  modules: ModuleId[]
  role: AssignmentRole
  enabled: boolean
  expiresAt: string | null
}

export const listAssignments = (signal?: AbortSignal) =>
  request<Assignment[]>(v1('/entitlements/assignments'), { signal })

export const createAssignment = (body: AssignmentInput) =>
  request<Assignment>(v1('/entitlements/assignments'), { method: 'POST', body })

export const updateAssignment = (id: string, body: AssignmentInput) =>
  request<Assignment>(v1(`/entitlements/assignments/${encodeURIComponent(id)}`), { method: 'PUT', body })

export const deleteAssignment = (id: string) =>
  request<void>(v1(`/entitlements/assignments/${encodeURIComponent(id)}`), { method: 'DELETE' })

export const updateEntitlementConfig = (body: EntitlementConfigInput) =>
  request<{ enforced: boolean; cacheSeconds: number; seatPolicy: SeatPolicy }>(v1('/entitlements/config'),
    { method: 'PUT', body })

/** Free seats held by people no longer entitled, or whose account is disabled. */
export const reclaimSeats = () =>
  request<{ module: ModuleId; upn: string | null }[]>(v1('/entitlements/seats/reclaim'), { method: 'POST' })

export const refreshEntitlements = () => request<void>(v1('/entitlements/refresh'), { method: 'POST' })

export interface LicensedUser {
  id: string
  displayName: string
  email: string | null
  modules: ModuleId[]
  via: Partial<Record<ModuleId, string[]>>
  administratorOf: ModuleId[]
  overlapping: ModuleId[]
}

export interface LicensedUsers {
  users: LicensedUser[]
  consumed: Record<ModuleId, number>
  /** Groups whose membership couldn't be read in full. */
  incomplete: string[]
}

export const getLicensedUsers = (signal?: AbortSignal) =>
  request<LicensedUsers>(v1('/entitlements/users'), { signal })

export interface UserCheck {
  upn: string
  modules: ModuleId[]
  adminModules: ModuleId[]
  sources: Partial<Record<ModuleId, string[]>>
  enforced: boolean
  unverified: string | null
}

export const checkUserEntitlement = (upn: string) =>
  request<UserCheck>(v1(`/entitlements/check?upn=${encodeURIComponent(upn)}`))

export const getEntitlementAudit = (signal?: AbortSignal) =>
  request<AuditEvent[]>(v1('/entitlements/audit'), { signal })

// --- module readiness ----------------------------------------------------

export type ReadinessStatus =
  | 'Ready'
  | 'Ready (some prerequisites not verified)'
  | 'Configuration required'
  | 'API permission required'
  | 'Microsoft licence required'
  | 'RENORYS licence required'
  | 'Not available from Microsoft'

export interface CapabilityReadiness {
  key: string
  label: string
  /** The rest of the module works without it. */
  optional: boolean
  status: ReadinessStatus
  why: string
  permissions: { anyOf: string[]; status: 'granted' | 'missing' | 'not verified'; grantedAs: string | null }[]
  microsoftLicence: { required: string | null; status: 'present' | 'not found' | 'not verified' | 'not needed'; found?: string[] }
  infrastructure: { need: string; status: 'configured' | 'not configured' | 'not verified' }[]
}

export interface ModuleReadiness {
  module: ModuleId
  label: string
  licensed: boolean
  licenceState: string
  youMayUse: boolean | null
  status: 'Operational' | 'Partially operational' | 'Awaiting prerequisites'
  capabilities: CapabilityReadiness[]
}

export interface Readiness {
  checkedAt: string
  microsoft: { skus: string[] | null; roles: string[] | null; error: string | null }
  modules: ModuleReadiness[]
}

/** RENORYS licence, Microsoft licence, API permissions and infrastructure per capability (administrators). */
export const getReadiness = (refresh = false, signal?: AbortSignal) =>
  request<Readiness>(v1(`/entitlements/readiness${refresh ? '?refresh=true' : ''}`), { signal })
