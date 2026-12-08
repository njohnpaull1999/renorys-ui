import type { ComponentType } from 'react'

import { ConceptIcon as I } from '@/lib/icons'
import {
  BrainCircuit,
  CalendarClock,
  ClipboardList,
  CreditCard,
  FolderPlus,
  KeyRound,
  LayoutDashboard,
  PackagePlus,
  PlayCircle,
  Search,
  ShieldAlert,
  ToggleRight,
  UserRoundSearch,
  UsersRound,
} from 'lucide-react'

import type { NavCapability } from '@/hooks/use-renspace'
import { RENSPACE, RENSPACE_HOME } from '@/lib/renspace'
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
  /** Offered only to people who hold this RenSpace responsibility (`/me/renspace`). */
  capability?: NavCapability
}

export interface NavSubItem {
  id: string
  label: string
}

/** Which Microsoft 365 product mark a group shows beside its name. */
export type NavGroupMark = 'renspace' | 'workspaces' | 'environments' | 'agents' | 'administration' | 'training'

export interface NavGroup {
  id: string
  label?: string
  /** Collapsible: only one is open at a time, and the group holding the
   *  current page opens by itself. Groups without a label are always shown. */
  collapsible?: boolean
  mark?: NavGroupMark
  /** The group's own page: its header opens it (RenSpace opens the landing page),
   *  so there is no "Home" entry underneath. */
  home?: string
  /** What the group is called and marked for someone who can't open its own page
   *  (no RenSpace) but is entitled to other services listed in it. */
  fallback?: { label: string; mark: NavGroupMark }
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    id: 'top',
    items: [{ id: 'home', label: 'Home', icon: I.home }],
  },
  {
    // RenSpace: the customer-facing workspace governance service. The id stays
    // `workspaces` (test ids, saved state); only what the customer reads changed.
    id: 'workspaces',
    label: RENSPACE.name,
    collapsible: true,
    mark: 'renspace',
    home: RENSPACE_HOME,
    // Before RenSpace this group was "Workspaces"; it still is for someone without RenSpace.
    fallback: { label: 'Workspaces', mark: 'workspaces' },
    items: [
      { id: 'my-workspaces', label: 'My Workspaces', icon: I.workspaces },
      { id: 'create-workspace', label: 'Create Workspace', icon: FolderPlus },
      { id: 'find-access', label: 'Find & Request Access', icon: Search },
      // My Requests, Approvals and Access Reviews are its three tabs; their addresses still open it.
      { id: 'my-tasks', label: 'My Tasks', icon: ClipboardList, metricId: 'm-tasks' },
      // Migration and Archive & Restore are RENORYS services of their own, entitled separately.
      // They keep the place and the "Operations" heading they had before RenSpace (Part 2, section 4).
      {
        id: 'migrations',
        label: 'Migrations',
        icon: I.migration,
        heading: 'Operations',
        children: [
          { id: 'migrations', label: 'New Migration' },
          { id: 'migration-assessment', label: 'Pre-Migration Assessment' },
          { id: 'migration-history', label: 'Migration History' },
          { id: 'rot-detection', label: 'ROT Detection' },
        ],
      },
      { id: 'archive-restore', label: 'Archive & Restore', icon: AzureStorageArt },
      // Governance: offered by responsibility, not to everyone. An owner manages workspaces (also
      // reached from any workspace in My Workspaces); someone accountable for a workspace has
      // Certifications and Policy Violations; an administrator has the Guest Access list across
      // workspaces (owners manage guests from the workspace itself).
      { id: 'manage-workspace', label: 'Manage Workspaces', icon: I.manage, heading: 'Governance', capability: 'manageWorkspaces' },
      { id: 'certifications', label: 'Certifications', icon: I.certification, metricId: 'm-cert', capability: 'governance' },
      { id: 'policy-violations', label: 'Policy Violations', icon: I.violation, metricId: 'm-violations', risk: true, capability: 'governance' },
      { id: 'guest-access', label: 'Guest Access', icon: UserRoundSearch, capability: 'guestOversight' },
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
      { id: 'templates', label: 'Templates', icon: I.template, heading: 'RenSpace' },
      { id: 'policies', label: 'Policies', icon: I.policy },
      { id: 'workspace-registration', label: 'Workspace Registration', icon: FolderPlus },
      { id: 'ownership-reconciliation', label: 'Ownership Reconciliation', icon: KeyRound },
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
  const group = navGroups.find((g) => g.id === id)
  // A group's own page is the section: no "RenSpace > RenSpace".
  return group?.home === pageId ? undefined : group?.label
}

/** The group whose items (or sub-pages) include a page, or whose own page it is, if any. */
export function groupOf(pageId: string): string | undefined {
  return navGroups.find(
    (g) =>
      g.home === pageId ||
      g.items.some((i) => i.id === pageId || (i.children ?? []).some((c) => c.id === pageId)),
  )?.id
}

/** Every page id and its title, sub-pages included. A parent comes before its
 *  children, so an id shared with the first child takes the parent's title. */
export const allNavPages: { id: string; label: string }[] = navGroups.flatMap((g) => [
  ...(g.home && g.label ? [{ id: g.home, label: g.label }] : []),
  ...g.items.flatMap((i) => [{ id: i.id, label: i.label }, ...(i.children ?? [])]),
])
