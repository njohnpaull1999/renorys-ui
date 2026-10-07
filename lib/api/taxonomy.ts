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

export const addTerm = (termSetId: string, label: string, description?: string) =>
  request<TermSet>(v1(`/taxonomy/termsets/${encodeURIComponent(termSetId)}/terms`), {
    method: 'POST',
    body: { label, description: description || null },
  })

export const updateTerm = (
  termSetId: string,
  termId: string,
  patch: { label?: string; description?: string; deprecated?: boolean },
) =>
  request<TermSet>(
    v1(`/taxonomy/termsets/${encodeURIComponent(termSetId)}/terms/${encodeURIComponent(termId)}`),
    { method: 'PATCH', body: patch },
  )

export const getWorkspaceTags = (workspaceId: string, signal?: AbortSignal) =>
  request<WorkspaceTags>(v1(`/taxonomy/tags/workspaces/${encodeURIComponent(workspaceId)}`), { signal })

export const setWorkspaceTags = (workspaceId: string, tags: TagMap) =>
  request<WorkspaceTags>(v1(`/taxonomy/tags/workspaces/${encodeURIComponent(workspaceId)}`), {
    method: 'PUT',
    body: { tags },
  })

export const getTaxonomyCoverage = (signal?: AbortSignal) =>
  request<TaxonomyCoverage>(v1('/taxonomy/coverage'), { signal })
