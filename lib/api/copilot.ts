/**
 * Copilot Governance (services/api/app/api/routes/copilot.py).
 *
 * Live from the tenant when the service has Microsoft credentials: pages are
 * built from a snapshot synced hourly (or with Sync now). A figure Microsoft
 * doesn't expose to apps is `null` and shown as unavailable, never as 0; each
 * response's `availability` says, per source, whether it was read and why not.
 * Without credentials (local runs) the responses are labelled test data.
 */
import { request, v1 } from '@/lib/api/client'

export type PartStatus = 'live' | 'error' | 'not-connected' | 'not-synced' | 'unsupported' | 'pending'

interface Sourced {
  source: 'demo' | 'live'
  note: string
  syncedAt?: string | null
  availability?: Record<string, { status: PartStatus; detail: string }>
  /** Sections showing sample figures because live data couldn't be read (never violations). */
  sampleSections?: string[]
}

export interface CopilotOverview extends Sourced {
  licensedUsers: number | null
  activeUsers30d: number | null
  adoptionPercent: number | null
  notebooks: number | null
  sharedNotebooks: number | null
  labelCoveragePercent: number | null
  openViolations: number
  highViolations: number
  oversharedSites: number | null
  topApps: { app: string; interactions: number }[]
  readiness: { check: string; state: string; ok: boolean; detail: string }[]
}

export interface OversharedSite {
  site: string
  title?: string
  audience: string
  files: number | null
  sensitiveFiles: number | null
  risk: 'High' | 'Medium' | 'Low'
  owner: string
  label?: string | null
  /** The RENORYS workspace's sharing policy, when the site is a RENORYS workspace. */
  workspacePolicy?: string | null
  /** The workspace is internal-only but SharePoint lets guests in. */
  policyMismatch?: boolean
}

export interface CopilotAccess extends Sourced {
  licences: { assigned: number; available: number; sku: string } | null
  byDivision: { code: string; division: string; licensed: number; active30d: number; adoptionPercent: number }[]
  restrictedSearch: { enabled: boolean; allowedSites: number; detail: string } | null
  excludedSites: { site: string; reason: string; since: string | null }[]
  oversharedSites: OversharedSite[]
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
  labelCoveragePercent: number | null
  referencedFiles: { labelled: number; unlabelled: number } | null
  dlpPolicy: { name: string; mode: string; matches30d: number; blocked30d: number } | null
  promptsBlocked30d: number | null
  retention: { policy: string; enabled: boolean } | null
  audit: { enabled: boolean; retentionDays: number | null }
  labels: { label: string; files: number; copilotUse: string }[]
  recommendations: string[]
  /** DLP rule matches from the Purview audit log (types of sensitive data only, never the content). */
  dlpMatches?: { time: string; user: string; workload: string | null; policies: string[]; types: string[]; blocked: boolean }[]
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
  /** Set for site findings, which can be fixed with Hide from Copilot. */
  siteUrl?: string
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

/** Synchronise from the tenant now (governance administrators). */
export const syncCopilot = () =>
  request<Record<string, string>>(v1('/copilot/sync'), { method: 'POST' })

/** Set a workspace's SharePoint sharing to match its RENORYS policy (internal-only → no guests). */
export const applyCopilotWorkspacePolicy = (siteUrl: string) =>
  request<{ siteUrl: string; result: string }>(v1('/copilot/sites/apply-policy'), { method: 'POST', body: { siteUrl } })

/** Hide a site from Copilot (Restricted Content Discovery), or show it again. */
export const setCopilotSiteVisibility = (siteUrl: string, hidden: boolean) =>
  request<{ siteUrl: string; hidden: boolean; confirmed: boolean }>(v1('/copilot/sites/visibility'), {
    method: 'POST',
    body: { siteUrl, hidden },
  })
