/**
 * Certification Demo Controls (UAT only): move selected workspaces' certification dates for a
 * demonstration, run the existing renewal pass for them after confirmation, and restore the dates.
 * The service refuses every call outside a designated testing environment and for anyone but a
 * Service Administrator (`certification_demo_service`).
 */

import { request, v1 } from '@/lib/api/client'

export type DemoScenario = 'upcoming' | 'due' | 'overdue' | 'date'

export interface DemoWorkspace {
  id: string
  name: string
  classification: string
  businessOwners: string[]
  status: string
  due: string | null
  daysRemaining: number | null
  phase: string
  deadlineAction: string
  held: boolean
  originalDue: string | null
  heldSince: string | null
  lock: string
  lockApplied: boolean
  /** Provisioned by this environment (its completed request is in this database). */
  createdHere: boolean
  /** Why a real SharePoint lock can't be chosen; null when it can. */
  realLockBlocked: string | null
  realLock: boolean
  /** The lock state SharePoint holds now (NoAccess, ReadOnly, Unlock), read live; null when not read. */
  sharePointLock: string | null
}

export interface CertificationDemoView {
  available: boolean
  canUse: boolean
  items: DemoWorkspace[]
  total?: number
  emailOn?: boolean
  lockEnforced?: boolean
  escalation?: string[]
  schedules?: Record<string, { leadDays: number; graceDays: number; action: string; lockMode?: string }>
  maxSelected?: number
}

export interface DemoPlanRow {
  id: string
  name: string
  classification: string
  due: string | null
  phase: string
  businessOwners: string[]
  notice: string | null
  escalation: string[]
  lock: string | null
  skipped: string | null
  realLock?: boolean
  sharePointLock?: string | null
}

export interface DemoPlan {
  items: DemoPlanRow[]
  emailOn: boolean
  emails: number
  locksInForce: number
  locksRecorded: number
  lockEnforced: boolean
  confirmLockingRequired: boolean
}

const base = '/governance/certification-demo'

export const getCertificationDemo = (q: string, signal?: AbortSignal) =>
  request<CertificationDemoView>(v1(`${base}?q=${encodeURIComponent(q)}`), { signal })

export const adjustCertificationDates = (
  workspaceIds: string[],
  scenario: DemoScenario,
  reason: string,
  date?: string,
  realLock = false,
) =>
  request<{ changed: { id: string; name: string; due: string; originalDue: string | null; realLock: boolean }[] }>(
    v1(`${base}/adjust`),
    { method: 'POST', body: { workspaceIds, scenario, reason, date: date || null, realLock } },
  )

export const previewCertificationRun = (workspaceIds: string[]) =>
  request<DemoPlan>(v1(`${base}/preview`), { method: 'POST', body: { workspaceIds } })

export const runCertificationProcessing = (workspaceIds: string[], reason: string, confirmLocking: boolean) =>
  request<{ notices: number; escalated: number; locked: number; items: DemoPlanRow[] }>(v1(`${base}/process`), {
    method: 'POST',
    body: { workspaceIds, reason, confirmed: true, confirmLocking },
  })

export const restoreCertificationDates = (workspaceIds: string[], reason: string) =>
  request<{ items: { id: string; name: string; restored: boolean; due?: string | null; note: string | null; sharePointLock?: string | null }[] }>(
    v1(`${base}/restore`),
    { method: 'POST', body: { workspaceIds, reason } },
  )
