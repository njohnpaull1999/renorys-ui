/**
 * Power Platform governance (services/api/app/providers/pp_governance.py).
 * Test data until the Power Platform admin connection exists; every response
 * carries `source` and `note`.
 */
import { request, v1 } from '@/lib/api/client'

interface Sourced {
  source: 'demo' | 'live'
  note: string
}

export interface PpAccessReviews extends Sourced {
  summary: { environments: number; overdue: number; due: number; guestMakers: number }
  items: {
    environment: string
    type: string
    division: string
    classification: string
    owner: string
    secondaryOwner: string | null
    makers: number
    admins: number
    guests: number
    lastReviewed: string | null
    state: 'Overdue' | 'Due' | 'Up to date'
    reasons: string[]
  }[]
}

export interface PpCertifications extends Sourced {
  policy: { classification: string; cadenceDays: number; inScope: number }[]
  summary: Record<'Certified' | 'Due soon' | 'Overdue' | 'Never certified', number>
  items: {
    environment: string
    type: string
    division: string
    classification: string
    owner: string
    cadenceDays: number
    lastCertified: string | null
    dueOn: string | null
    daysLeft: number | null
    state: 'Certified' | 'Due soon' | 'Overdue' | 'Never certified'
  }[]
}

export interface PpRecertify extends Sourced {
  summary: { inQueue: number; environments: number; apps: number }
  items: {
    kind: 'Environment' | 'App'
    name: string
    environment: string
    owner: string
    reasons: string[]
    suggestedAction: string
    lastActivity: string
  }[]
}

export const getPpAccessReviews = (signal?: AbortSignal) =>
  request<PpAccessReviews>(v1('/power-platform/governance/access-reviews'), { signal })

export const getPpCertifications = (signal?: AbortSignal) =>
  request<PpCertifications>(v1('/power-platform/governance/certifications'), { signal })

export const getPpRecertify = (signal?: AbortSignal) =>
  request<PpRecertify>(v1('/power-platform/governance/recertify'), { signal })
