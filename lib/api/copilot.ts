/**
 * Copilot Governance (services/api/app/providers/copilot_governance.py).
 * Test data until the Copilot reporting, Purview and SharePoint Advanced
 * Management connections exist; every response carries `source` and `note`.
 */
import { request, v1 } from '@/lib/api/client'

interface Sourced {
  source: 'demo' | 'live'
  note: string
}

export interface CopilotOverview extends Sourced {
  licensedUsers: number
  activeUsers30d: number
  adoptionPercent: number
  notebooks: number
  sharedNotebooks: number
  labelCoveragePercent: number
  openViolations: number
  highViolations: number
  oversharedSites: number
  topApps: { app: string; interactions: number }[]
  readiness: { check: string; state: string; ok: boolean; detail: string }[]
}

export interface CopilotAccess extends Sourced {
  licences: { assigned: number; available: number; sku: string }
  byDivision: { code: string; division: string; licensed: number; active30d: number; adoptionPercent: number }[]
  restrictedSearch: { enabled: boolean; allowedSites: number; detail: string }
  excludedSites: { site: string; reason: string; since: string }[]
  oversharedSites: { site: string; audience: string; files: number; sensitiveFiles: number; risk: 'High' | 'Medium' | 'Low'; owner: string }[]
}

export interface CopilotNotebook {
  id: string
  name: string
  owner: string
  pages: number
  references: number
  sharedWith: number
  sensitivity: string | null
  externalShared: boolean
  lastModified: string
}

export interface CopilotDataProtection extends Sourced {
  labelCoveragePercent: number
  referencedFiles: { labelled: number; unlabelled: number }
  dlpPolicy: { name: string; mode: string; matches30d: number; blocked30d: number }
  promptsBlocked30d: number
  retention: { policy: string; enabled: boolean }
  audit: { enabled: boolean; retentionDays: number }
  labels: { label: string; files: number; copilotUse: string }[]
  recommendations: string[]
}

export interface CopilotUsage extends Sourced {
  activeUsersDaily: { date: string; activeUsers: number }[]
  byApp: { app: string; interactions: number }[]
  auditEvents: { time: string; user: string; app: string; action: string; resources: string; sensitivity: string | null }[]
}

export interface CopilotViolation {
  id: string
  rule: string
  subject: string
  owner: string
  severity: 'High' | 'Medium' | 'Low'
  detected: string
  status: 'Open' | 'Investigating' | 'Resolved'
}

export const getCopilotOverview = (signal?: AbortSignal) => request<CopilotOverview>(v1('/copilot/overview'), { signal })
export const getCopilotAccess = (signal?: AbortSignal) => request<CopilotAccess>(v1('/copilot/access'), { signal })
export const getCopilotNotebooks = (signal?: AbortSignal) =>
  request<Sourced & { notebooks: CopilotNotebook[] }>(v1('/copilot/notebooks'), { signal })
export const getCopilotDataProtection = (signal?: AbortSignal) =>
  request<CopilotDataProtection>(v1('/copilot/data-protection'), { signal })
export const getCopilotUsage = (signal?: AbortSignal) => request<CopilotUsage>(v1('/copilot/usage'), { signal })
export const getCopilotViolations = (signal?: AbortSignal) =>
  request<Sourced & { violations: CopilotViolation[] }>(v1('/copilot/violations'), { signal })
