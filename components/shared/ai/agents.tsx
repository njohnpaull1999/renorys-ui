'use client'

/**
 * AI & Agents pages (services/api/app/api/routes/agents.py). Split across
 * agents-overview.tsx (Overview, My Agents), agents-create.tsx (the six-step
 * wizard), agents-manage.tsx (governance list and detail panel) and
 * agents-common.tsx (shared editors).
 */

export { AiOverviewPage, MyAgentsPage } from '@/components/shared/ai/agents-overview'
export { CreateAgentPage } from '@/components/shared/ai/agents-create'
export { ManageAgentsPage } from '@/components/shared/ai/agents-manage'
