/**
 * AI Governance (services/api/app/api/routes/ai_governance.py): the agent
 * registry across platforms, its findings (AG-001 … AG-014), connected
 * platforms, and agent recertification with audience-group drill-down.
 */

import { groupQuery, request, v1 } from '@/lib/api/client'
import type { EffectiveMembers, GroupDetail, PrincipalKind } from '@/lib/api/types'

export type AudienceScope = 'owner-only' | 'selected' | 'organisation'

export interface AgentCost {
  period: string
  currency: string
  /** Covered by something already paid for (Copilot licences, prepaid credit packs). */
  licence: number | null
  /** Pay-as-you-go spend this agent caused. */
  metered: number | null
  total: number | null
  billing: 'licence' | 'prepaid' | 'pay-as-you-go' | 'included' | 'none'
  basis: string
  estimated: boolean
}

export interface Pricing {
  currency: string
  copilot_licence_per_user: number
  credit_payg: number
  credit_pack_price: number
  credit_pack_size: number
  credit_prepaid: number
  credits_per_message: number
  messages_per_conversation: number
  models: Record<string, [number, number]>
  list_prices: boolean
  canEdit?: boolean
}

export interface AgentSummary {
  id: string
  name: string
  platform: string
  status: string
  owners: string[]
  sponsor: string | null
  classification: string | null
  audienceScope: AudienceScope
  runsAs: 'user' | 'application'
  knowledgeCount: number
  toolCount: number
  lastActivity: string | null
  nextReview: string | null
  reviewOverdue: boolean
  findings: number
  highFindings: number
  billing: string
  cost: AgentCost | null
  /** False for an agent found in Microsoft that nobody registered in RENORYS. */
  managed?: boolean
  publisher?: string | null
  /** Who built it: the organisation, Microsoft or a partner (catalogue agents). */
  origin?: 'Organisation' | 'Microsoft' | 'Partner'
  /** A request waiting in Microsoft, e.g. a publish approval. */
  pendingRequest?: string | null
}

export interface AgentFinding {
  ruleId: string
  title: string
  severity: 'High' | 'Medium' | 'Low'
  detail: string
  remedy: string
  blocksSignOff: boolean
}

export interface AgentReview {
  id: string
  outcome: string
  notes: string | null
  by: string
  at: string
  findings: string[]
}

export interface AgentDetail extends AgentSummary {
  source: string
  sourceId: string
  sourceUrl: string | null
  description: string
  platformOwners: string[]
  model: string | null
  identityId: string | null
  privileges: string[]
  createdAt: string | null
  audience: { kind: 'user' | 'group' | 'everyone' | 'owner-only'; id: string; displayName: string }[]
  knowledge: { kind: string; label: string; url: string | null; workspaceId: string | null }[]
  tools: { name: string; kind: string; writes: boolean; external: boolean }[]
  governance: {
    sponsor: string | null
    owners: string[]
    classification: string | null
    approvedAudience: AudienceScope | null
    approvedTools: string[]
    reviewIntervalMonths: number
    lastReviewedAt: string | null
    lastReviewedBy: string | null
    expiresAt: string | null
  }
  usage: Record<string, number | string | null> | null
  findingsList: AgentFinding[]
  signOffBlock: string | null
  reviews: AgentReview[]
}

export interface FindingRow extends AgentFinding {
  agentId: string
  agentName: string
  platform: string
  owners: string[]
}

export interface SourceHealth {
  key: string
  platform: string
  status: 'connected' | 'needs-permission' | 'not-configured' | 'requires-licence' | 'error'
  detail: string
  agents: number
  checked_at: string | null
  remedy: string | null
  unsupported: string[]
}

export type GovernanceChanges = Partial<{
  sponsor: string | null
  owners: string[]
  classification: string | null
  approvedAudience: AudienceScope | null
  approvedTools: string[]
  reviewIntervalMonths: 3 | 6 | 12
  expiresAt: string | null
}>

const agentPath = (id: string) => `/ai-governance/agents/${encodeURIComponent(id)}`
const viaQuery = (via?: readonly string[]) => (via && via.length ? `?via=${encodeURIComponent(via.join(','))}` : '')

export const listRegistryAgents = (signal?: AbortSignal) =>
  request<AgentSummary[]>(v1('/ai-governance/agents'), { signal })

export const getRegistryAgent = (id: string, signal?: AbortSignal) =>
  request<AgentDetail>(v1(agentPath(id)), { signal })

export const updateAgentGovernance = (id: string, changes: GovernanceChanges) =>
  request<AgentDetail>(v1(`${agentPath(id)}/governance`), { method: 'PUT', body: changes })

export const listAgentFindings = (signal?: AbortSignal) =>
  request<FindingRow[]>(v1('/ai-governance/findings'), { signal })

export const listAgentSources = (signal?: AbortSignal) =>
  request<{ lastSync: { at: string; by: string } | null; sources: SourceHealth[]; running?: boolean }>(v1('/ai-governance/sources'), {
    signal,
  })

export const syncAgentRegistry = () =>
  request<{ started: boolean; running: boolean }>(v1('/ai-governance/sync'), { method: 'POST' })

export const getAgentPricing = (signal?: AbortSignal) => request<Pricing>(v1('/ai-governance/pricing'), { signal })

/** AI & Platform administration (read only): Service Administrators, through RENORYS Administration. */
export const getAiPlatformAdmin = (signal?: AbortSignal) =>
  request<{
    sources: { lastSync: { at: string; by: string } | null; sources: SourceHealth[]; running?: boolean }
    pricing: Pricing
  }>(v1('/administration/ai-platform'), { signal })

export const updateAgentPricing = (changes: Partial<Pricing>) =>
  request<Pricing>(v1('/ai-governance/pricing'), { method: 'PUT', body: changes })

export const recertifyAgent = (id: string, outcome: string, notes?: string) =>
  request<AgentReview>(v1(`${agentPath(id)}/reviews`), { method: 'POST', body: { outcome, notes } })

/** The group API for the shared group-members dialog, scoped to one agent's audience. */
export function agentGroupApi(agentId: string) {
  const base = (ref: string) => `${agentPath(agentId)}/groups/${encodeURIComponent(ref)}`
  return {
    scope: `agent:${agentId}`,
    get: (ref: string, signal?: AbortSignal, via?: readonly string[], refresh?: boolean) =>
      request<GroupDetail>(v1(`${base(ref)}${groupQuery(via, refresh)}`), { signal }),
    effective: (ref: string, via?: readonly string[], signal?: AbortSignal) =>
      request<EffectiveMembers>(v1(`${base(ref)}/effective-members${viaQuery(via)}`), { signal }),
    add: (ref: string, principalId: string, kind: PrincipalKind, signal?: AbortSignal, via?: readonly string[]) =>
      request<GroupDetail>(v1(`${base(ref)}/members${viaQuery(via)}`), {
        method: 'POST',
        body: { principalId, kind },
        signal,
      }),
    remove: (ref: string, memberId: string, signal?: AbortSignal, via?: readonly string[]) =>
      request<GroupDetail>(v1(`${base(ref)}/members/${encodeURIComponent(memberId)}${viaQuery(via)}`), {
        method: 'DELETE',
        signal,
      }),
  }
}

export type GroupApi = ReturnType<typeof agentGroupApi>
