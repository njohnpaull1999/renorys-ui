/**
 * AI agents (services/api/app/api/routes/agents.py). Agents are
 * Polaris-managed records; Copilot Studio provisioning is simulated until a
 * connection is configured (`AgentsMeta.copilotStudioConnected`).
 */

import { request, v1 } from '@/lib/api/client'

export type KnowledgeKind = 'sharepoint-site' | 'library' | 'file' | 'dataverse' | 'website' | 'workspace'
export type AudienceKind = 'only-me' | 'selected' | 'division' | 'organisation'
export type Classification = 'Internal' | 'Confidential' | 'Strictly Confidential' | 'External Limited'
export type AgentStatus = 'Provisioning' | 'Active' | 'Draft' | 'Disabled' | 'Review Required'
export type CapabilityId = 'answer' | 'summarise' | 'generate' | 'search' | 'power-automate' | 'approved-systems'

export interface KnowledgeSource {
  id: string
  kind: KnowledgeKind
  label: string
  url: string | null
  workspaceId: string | null
  addedAt: string
  addedBy: string
}

export interface AgentAudience {
  kind: AudienceKind
  principals: string[]
}

export interface ProvisioningStep {
  title: string
  state: 'done' | 'running' | 'pending'
  completedAt: string | null
}

export interface Agent {
  id: string
  name: string
  description: string
  businessPurpose: string
  division: string
  primaryOwner: string
  secondaryOwner: string
  knowledgeSources: KnowledgeSource[]
  audience: AgentAudience
  capabilities: CapabilityId[]
  classification: Classification
  gdpr: boolean
  externalSharing: boolean
  sensitiveInformation: boolean
  status: AgentStatus
  createdAt: string
  updatedAt: string
  lastReviewedAt: string | null
  reviewDue: string
  createdBy: string
  provisioning: ProvisioningStep[]
  demo: boolean
  canManage: boolean
  /** Where it runs: a RENORYS record, or created for real in Microsoft. */
  platform?: AgentPlatform
  instructions?: string
  msId?: string | null
  msUrl?: string | null
  /** Why Microsoft refused to create it (it was kept as a draft). */
  provisioningError?: string | null
}

export type AgentPlatform = 'renorys' | 'm365-copilot' | 'foundry' | 'copilot-studio'

export const PLATFORMS: { id: AgentPlatform; label: string; hint: string }[] = [
  {
    id: 'm365-copilot',
    label: 'Microsoft 365 Copilot',
    hint: 'Published to your organisation\u2019s app catalogue as you. People open it in Copilot; it reads SharePoint as whoever uses it.',
  },
  {
    id: 'foundry',
    label: 'Microsoft Foundry',
    hint: 'Created in the Foundry project on the approved model, billed pay-as-you-go to Azure. Runs as its own identity.',
  },
  {
    id: 'copilot-studio',
    label: 'Copilot Studio',
    hint: 'Governed in RENORYS; build the agent itself in Copilot Studio. RENORYS doesn\u2019t create it there, and discovers agents in its Copilot Studio environments.',
  },
  { id: 'renorys', label: 'RENORYS only', hint: 'A governed record only; nothing is created in Microsoft.' },
]

/** Platforms where RENORYS keeps the governed record but creates nothing in Microsoft. */
export const recordOnly = (platform: AgentPlatform | null | undefined) =>
  (platform ?? 'renorys') === 'renorys' || platform === 'copilot-studio'

export interface AgentActivity {
  id: string
  actor: string
  action: string
  detail: string
  occurredAt: string
}

export interface AgentsMeta {
  copilotStudioConnected: boolean
  /** Platforms agents can be created on for real. */
  platforms?: AgentPlatform[]
  reviewIntervalDays: number
}

export interface NewKnowledgeSource {
  kind: KnowledgeKind
  label: string
  url?: string | null
  workspaceId?: string | null
}

export interface AgentInput {
  name: string
  description: string
  businessPurpose: string
  division: string
  primaryOwner: string
  secondaryOwner: string
  knowledgeSources: NewKnowledgeSource[]
  audience: AgentAudience
  capabilities: CapabilityId[]
  classification: Classification
  gdpr: boolean
  externalSharing: boolean
  sensitiveInformation: boolean
  draft?: boolean
  platform?: AgentPlatform
  instructions?: string
}

export type AgentPatch = Partial<Omit<AgentInput, 'knowledgeSources' | 'primaryOwner' | 'secondaryOwner' | 'draft'>>

// --- vocabulary (mirrors app/domain/agents.py) ------------------------------

export const CAPABILITIES: { id: CapabilityId; label: string; hint: string }[] = [
  { id: 'answer', label: 'Answer questions', hint: 'Respond to questions using the connected knowledge.' },
  { id: 'summarise', label: 'Summarise content', hint: 'Produce summaries of documents and pages.' },
  { id: 'generate', label: 'Generate documents', hint: 'Draft new documents from the knowledge sources.' },
  { id: 'search', label: 'Search workspace', hint: 'Find files and pages in connected workspaces.' },
  { id: 'power-automate', label: 'Use Power Automate actions', hint: 'Trigger approved Power Automate flows.' },
  { id: 'approved-systems', label: 'Connect to approved systems', hint: 'Call line-of-business systems on the approved list.' },
]

