import type { ComponentType } from 'react'

import { ConceptIcon as I } from '@/lib/icons'
import {
  BrainCircuit,
  CalendarClock,
  CreditCard,
  FolderPlus,
  KeyRound,
  LayoutDashboard,
  PackagePlus,
  PlayCircle,
  Search,
  ShieldAlert,
  ToggleRight,
  UserCheck,
  UsersRound,
} from 'lucide-react'

import {
  AgentArt,
  AppsArt,
  AzureStorageArt,
  CopilotArt,
  EnvironmentIcon,
  FlowsArt,
  brandIcon,
} from '@/components/shared/m365-icons'

const UsersArt = brandIcon('users')
const GovernanceArt = brandIcon('governance')

/** A line icon (lucide) or a colour product mark (`m365-icons`). */
export type NavIcon = ComponentType<{ className?: string }>

export interface NavItem {
  id: string
  label: string
  icon: NavIcon
  /** A `/dashboard/metrics` id whose value is shown as the item's counter.
   *  Counters are only ever real: no metric, no counter. */
  metricId?: string
  risk?: boolean
  /** Pages under this one, shown indented while any of them is open. The
   *  item itself opens the first. */
  children?: NavSubItem[]
  /** A separate route (e.g. a RenOrisX module page) instead of a view. */
  href?: string
  /** A sub-heading shown above this item ("Operations", "Power Platform Governance"). */
  heading?: string
  /** Not built yet: the page says so, and the entry carries a "Planned" chip. */
  planned?: boolean
}

export interface NavSubItem {
  id: string
  label: string
}

/** Which Microsoft 365 product mark a group shows beside its name. */
export type NavGroupMark = 'workspaces' | 'environments' | 'agents' | 'administration' | 'training'

