/**
 * Administration › Reports (Governance Reports): Service Administrators only.
 *
 * Everything here reads RENORYS's report tables through the API; nothing queries Microsoft 365 live.
 * While database migration 0028 isn't applied the API answers 409 with `notReady`, and
 * `getReportStatus` says so.
 */

import { ApiError, request, v1 } from '@/lib/api/client'

const base = (p: string) => v1(`/reports${p}`)
const qs = (o: Record<string, string | number | boolean | null | undefined>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export interface ReportSettings {
  enabled: boolean
  time: string
  timezone: string
  manualEveryMinutes: number
  threshold: number
  thresholds: number[]
}

export interface ReportRun {
  id: string
  trigger: 'manual' | 'scheduled'
  requestedBy: string | null
  status: 'running' | 'succeeded' | 'partial' | 'failed'
  stage: string | null
  startedAt: string | null
  finishedAt: string | null
  rowsChanged: number | null
  note: string | null
}

export interface ReportColumn {
  key: string
  label: string
  default: boolean
}

export interface ReportStatus {
  ready: boolean
  message?: string
  settings: ReportSettings
  lastRun: ReportRun | null
  running: ReportRun | null
  lastSuccess: ReportRun | null
  nextManualAt: string | null
  workspaceColumns: ReportColumn[]
  guestColumns: ReportColumn[]
}

export type RenewalBucket = 'ok' | 'due90' | 'due30' | 'overdue' | 'not_set'
export type ScanState = 'complete' | 'capped' | 'failed' | 'running' | 'not_scanned'
export type LockState = 'none' | 'noaccess' | 'readonly' | 'pending'
export type OwnerState = 'valid' | 'one-invalid' | 'none-valid' | 'unknown'
export type Issue = 'unique' | 'overdue' | 'violations' | 'owners' | 'locked'

export interface WorkspaceDashboard {
  total: number
  renewal: Record<RenewalBucket, number>
  scan: Record<ScanState, number>
  classification: Record<string, number>
  lock: Record<LockState, number>
  owners: Record<OwnerState, number>
  issues: Record<Issue, number>
  violations: { workspaces: number; open: number }
  compliant: number
  staleLocked: number
  options: { divisions: string[]; kinds: string[] }
}

export interface WorkspaceRow {
  id: string
  name: string | null
  url: string | null
  kind: string | null
  division: string | null
  classification: string | null
  externalSharing: string | null
  primaryOwner: string | null
  secondaryOwner: string | null
  ownerStatus: OwnerState | null
  ownerStatusLabel: string | null
  ownersCheckedAt: string | null
  renewal: RenewalBucket
  renewalLabel: string
  renewalDue: string | null
  renewalStatus: string | null
  lastRenewedAt: string | null
  lock: LockState | null
  lockLabel: string | null
  lockReasons: string[]
  ownersCount: number | null
  membersCount: number | null
  guestsCount: number | null
  uniqueItems: number | null
  uniqueDetailed: number | null
  scan: ScanState | null
  scanLabel: string | null
  scannedAt: string | null
  storageBytes: number | null
  fileCount: number | null
  lastActivityAt: string | null
  usageReportDate: string | null
  openViolations: number
  createdAt: string | null
  lifecycle: string | null
  siteDataRefreshedAt: string | null
  rowRefreshedAt: string | null
  siteDataStale: boolean
}

export interface RowsPage<T> {
  total: number
  offset: number
  limit: number
  items: T[]
}

export interface Trends {
  dimension: string
  since: string
  series: Record<string, { day: string; value: number }[]>
}

export interface WorkspaceFilters {
  division?: string
  kind?: string
  /** "kind:value": cls, renew, scan, issue or tile. */
  drill?: string
  q?: string
}

export type WorkspaceSort = 'name' | 'renewal' | 'storage' | 'activity' | 'owners' | 'unique'

export const getReportStatus = (signal?: AbortSignal) => request<ReportStatus>(base('/status'), { signal })
export const saveReportSettings = (body: Partial<ReportSettings>) =>
  request<ReportSettings>(base('/settings'), { method: 'PUT', body })
export const startReportRefresh = () => request<{ started: boolean }>(base('/refresh'), { method: 'POST' })
export const getReportRuns = (signal?: AbortSignal) => request<ReportRun[]>(base('/runs'), { signal })

export const getWorkspaceDashboard = (f: WorkspaceFilters, signal?: AbortSignal) =>
  request<WorkspaceDashboard>(base(`/workspaces/dashboard${qs({ division: f.division, kind: f.kind })}`), { signal })
export const getWorkspaceRows = (
  f: WorkspaceFilters & { sort: WorkspaceSort; desc: boolean; offset: number; limit: number },
  signal?: AbortSignal,
) => request<RowsPage<WorkspaceRow>>(base(`/workspaces/rows${qs({ ...f })}`), { signal })
export const getWorkspaceTrends = (f: WorkspaceFilters, signal?: AbortSignal) =>
  request<Trends>(base(`/workspaces/trends${qs({ division: f.division, kind: f.kind })}`), { signal })
export const getWorkspaceReportRow = (id: string, signal?: AbortSignal) =>
  request<WorkspaceRow>(base(`/workspaces/${encodeURIComponent(id)}`), { signal })

/** Exports go through the API with the signed-in person's token, then save as a file (audited). */
export async function downloadWorkspaceReport(
  format: 'csv' | 'xlsx',
  scope: 'filtered' | 'all',
  f: WorkspaceFilters & { sort?: WorkspaceSort },
  columns: string[],
): Promise<string> {
  const { downloadFile } = await import('@/lib/api/client')
  const params = scope === 'all' ? { format, scope, columns: columns.join(',') } : { format, scope, ...f, columns: columns.join(',') }
  return downloadFile(base(`/workspaces/export${qs(params)}`))
}

/** The API's 409 "migration 0028 not applied" answer. */
export function isNotReady(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.status !== 409) return false
  const d = e.body as { detail?: { notReady?: boolean } } | undefined
  return !!d?.detail?.notReady
}

/** The API's answer to a refresh that can't start now: the reason to show. */
export function refreshRefusal(e: unknown): string | null {
  if (!(e instanceof ApiError) || (e.status !== 409 && e.status !== 429)) return null
  const d = e.body as { detail?: { message?: string } } | undefined
  return d?.detail?.message ?? e.message
}