export const KNOWLEDGE_KINDS: { id: KnowledgeKind; label: string; hint: string }[] = [
  { id: 'sharepoint-site', label: 'SharePoint site', hint: 'A whole SharePoint site (URL).' },
  { id: 'library', label: 'Document library', hint: 'One document library within a site (URL).' },
  { id: 'file', label: 'Upload files', hint: 'Individual files. Only the file name is recorded for now.' },
  { id: 'dataverse', label: 'Dataverse', hint: 'A Dataverse table or environment.' },
  { id: 'website', label: 'Website', hint: 'A public or intranet website (URL).' },
  { id: 'workspace', label: 'Existing workspace', hint: 'A RENORYS-governed workspace.' },
]

export const AUDIENCES: { id: AudienceKind; label: string; hint: string }[] = [
  { id: 'only-me', label: 'Only me', hint: 'Just you — useful while testing.' },
  { id: 'selected', label: 'Selected users or groups', hint: 'Named people you choose.' },
  { id: 'division', label: 'My division', hint: "Everyone in the agent's division." },
  { id: 'organisation', label: 'Organisation', hint: 'Everyone in the organisation. Not allowed for sensitive agents.' },
]

export const CLASSIFICATIONS: Classification[] = ['Internal', 'Confidential', 'Strictly Confidential', 'External Limited']

export const capabilityLabel = (id: string) => CAPABILITIES.find((c) => c.id === id)?.label ?? id
export const knowledgeKindLabel = (id: string) => KNOWLEDGE_KINDS.find((k) => k.id === id)?.label ?? id
export const audienceLabel = (id: string) => AUDIENCES.find((a) => a.id === id)?.label ?? id

/** Why an agent can't have an organisation-wide audience (mirrors the service rule), or null. */
export function organisationBlocker(a: Pick<AgentInput, 'classification' | 'gdpr' | 'sensitiveInformation'>) {
  if (a.classification === 'Strictly Confidential') return "A Strictly Confidential agent can't be shared with the whole organisation."
  if (a.gdpr) return "An agent that processes GDPR personal data can't be shared with the whole organisation."
  if (a.sensitiveInformation) return "An agent with sensitive information can't be shared with the whole organisation."
  return null
}

// --- calls -------------------------------------------------------------------

export const getAgentsMeta = (signal?: AbortSignal) => request<AgentsMeta>(v1('/agents/meta'), { signal })

export const listAgents = (mine = false, signal?: AbortSignal) =>
  request<Agent[]>(v1(`/agents${mine ? '?mine=true' : ''}`), { signal })

export const getAgent = (id: string, signal?: AbortSignal) => request<Agent>(v1(`/agents/${id}`), { signal })

export const createAgent = (body: AgentInput) => request<Agent>(v1('/agents'), { method: 'POST', body })

export const updateAgent = (id: string, body: AgentPatch) =>
  request<Agent>(v1(`/agents/${id}`), { method: 'PATCH', body })

export const deleteAgent = (id: string) => request<void>(v1(`/agents/${id}`), { method: 'DELETE' })

export const addKnowledgeSource = (id: string, body: NewKnowledgeSource) =>
  request<Agent>(v1(`/agents/${id}/knowledge`), { method: 'POST', body })

export const removeKnowledgeSource = (id: string, sourceId: string) =>
  request<Agent>(v1(`/agents/${id}/knowledge/${sourceId}`), { method: 'DELETE' })

export const disableAgent = (id: string, comment?: string) =>
  request<Agent>(v1(`/agents/${id}/disable`), { method: 'POST', body: { comment: comment || null } })

export const enableAgent = (id: string) => request<Agent>(v1(`/agents/${id}/enable`), { method: 'POST' })

export const reviewAgent = (id: string, comment?: string) =>
  request<Agent>(v1(`/agents/${id}/review`), { method: 'POST', body: { comment: comment || null } })

export const changeAgentOwner = (id: string, role: 'primary' | 'secondary', upn: string) =>
  request<Agent>(v1(`/agents/${id}/owner`), { method: 'POST', body: { role, upn } })

export const getAgentActivity = (id: string, signal?: AbortSignal) =>
  request<AgentActivity[]>(v1(`/agents/${id}/activity`), { signal })

/** sessionStorage key: the agent Manage Agents should open on arrival. */
export const AGENT_FOCUS_KEY = 'polaris-agent-focus'

export function focusAgent(id: string) {
  try {
    sessionStorage.setItem(AGENT_FOCUS_KEY, id)
  } catch {
    // Storage blocked: Manage Agents just opens without a selection.
  }
}

export function takeAgentFocus(): string | null {
  try {
    const id = sessionStorage.getItem(AGENT_FOCUS_KEY)
    sessionStorage.removeItem(AGENT_FOCUS_KEY)
    return id
  } catch {
    return null
  }
}