export interface NavGroup {
  id: string
  label?: string
  /** Collapsible: only one is open at a time, and the group holding the
   *  current page opens by itself. Groups without a label are always shown. */
  collapsible?: boolean
  mark?: NavGroupMark
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    id: 'top',
    items: [
      { id: 'home', label: 'Home', icon: I.home },
      { id: 'my-requests', label: 'My Requests & Approvals', icon: I.approval },
    ],
  },
  {
    id: 'workspaces',
    label: 'Workspaces',
    collapsible: true,
    mark: 'workspaces',
    items: [
      { id: 'my-workspaces', label: 'My Workspaces', icon: I.workspaces },
      { id: 'create-workspace', label: 'Create Workspace', icon: FolderPlus },
      { id: 'manage-workspace', label: 'Manage Workspaces', icon: I.manage },
      { id: 'find-access', label: 'Find & Request Access', icon: Search },
      {
        id: 'migrations',
        label: 'Migrations',
        icon: I.migration,
        heading: 'Operations',
        children: [
          { id: 'migrations', label: 'New Migration' },
          { id: 'migration-assessment', label: 'Pre-Migration Assessment' },
          { id: 'rot-detection', label: 'AI-Driven ROT Detection' },
          { id: 'migration-history', label: 'Migration History' },
        ],
      },
      { id: 'archive-restore', label: 'Archive & Restore', icon: AzureStorageArt },
      { id: 'access-reviews', label: 'Access Reviews', icon: UserCheck, heading: 'SharePoint & Teams Governance', metricId: 'm-reviews' },
      { id: 'certifications', label: 'Certifications', icon: I.certification, metricId: 'm-cert' },
      { id: 'policy-violations', label: 'Policy Violations', icon: I.violation, metricId: 'm-violations', risk: true },
      { id: 'approvals', label: 'Approvals', icon: I.approval, metricId: 'm-approvals' },
      { id: 'taxonomy', label: 'Taxonomy', icon: I.taxonomy },
    ],
  },
  {
    id: 'environments',
    label: 'Environments',
    collapsible: true,
    mark: 'environments',
    items: [
      { id: 'pp-overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'pp-environments', label: 'My Environments', icon: EnvironmentIcon },
      { id: 'pp-create-environment', label: 'Create Environment', icon: PackagePlus },
      { id: 'pp-apps', label: 'My Apps', icon: AppsArt },
      { id: 'pp-flows', label: 'My Flows', icon: FlowsArt },
      { id: 'pp-access-reviews', label: 'Access Reviews', icon: UsersArt, heading: 'Power Platform Governance' },
      { id: 'pp-recertify-renew', label: 'Recertify & Renew', icon: CalendarClock },
      { id: 'pp-policy-violations', label: 'Policy Violations', icon: ShieldAlert },
    ],
  },
  {
    id: 'agents',
    label: 'Agents',
    collapsible: true,
    mark: 'agents',
    items: [
      { id: 'ai-overview', label: 'Overview', icon: BrainCircuit },
      { id: 'ai-my-agents', label: 'My Agents', icon: AgentArt },
      { id: 'ai-create-agent', label: 'Create Agent', icon: I.createAgent },
      { id: 'ai-manage-agents', label: 'Manage Agents', icon: I.manageAgents },
      { id: 'agent-findings', label: 'Agent Policy Violations', icon: I.violation },
      { id: 'agent-recertification', label: 'Agent Recertification', icon: I.certification },
      { id: 'ai-document-generator', label: 'AI Document Generator', icon: I.documentGenerator, heading: 'Operations' },
      {
        id: 'copilot-overview',
        label: 'Copilot Governance',
        icon: CopilotArt,
        children: [
          { id: 'copilot-overview', label: 'Overview' },
          { id: 'copilot-access', label: 'Access & Sharing' },
          { id: 'copilot-data-protection', label: 'Data Protection' },
          { id: 'copilot-usage', label: 'Usage & Audit' },
          { id: 'copilot-violations', label: 'Policy Violations' },
        ],
      },
      {
        id: 'foundry-inventory',
        label: 'AI Foundry Governance',
        icon: GovernanceArt,
        children: [
          { id: 'foundry-inventory', label: 'Agent Inventory' },
          { id: 'foundry-approvals', label: 'Agent Approvals' },
          { id: 'foundry-knowledge', label: 'Knowledge Sources' },
          { id: 'foundry-connectors', label: 'Connectors & Permissions' },
          { id: 'foundry-security', label: 'Security Policies' },
          { id: 'foundry-monitoring', label: 'Monitoring & Lifecycle' },
        ],
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    collapsible: true,
    mark: 'administration',
    items: [
      { id: 'administration', label: 'Overview', icon: LayoutDashboard },
      { id: 'service-management', label: 'Service Management', icon: ToggleRight },
      { id: 'users-access', label: 'Users & Access', icon: UsersRound },
      { id: 'licence-management', label: 'Licensing', icon: CreditCard },
      { id: 'audit', label: 'Audit', icon: I.audit },
      { id: 'templates', label: 'Templates', icon: I.template, heading: 'Workspace Governance' },
      { id: 'policies', label: 'Policies', icon: I.policy },
      { id: 'workspace-registration', label: 'Workspace Registration', icon: FolderPlus },
      { id: 'access-governance', label: 'Access Governance', icon: I.accessGovernance },
      { id: 'settings', label: 'Settings', icon: I.settings },
      { id: 'licensing', label: 'Identity & Roles', icon: KeyRound, heading: 'Advanced' },
      { id: 'ai-platform-admin', label: 'AI & Platform', icon: I.createAgent },
    ],
  },
  {
    id: 'training',
    label: 'Training Materials',
    collapsible: true,
    mark: 'training',
    items: [{ id: 'training-create-workspace', label: 'Create a Workspace', icon: PlayCircle }],
  },
]

/** The section a page sits in, for the breadcrumb ("AI & Copilot"); none for Home. */
export function sectionLabelOf(pageId: string): string | undefined {
  const id = groupOf(pageId)
  return navGroups.find((g) => g.id === id)?.label
}

/** The group whose items (or sub-pages) include a page, if any. */
export function groupOf(pageId: string): string | undefined {
  return navGroups.find((g) =>
    g.items.some((i) => i.id === pageId || (i.children ?? []).some((c) => c.id === pageId)),
  )?.id
}

/** Every page id and its title, sub-pages included. A parent comes before its
 *  children, so an id shared with the first child takes the parent's title. */
export const allNavPages: { id: string; label: string }[] = navGroups.flatMap((g) =>
  g.items.flatMap((i) => [{ id: i.id, label: i.label }, ...(i.children ?? [])]),
)
