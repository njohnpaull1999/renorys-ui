/**
 * Power Platform self-service governance (environments, apps, flows).
 *
 * Environments, apps and flows a user already has come from the service's
 * Power Platform provider — demo data until an admin connection exists
 * (`source: 'demo'`). Environment requests are real governed records; their
 * provisioning is simulated.
 */

import { request, v1 } from '@/lib/api/client'

export type EnvironmentType = 'Developer' | 'Sandbox' | 'Trial' | 'Production'
export type EnvironmentStatus = 'Pending approval' | 'Provisioning' | 'Active' | 'Rejected' | 'Failed'
export type Region = 'United Kingdom' | 'Europe'
export type DataPolicy = 'Business data only' | 'Standard'
export type Classification = 'Internal' | 'Confidential' | 'Strictly Confidential'

export interface PowerPlatformOverview {
  environments: number
  apps: number
  flows: number
  requestsPending: number
  awaitingYourApproval: number
  dlpIssues: number
  dlpNote: string
  adminConnectionConfigured: boolean
  adminConnectionNote: string
  source: string
}

export interface PpEnvironment {
  id: string
  name: string
  type: EnvironmentType
  region: Region
  status: EnvironmentStatus
  division: string
  primaryOwner: string
  secondaryOwner: string | null
  dataPolicy: DataPolicy
  dataverse: boolean
  classification: Classification
  createdAt: string
  source: 'demo' | 'request'
  securityGroup: string | null
  purpose: string | null
  requestedBy: string | null
  provisioningStartedAt: string | null
  activatedAt: string | null
  decidedBy: string | null
  decidedAt: string | null
  decisionReason: string | null
  url: string | null
  requiresApproval: boolean
  canDecide: boolean
  simulated: boolean
  /** The real Power Platform environment (GUID), once RENORYS created it. */
  msEnvironmentId?: string | null
  dlpPolicyId?: string | null
  provisioningError?: string | null
  billing?: 'licence' | 'pay-as-you-go'
}

export interface EnvironmentRequestBody {
  name: string
  purpose: string
  type: EnvironmentType
  region: Region
  division: string
  primaryOwner: string
  secondaryOwner: string
  dataPolicy: DataPolicy
  dataverse: boolean
  classification: Classification
  securityGroup?: string | null
}

export interface PpApp {
  id: string
  name: string
  environmentId: string
  environmentName: string
  type: 'Canvas' | 'Model-driven'
  owner: string
  sharedWith: number
  lastModified: string
  status: 'Published' | 'Draft' | 'Suspended'
  connectors: string[]
  dlpCompliant: boolean
  dlpProblem: string | null
  source: string
}

export interface PpFlow {
  id: string
  name: string
  environmentId: string
  environmentName: string
  owner: string
  state: 'On' | 'Off' | 'Suspended'
  trigger: string
  lastRun: string | null
  lastModified: string
  connectors: string[]
  dlpCompliant: boolean
  dlpProblem: string | null
  source: string
}

export const getPowerPlatformOverview = (signal?: AbortSignal) =>
  request<PowerPlatformOverview>(v1('/power-platform/overview'), { signal })

export const listPpEnvironments = (signal?: AbortSignal) =>
  request<PpEnvironment[]>(v1('/power-platform/environments'), { signal })

/** Production requests made by someone else that the caller may decide. */
export const listPpApprovals = (signal?: AbortSignal) =>
  request<PpEnvironment[]>(v1('/power-platform/approvals'), { signal })

export const getPpEnvironment = (id: string, signal?: AbortSignal) =>
  request<PpEnvironment>(v1(`/power-platform/environments/${encodeURIComponent(id)}`), { signal })

export const createPpEnvironment = (body: EnvironmentRequestBody, signal?: AbortSignal) =>
  request<PpEnvironment>(v1('/power-platform/environments'), { method: 'POST', body, signal })

export const approvePpEnvironment = (id: string, reason?: string, signal?: AbortSignal) =>
  request<PpEnvironment>(v1(`/power-platform/environments/${encodeURIComponent(id)}/approve`), {
    method: 'POST',
    body: { reason: reason || null },
    signal,
  })

export const rejectPpEnvironment = (id: string, reason: string, signal?: AbortSignal) =>
  request<PpEnvironment>(v1(`/power-platform/environments/${encodeURIComponent(id)}/reject`), {
    method: 'POST',
    body: { reason },
    signal,
  })

export const removePpEnvironment = (id: string, signal?: AbortSignal) =>
  request<{ removed: string[] }>(v1(`/power-platform/environments/${encodeURIComponent(id)}`), {
    method: 'DELETE',
    signal,
  })

export const removeFailedPpEnvironments = (signal?: AbortSignal) =>
  request<{ removed: string[] }>(v1('/power-platform/environments/remove-failed'), { method: 'POST', signal })

export const listPpApps = (signal?: AbortSignal) => request<PpApp[]>(v1('/power-platform/apps'), { signal })

export const listPpFlows = (signal?: AbortSignal) => request<PpFlow[]>(v1('/power-platform/flows'), { signal })

/** Divisions an environment can belong to (the same list workspaces use). */
export const listPpDivisions = (signal?: AbortSignal) =>
  request<{ name: string; code: string }[]>(v1('/divisions'), { signal })
