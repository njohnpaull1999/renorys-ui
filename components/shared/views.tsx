'use client'

/**
 * Pages shared by both themes (Polaris Classic and Modern). Each shell's view
 * switch falls back to this before "Coming soon", so a page added here appears
 * in both without touching either shell.
 */

import type { ReactNode } from 'react'

import { AiOverviewPage, CreateAgentPage, ManageAgentsPage, MyAgentsPage } from '@/components/shared/ai/agents'
import { AiDocumentGeneratorPage } from '@/components/shared/ai/document-generator'
import {
  AppsPage,
  CreateEnvironmentPage,
  EnvironmentsPage,
  FlowsPage,
  PowerPlatformOverviewPage,
} from '@/components/shared/power-platform/pages'
import { MigrationAssessmentPage, RotDetectionPage } from '@/components/shared/operations/assessment'
import { TaxonomyPage } from '@/components/shared/governance/taxonomy-page'
import {
  AccessGovernancePage,
  AccessReviewsPage,
  ApprovalsPage,
  AuditPage,
  PolicyViolationsPage,
  SettingsPage,
} from '@/components/shared/governance/admin-pages'

import {
  AgentGovernancePage,
  PlannedPage,
  PpPolicyViolationsPage,
  WorkspacesOverviewPage,
} from '@/components/shared/section-pages'

export type Navigate = (id: string) => void

export function renderSharedView(id: string, navigate: Navigate): ReactNode | null {
  switch (id) {
    // AI & Agents
    case 'ai-overview':
      return <AiOverviewPage navigate={navigate} />
    case 'ai-my-agents':
      return <MyAgentsPage navigate={navigate} />
    case 'ai-create-agent':
      return <CreateAgentPage navigate={navigate} />
    case 'ai-manage-agents':
      return <ManageAgentsPage navigate={navigate} />
    case 'ai-document-generator':
      return <AiDocumentGeneratorPage navigate={navigate} />
    // Power Platform
    case 'pp-overview':
      return <PowerPlatformOverviewPage navigate={navigate} />
    case 'pp-environments':
      return <EnvironmentsPage navigate={navigate} />
    case 'pp-create-environment':
      return <CreateEnvironmentPage navigate={navigate} />
    case 'pp-apps':
      return <AppsPage navigate={navigate} />
    case 'pp-flows':
      return <FlowsPage navigate={navigate} />
    // Operations
    case 'migration-assessment':
      return <MigrationAssessmentPage navigate={navigate} />
    case 'rot-detection':
      return <RotDetectionPage navigate={navigate} />
    // Governance
    case 'taxonomy':
      return <TaxonomyPage navigate={navigate} />
    case 'access-reviews':
      return <AccessReviewsPage navigate={navigate} />
    case 'policy-violations':
      return <PolicyViolationsPage navigate={navigate} />
    case 'approvals':
      return <ApprovalsPage navigate={navigate} />
    // Administration
    case 'access-governance':
      return <AccessGovernancePage navigate={navigate} />
    case 'audit':
      return <AuditPage navigate={navigate} />
    case 'settings':
      return <SettingsPage navigate={navigate} />
    // Sectioned navigation
    case 'workspaces-overview':
      return <WorkspacesOverviewPage navigate={navigate} />
    case 'pp-policy-violations':
      return <PpPolicyViolationsPage navigate={navigate} />
    case 'agent-governance':
      return <AgentGovernancePage navigate={navigate} />
    case 'pp-access-reviews':
    case 'pp-certifications':
    case 'pp-recertify-renew':
    case 'copilot-governance':
      return <PlannedPage id={id} navigate={navigate} />
    default:
      return null
  }
}
