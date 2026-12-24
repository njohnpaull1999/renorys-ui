'use client'

/**
 * Pages shared by both themes (Polaris Classic and Modern). Each shell's view
 * switch falls back to this before "Coming soon", so a page added here appears
 * in both without touching either shell.
 */

import type { ReactNode } from 'react'

import { AiOverviewPage, CreateAgentPage, ManageAgentsPage, MyAgentsPage } from '@/components/shared/ai/agents'
import { TrainingVideoPage } from '@/components/shared/training-page'
import { FindAccessPage } from '@/components/shared/access/find-access'
import { MyTasksPage, taskTabOf } from '@/components/shared/my-work/my-tasks-page'
import { RenSpaceLandingPage } from '@/components/shared/renspace/landing-page'
import { GuestAccessPage } from '@/components/shared/renspace/guest-access-page'
import { GuestUsersPage } from '@/components/shared/lifecycle/guest-users-page'
import { GuestRenewalPage } from '@/components/shared/lifecycle/guest-renewal-page'
import { WorkspaceRenewalPage } from '@/components/shared/lifecycle/workspace-renewal-page'
import {
  AgentFindingsPage,
  AgentRecertificationPage,
  AgentRegistryPage,
  ConnectedPlatformsPage,
} from '@/components/shared/ai/agent-governance'
import { BlobRehydratePage } from '@/components/shared/blob-archive'
import { AiPlatformAdminPage } from '@/components/shared/ai/ai-platform-admin'
import { AiDocumentGeneratorPage } from '@/components/shared/ai/document-generator'
import {
  AppsPage,
  CreateEnvironmentPage,
  EnvironmentsPage,
  FlowsPage,
  PowerPlatformOverviewPage,
} from '@/components/shared/power-platform/pages'
import { PpAccessReviewsPage, PpCertificationsPage, PpRecertifyRenewPage } from '@/components/shared/power-platform/governance'
import { MigrationAssessmentPage, RotDetectionPage } from '@/components/shared/operations/assessment'
import { TaxonomyPage } from '@/components/shared/governance/taxonomy-page'
import { IdentityPage } from '@/components/shared/governance/identity-page'
import {
  AdministrationOverviewPage,
  ServiceManagementPage,
} from '@/components/shared/administration/service-management-page'
import { UsersAccessPage } from '@/components/shared/administration/users-access-page'
import { CustomerBrandingPage, EmailTemplatesPage } from '@/components/shared/administration/branding-pages'
import { TermsOfUsePage } from '@/components/shared/administration/terms-of-use-page'
import { OwnershipReconciliationPage } from '@/components/shared/administration/ownership-reconciliation-page'
import { WorkspaceOversightPage } from '@/components/shared/administration/workspace-oversight-page'
import { GovernanceReportsPage } from '@/components/shared/administration/reports/reports-page'
import { AllRequestsPage } from '@/components/shared/administration/all-requests-page'
import { LicenceManagementPage } from '@/components/shared/administration/licence-management-page'
import { WorkspaceRegistrationPage } from '@/components/shared/governance/workspace-registration-page'
import {
  AccessGovernancePage,
  ApprovalsPage,
  AuditPage,
  PolicyViolationsPage,
  SettingsPage,
} from '@/components/shared/governance/admin-pages'

import {
  AgentGovernancePage,
  PpPolicyViolationsPage,
} from '@/components/shared/section-pages'

import {
  CopilotAccessPage,
  CopilotDataProtectionPage,
  CopilotNotebooksPage,
  CopilotOverviewPage,
  CopilotUsagePage,
  CopilotViolationsPage,
} from '@/components/shared/ai/copilot-governance'

import {
  FoundryApprovalsPage,
  FoundryConnectorsPage,
  FoundryInventoryPage,
  FoundryKnowledgePage,
  FoundryMonitoringPage,
  FoundrySecurityPage,
} from '@/components/shared/ai/ai-foundry-governance'

export type Navigate = (id: string) => void

