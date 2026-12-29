import type { ComponentType } from 'react'

import { ConceptIcon as I } from '@/lib/icons'
import {
  BrainCircuit,
  CalendarClock,
  ChartColumn,
  ClipboardList,
  ListChecks,
  CreditCard,
  FolderPlus,
  KeyRound,
  LayoutDashboard,
  PackagePlus,
  PlayCircle,
  Search,
  ShieldAlert,
  ToggleRight,
  UserRoundPlus,
  UserRoundSearch,
  UsersRound,
  Mail,
  ScrollText,
  Palette,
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
    // Workspaces: the customer-facing workspace governance service (the module `workspace`). The
    // arrangement is the staging one the product owner chose (Workspaces V1 final refinements,
    // section 3): the everyday entries, then "SharePoint & Teams Governance", then "Operations",
    // each a sub-heading inside the group, with the icons each entry always had.
    id: 'workspaces',
    label: RENSPACE.name,
    collapsible: true,
    mark: 'workspaces',
    home: RENSPACE_HOME,
    // For someone without the service, Migration and Archive & Restore stay here under this name.
    fallback: { label: 'Workspaces', mark: 'workspaces' },
    items: [
      { id: 'my-workspaces', label: 'My Workspaces', icon: I.workspaces },
      { id: 'create-workspace', label: 'Create Workspace', icon: FolderPlus },
      // Offered to an owner or administrator; also reached from any workspace in My Workspaces.
      { id: 'manage-workspace', label: 'Manage Workspaces', icon: I.manage, capability: 'manageWorkspaces' },
      { id: 'find-access', label: 'Find & Request Access', icon: Search },
      // My Requests, Approvals and Access Reviews are its three tabs; the first two addresses open it.
      { id: 'my-tasks', label: 'My Tasks', icon: ClipboardList, metricId: 'm-tasks' },
      // Governance overview pages (Certifications, Policy Violations): administrators and reviewers
      // only. Access Reviews are a tab of My Tasks only (the address `access-reviews` opens it there);
      // Access Governance under Administration is the administrators' overview. Everyone else finds
      // what needs them in My Tasks (recertification, access reviews, guest renewal, owner
      // replacement). Guest Users for every Workspaces user; Guest Access to administrators (owners
      // manage guests from the workspace itself). When the first is hidden, the heading moves to the
      // next one shown (`visibleGroups`).
      {
        id: 'certifications',
        label: 'Certifications',
        icon: I.certification,
        heading: 'SharePoint & Teams Governance',
        metricId: 'm-cert',
        capability: 'governanceOverview',
      },
      { id: 'policy-violations', label: 'Policy Violations', icon: I.violation, metricId: 'm-violations', risk: true, capability: 'governanceOverview' },
      // Guest Users: every Workspaces user (sponsors see their guests; administrators see all).
      { id: 'guest-users', label: 'Guest Users', icon: UserRoundPlus },
      { id: 'guest-access', label: 'Guest Access', icon: UserRoundSearch, capability: 'guestOversight' },
      // Migration and Archive & Restore are RENORYS services of their own, entitled separately: a
      // Workspaces licence doesn't show them. Neither entitled, no "Operations" heading either.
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
      // Service administration: central configuration (Service Administrators).
      { id: 'administration', label: 'Overview', icon: LayoutDashboard },
      { id: 'service-management', label: 'Service Management', icon: ToggleRight },
      { id: 'users-access', label: 'Users & Access', icon: UsersRound },
      { id: 'licence-management', label: 'Licensing', icon: CreditCard },
      { id: 'customer-branding', label: 'Customer Branding', icon: Palette },
      { id: 'email-templates', label: 'Email Templates', icon: Mail },
      { id: 'terms-of-use', label: 'Terms of Use', icon: ScrollText },
      { id: 'templates', label: 'Templates', icon: I.template },
      { id: 'policies', label: 'Policies', icon: I.policy },
      { id: 'taxonomy', label: 'Taxonomy', icon: I.taxonomy },
      { id: 'settings', label: 'Settings', icon: I.settings },
      // Audit: the platform history for Service Administrators, the operational one for Workspaces Administrators.
      { id: 'audit', label: 'Audit', icon: I.audit },
      // Workspace administration: operations (Workspaces Administrators).
      { id: 'all-requests', label: 'All Requests', icon: ListChecks, heading: 'Workspace administration' },
      { id: 'workspace-registration', label: 'Workspace Registration', icon: FolderPlus },
      { id: 'ownership-reconciliation', label: 'Ownership Reconciliation', icon: KeyRound },
      { id: 'workspace-oversight', label: 'Workspace Renewal & Ownership', icon: CalendarClock },
      // Governance Reports: Service Administrators only (spec Part 7).
      { id: 'governance-reports', label: 'Reports', icon: ChartColumn },
      { id: 'access-governance', label: 'Access Governance', icon: I.accessGovernance },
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
