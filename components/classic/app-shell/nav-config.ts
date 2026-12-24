// Polaris Classic: the origin/master version of components/app-shell/nav-config.ts, kept for the Classic theme.
import {
  CalendarClock,
  ChartColumn,
  ClipboardList,
  ListChecks,
  CreditCard,
  FolderPlus,
  KeyRound,
  LayoutDashboard,
  PlayCircle,
  Search,
  ToggleRight,
  UserRoundPlus,
  UserRoundSearch,
  UsersRound,
  Mail,
  ScrollText,
  Palette,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'
import type { NavCapability } from '@/hooks/use-renspace'
import { RENSPACE, RENSPACE_HOME } from '@/lib/renspace'

export interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  /** A `/me/counters` key whose value is the item's badge: the person's own count, never the tenant's. */
  metricId?: string
  risk?: boolean
  /** Pages under this one, shown indented while any of them is open. The
   *  item itself opens the first. */
  children?: NavSubItem[]
  /** Offered only to people who hold this RenSpace responsibility (`/me/renspace`). */
  capability?: NavCapability
}

export interface NavSubItem {
  id: string
  label: string
}

export interface NavGroup {
  id: string
  label?: string
  /** The group's own page: its label opens it (RenSpace opens the landing page). */
  home?: string
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    id: 'top',
    items: [{ id: 'home', label: 'Home', icon: I.home }],
  },
  {
    // Workspaces: the customer-facing workspace governance service (module `workspace`), in the
    // staging order (Workspaces V1 final refinements, section 3).
    id: 'workspaces',
    label: RENSPACE.name,
    home: RENSPACE_HOME,
    items: [
      { id: 'my-workspaces', label: 'My Workspaces', icon: I.workspaces },
      { id: 'create-workspace', label: 'Create Workspace', icon: I.create },
      { id: 'manage-workspace', label: 'Manage Workspaces', icon: I.manage, capability: 'manageWorkspaces' },
      { id: 'find-access', label: 'Find & Request Access', icon: Search },
      // My Requests, Approvals and Access Reviews are its three tabs; the first two addresses open it.
      { id: 'my-tasks', label: 'My Tasks', icon: ClipboardList, metricId: 'm-tasks' },
    ],
  },
  {
    // Straight after Workspaces, offered by responsibility (see the Modern navigation for the rule).
    id: 'governance',
    label: 'SharePoint & Teams Governance',
    items: [
      { id: 'certifications', label: 'Certifications', icon: I.certification, metricId: 'm-cert', capability: 'governanceOverview' },
      {
        id: 'policy-violations',
        label: 'Policy Violations',
        icon: I.violation,
        metricId: 'm-violations',
        risk: true,
        capability: 'governanceOverview',
      },
      // Guest Users: every Workspaces user (sponsors see their guests; administrators see all).
      { id: 'guest-users', label: 'Guest Users', icon: UserRoundPlus },
      { id: 'guest-access', label: 'Guest Access', icon: UserRoundSearch, capability: 'guestOversight' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      {
        id: 'migrations',
        label: 'Migrations',
        icon: I.migration,
        children: [
          { id: 'migrations', label: 'New Migration' },
          { id: 'migration-assessment', label: 'Pre-Migration Assessment' },
          { id: 'rot-detection', label: 'AI-Driven ROT Detection' },
          { id: 'migration-history', label: 'Migration History' },
        ],
      },
      { id: 'archive-restore', label: 'Archive & Restore', icon: I.archive },
    ],
  },
  {
    id: 'power-platform',
    label: 'Power Platform',
    items: [
      { id: 'pp-overview', label: 'Overview', icon: I.powerPlatform },
      { id: 'pp-environments', label: 'My Environments', icon: I.environment },
      { id: 'pp-create-environment', label: 'Create Environment', icon: I.create },
      { id: 'pp-apps', label: 'My Apps', icon: I.app },
      { id: 'pp-flows', label: 'My Flows', icon: I.flow },
    ],
  },
  {
    id: 'ai-agents',
    label: 'AI & Agents',
    items: [
      { id: 'ai-overview', label: 'Overview', icon: I.ai },
      { id: 'ai-my-agents', label: 'My Agents', icon: I.agent },
      { id: 'ai-create-agent', label: 'Create Agent', icon: I.createAgent },
      { id: 'ai-manage-agents', label: 'Manage Agents', icon: I.manageAgents },
      { id: 'agent-findings', label: 'Agent Policy Violations', icon: I.violation },
      { id: 'agent-recertification', label: 'Agent Recertification', icon: I.certification },
      { id: 'ai-document-generator', label: 'AI Document Generator', icon: I.documentGenerator },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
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
      { id: 'all-requests', label: 'All Requests', icon: ListChecks },
      { id: 'workspace-registration', label: 'Workspace Registration', icon: FolderPlus },
      { id: 'ownership-reconciliation', label: 'Ownership Reconciliation', icon: KeyRound },
      { id: 'workspace-oversight', label: 'Workspace Renewal & Ownership', icon: CalendarClock },
      { id: 'governance-reports', label: 'Reports', icon: ChartColumn },
      { id: 'access-governance', label: 'Access Governance', icon: I.accessGovernance },
      { id: 'licensing', label: 'Identity & Roles', icon: KeyRound },
      { id: 'ai-platform-admin', label: 'AI & Platform', icon: I.createAgent },
    ],
  },
  {
    id: 'training',
    label: 'Training Materials',
    items: [{ id: 'training-create-workspace', label: 'Create a Workspace', icon: PlayCircle }],
  },
]

/** Every page id and its title, sub-pages included. A parent comes before its
 *  children, so an id shared with the first child takes the parent's title. */
export const allNavPages: { id: string; label: string }[] = navGroups.flatMap((g) => [
  ...(g.home && g.label ? [{ id: g.home, label: g.label }] : []),
  ...g.items.flatMap((i) => [{ id: i.id, label: i.label }, ...(i.children ?? [])]),
])