export function renderSharedView(id: string, navigate: Navigate): ReactNode | null {
  switch (id) {
    // Where a RENORYS Blob Archive stub's link lands (/?view=blob-rehydrate&file=…).
    case 'blob-rehydrate':
      return <BlobRehydratePage />
    // AI & Agents
    case 'ai-overview':
      return <AiOverviewPage navigate={navigate} />
    case 'ai-my-agents':
      return <MyAgentsPage navigate={navigate} />
    case 'ai-create-agent':
      return <CreateAgentPage navigate={navigate} />
    case 'ai-manage-agents':
      return <ManageAgentsPage navigate={navigate} />
    // Agent governance (registry, findings, recertification, platforms)
    case 'agent-registry':
      return <AgentRegistryPage navigate={navigate} />
    case 'agent-findings':
      return <AgentFindingsPage navigate={navigate} />
    case 'agent-recertification':
      return <AgentRecertificationPage navigate={navigate} />
    case 'agent-platforms':
      return <ConnectedPlatformsPage />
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
    // RenSpace
    case 'renspace':
      return <RenSpaceLandingPage navigate={navigate} />
    case 'guest-access':
      return <GuestAccessPage navigate={navigate} />
    // Guest User Creation, Management and Renewal; Workspace Renewal (reached from My Tasks,
    // the landing page and Guest Access: no navigation entry until one is approved).
    case 'guest-users':
      return <GuestUsersPage navigate={navigate} />
    case 'guest-renewal':
      return <GuestRenewalPage navigate={navigate} />
    case 'workspace-renewal':
      return <WorkspaceRenewalPage navigate={navigate} />
    // Governance
    case 'taxonomy':
      return <TaxonomyPage navigate={navigate} />
    // My Tasks: one page, three tabs. My Requests, Approvals and Access Reviews open it on their tab
    // (Access Reviews has no page of its own any more: one interface, in My Tasks).
    case 'my-tasks':
    case 'my-requests':
    case 'approvals':
    case 'access-reviews':
      return <MyTasksPage key={id} navigate={navigate} tab={taskTabOf(id)} />
    case 'policy-violations':
      return <PolicyViolationsPage navigate={navigate} />
    case 'find-access':
      return <FindAccessPage navigate={navigate} />
    // Training Materials
    case 'training-create-workspace':
      return <TrainingVideoPage id={id} />
    // Administration
    case 'administration':
      return <AdministrationOverviewPage navigate={navigate} />
    case 'service-management':
      return <ServiceManagementPage navigate={navigate} />
    case 'users-access':
      return <UsersAccessPage navigate={navigate} />
    case 'licence-management':
      return <LicenceManagementPage navigate={navigate} />
    case 'customer-branding':
      return <CustomerBrandingPage navigate={navigate} />
    case 'email-templates':
      return <EmailTemplatesPage navigate={navigate} />
    case 'terms-of-use':
      return <TermsOfUsePage navigate={navigate} />
    case 'workspace-oversight':
      return <WorkspaceOversightPage />
    case 'governance-reports':
      return <GovernanceReportsPage />
    case 'all-requests':
      return <AllRequestsPage navigate={navigate} />
    case 'ownership-reconciliation':
      return <OwnershipReconciliationPage navigate={navigate} />
    case 'workspace-registration':
      return <WorkspaceRegistrationPage navigate={navigate} />
    case 'access-governance':
      return <AccessGovernancePage navigate={navigate} />
    case 'audit':
      return <AuditPage navigate={navigate} />
    case 'settings':
      return <SettingsPage navigate={navigate} />
    case 'licensing':
      return <IdentityPage navigate={navigate} />
    case 'ai-platform-admin':
      return <AiPlatformAdminPage navigate={navigate} />
    // Sectioned navigation
    case 'pp-policy-violations':
      return <PpPolicyViolationsPage navigate={navigate} />
    case 'agent-governance':
      return <AgentGovernancePage navigate={navigate} />
    // Power Platform governance (test data until connected)
    case 'pp-access-reviews':
      return <PpAccessReviewsPage navigate={navigate} />
    case 'pp-certifications':
      return <PpCertificationsPage navigate={navigate} />
    case 'pp-recertify-renew':
      return <PpRecertifyRenewPage navigate={navigate} />
    // Copilot Governance (test data until connected)
    case 'copilot-governance':
    case 'copilot-overview':
      return <CopilotOverviewPage navigate={navigate} />
    case 'copilot-access':
      return <CopilotAccessPage navigate={navigate} />
    case 'copilot-notebooks':
      return <CopilotNotebooksPage navigate={navigate} />
    case 'copilot-data-protection':
      return <CopilotDataProtectionPage navigate={navigate} />
    case 'copilot-usage':
      return <CopilotUsagePage navigate={navigate} />
    case 'copilot-violations':
      return <CopilotViolationsPage navigate={navigate} />
    // AI Foundry Governance (test data until connected)
    case 'foundry-inventory':
      return <FoundryInventoryPage navigate={navigate} />
    case 'foundry-approvals':
      return <FoundryApprovalsPage navigate={navigate} />
    case 'foundry-knowledge':
      return <FoundryKnowledgePage navigate={navigate} />
    case 'foundry-connectors':
      return <FoundryConnectorsPage navigate={navigate} />
    case 'foundry-security':
      return <FoundrySecurityPage navigate={navigate} />
    case 'foundry-monitoring':
      return <FoundryMonitoringPage navigate={navigate} />
    default:
      return null
  }
}
