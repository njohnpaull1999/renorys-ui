/**
 * Taxonomy (spec 16): term sets, workspace tags and AI-readiness coverage.
 * Backend: services/api/app/api/routes/taxonomy.py.
 */

import { request, v1 } from '@/lib/api/client'

export interface Term {
  id: string
  label: string
  description: string | null
  deprecated: boolean
  /** Division: the mandatory, unique, upper-case short code the naming engine uses. */
  code?: string | null
  /** Codes the term had before; existing workspaces keep them and they stay reserved. */
  formerCodes?: string[]
}

export interface TermSet {
  id: string
  name: string
  description: string
  /** 'polaris' (kept in Polaris) or 'term-store' (SharePoint Managed Metadata). */
  source: 'polaris' | 'term-store'
  /** Whether a workspace can carry several terms from this set. */
  multiValue: boolean
  terms: Term[]
}

/** termSetId → term ids */
export type TagMap = Record<string, string[]>

export interface WorkspaceTags {
  workspaceId: string
  tags: TagMap
  updatedBy: string | null
  updatedAt: string | null
}

export interface TaxonomyCoverage {
  workspaces: number
  taggedWorkspaces: number
  fullyTagged: number
  readinessScore: number
  readinessLabel: string
  termSets: {
    id: string
    name: string
    tagged: number
    total: number
    percent: number
    terms: number
    countsTowardReadiness: boolean
  }[]
  provider: { name: string; label: string; termStoreConnected: boolean; note: string | null }
}

export const listTermSets = (signal?: AbortSignal) => request<TermSet[]>(v1('/taxonomy/termsets'), { signal })

export const addTerm = (termSetId: string, label: string, description?: string, code?: string) =>
  request<TermSet>(v1(`/taxonomy/termsets/${encodeURIComponent(termSetId)}/terms`), {
    method: 'POST',
    body: { label, description: description || null, ...(code ? { code } : {}) },
  })

const termPath = (termSetId: string, termId: string) =>
  `/taxonomy/termsets/${encodeURIComponent(termSetId)}/terms/${encodeURIComponent(termId)}`

export const updateTerm = (
  termSetId: string,
  termId: string,
  patch: { label?: string; description?: string; code?: string; deprecated?: boolean },
) => request<TermSet>(v1(termPath(termSetId, termId)), { method: 'PATCH', body: patch })

/** Existing workspaces keep it; it can't be newly assigned. Audited. */
export const deprecateTerm = (termSetId: string, termId: string) =>
  request<TermSet>(v1(`${termPath(termSetId, termId)}/deprecate`), { method: 'POST' })

/** Assignable again. Audited. */
export const reactivateTerm = (termSetId: string, termId: string) =>
  request<TermSet>(v1(`${termPath(termSetId, termId)}/reactivate`), { method: 'POST' })

/** Workspaces (archived and deleted included) and tags that use the term. */
export const termUsage = (termSetId: string, termId: string, signal?: AbortSignal) =>
  request<{ workspaces: number; tagged: number }>(v1(`${termPath(termSetId, termId)}/usage`), { signal })

/** Permanently: only a deprecated term nothing uses. Audited. */
export const deleteTerm = (termSetId: string, termId: string) =>
  request<TermSet>(v1(termPath(termSetId, termId)), { method: 'DELETE' })

export const getWorkspaceTags = (workspaceId: string, signal?: AbortSignal) =>
  request<WorkspaceTags>(v1(`/taxonomy/tags/workspaces/${encodeURIComponent(workspaceId)}`), { signal })

export const setWorkspaceTags = (workspaceId: string, tags: TagMap) =>
  request<WorkspaceTags>(v1(`/taxonomy/tags/workspaces/${encodeURIComponent(workspaceId)}`), {
    method: 'PUT',
    body: { tags },
  })

export const getTaxonomyCoverage = (signal?: AbortSignal) =>
  request<TaxonomyCoverage>(v1('/taxonomy/coverage'), { signal })
