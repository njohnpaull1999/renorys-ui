/**
 * Pre-migration assessment and AI-driven ROT detection (spec 21).
 * Backend: services/api/app/api/routes/assessment.py.
 *
 * Recommendations only — there is deliberately no delete call here.
 */

import { ACTING_USER, API_BASE_URL, ApiError, request, v1 } from '@/lib/api/client'

export type AssessmentSourceKind = 'workspace' | 'sharepoint' | 'fileshare'
export type Severity = 'High' | 'Medium' | 'Low' | 'Info' | 'None'
export type RotCategory = 'Redundant' | 'Obsolete' | 'Trivial'
export type RotConfidence = 'High' | 'Medium' | 'Low'
export type RotDecision = 'reviewed' | 'keep' | 'remediate-later'
export type AssessmentStatus = 'Running' | 'Completed' | 'Failed'

export interface AssessmentSource {
  kind: AssessmentSourceKind
  value: string
  workspaceId: string | null
  label: string
  siteUrl: string | null
}

export interface FindingRow {
  id: string
  name: string
  path: string
  library: string
  size: number
  modified: string | null
  issue: string
  severity?: Severity
  group?: number
}

export interface BreakdownRow {
  label: string
  count: number
  bytes: number
}

export interface RemediationAction {
  priority: number
  severity: Severity
  area: string
  action: string
  affected: number
}

export interface AssessmentArea {
  key: 'source' | 'permissions' | 'rot' | 'duplicates' | 'large' | 'unsupported' | 'remediation'
  title: string
  description: string
  findings: number
  severity: Severity
  summary: string
  metrics: Record<string, unknown>
  breakdowns: { title: string; rows: BreakdownRow[] }[]
  details: FindingRow[]
  detailsTotal: number
  recommendations: string[]
  actions: RemediationAction[]
}

export interface RotItem {
  id: string
  name: string
  path: string
  library: string
  size: number
  modified: string | null
  category: RotCategory
  confidence: RotConfidence
  reason: string
}

export interface RotSummary {
  count: number
  bytes: number
  highConfidenceBytes: number
  percentOfStorage: number
  byCategory: Record<RotCategory, { count: number; bytes: number }>
  byConfidence: Record<RotConfidence, number>
}

export interface DecisionRecord {
  decision: RotDecision
  by: string
  at: string
  note: string | null
}

export interface Assessment {
  id: string
  source: AssessmentSource
  status: AssessmentStatus
  progress: { phase: string; percent: number } | null
  requestedBy: string
  createdAt: string
  completedAt: string | null
  obsoleteYears: number
  /** 'demo' when the inventory is synthetic (no Graph, or a file share). */
  inventorySource: 'microsoft-graph' | 'demo' | null
  inventoryNote: string | null
  truncated: boolean
  totals: { items: number; bytes: number }
  areas: AssessmentArea[]
  rot: {
    engine: string
    obsoleteYears: number
    summary: RotSummary
    items: RotItem[]
    itemsTotal: number
  } | null
  decisions: Record<string, DecisionRecord>
  error: string | null
}

export interface AssessmentSummary {
  id: string
  source: AssessmentSource
  status: AssessmentStatus
  progress: { phase: string; percent: number } | null
  requestedBy: string
  createdAt: string
  completedAt: string | null
  inventorySource: 'microsoft-graph' | 'demo' | null
  totals: { items: number; bytes: number }
  error: string | null
  areas: { key: string; title: string; findings: number; severity: Severity }[]
  rotCount: number
  rotBytes: number
}

export const startAssessment = (
  source: { kind: AssessmentSourceKind; value: string },
  obsoleteYears = 3,
  signal?: AbortSignal,
) => request<Assessment>(v1('/assessments'), { method: 'POST', body: { source, obsoleteYears }, signal })

export const listAssessments = (signal?: AbortSignal) =>
  request<AssessmentSummary[]>(v1('/assessments'), { signal })

export const getAssessment = (id: string, signal?: AbortSignal) =>
  request<Assessment>(v1(`/assessments/${encodeURIComponent(id)}`), { signal })

export const decideRot = (
  id: string,
  itemIds: string[],
  decision: RotDecision | null,
  note?: string,
  signal?: AbortSignal,
) =>
  request<Assessment>(v1(`/assessments/${encodeURIComponent(id)}/rot/decisions`), {
    method: 'POST',
    body: { itemIds, decision, note },
    signal,
  })

/** Downloads the CSV export (findings, recommendations and ROT decisions). */
export async function downloadAssessmentCsv(id: string): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${v1(`/assessments/${encodeURIComponent(id)}/export`)}`, {
      headers: { 'X-Polaris-User': ACTING_USER },
      cache: 'no-store',
    })
  } catch {
    throw new ApiError('Could not reach the PolarisX API to export the assessment.', 0)
  }
  if (!response.ok) throw new ApiError("The export couldn't be created just now.", response.status)
  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `assessment-${id}.csv`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n)) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = n
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit++
  }
  return unit === 0 ? `${size} B` : `${size.toFixed(1)} ${units[unit]}`
}
