// Polaris Classic: the origin/master version of components/app-shell/nav-config.ts, kept for the Classic theme.
import {
  CreditCard,
  FolderPlus,
  KeyRound,
  LayoutDashboard,
  PlayCircle,
  Search,
  ToggleRight,
  UsersRound,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'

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
}

export interface NavSubItem {
  id: string
  label: string
}

export interface NavGroup {
  id: string
  label?: string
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
    items: [
      { id: 'my-workspaces', label: 'My Workspaces', icon: I.workspaces },
      { id: 'create-workspace', label: 'Create Workspace', icon: I.create },
      { id: 'manage-workspace', label: 'Manage Workspaces', icon: I.manage },
      { id: 'find-access', label: 'Find & Request Access', icon: Search },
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
    id: 'governance',
    label: 'Governance',
    items: [
      { id: 'access-reviews', label: 'Access Reviews', icon: I.accessReview, metricId: 'm-reviews' },
      { id: 'certifications', label: 'Certifications', icon: I.certification, metricId: 'm-cert' },
      {
        id: 'policy-violations',
        label: 'Policy Violations',
        icon: I.violation,
        metricId: 'm-violations',
        risk: true,
      },
      { id: 'approvals', label: 'Approvals', icon: I.approval, metricId: 'm-approvals' },
      { id: 'taxonomy', label: 'Taxonomy', icon: I.taxonomy },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { id: 'administration', label: 'Overview', icon: LayoutDashboard },
      { id: 'service-management', label: 'Service Management', icon: ToggleRight },
      { id: 'users-access', label: 'Users & Access', icon: UsersRound },
      { id: 'licence-management', label: 'Licensing', icon: CreditCard },
      { id: 'audit', label: 'Audit', icon: I.audit },
      { id: 'templates', label: 'Templates', icon: I.template },
      { id: 'policies', label: 'Policies', icon: I.policy },
      { id: 'workspace-registration', label: 'Workspace Registration', icon: FolderPlus },
      { id: 'access-governance', label: 'Access Governance', icon: I.accessGovernance },
      { id: 'settings', label: 'Settings', icon: I.settings },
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
export const allNavPages: { id: string; label: string }[] = navGroups.flatMap((g) =>
  g.items.flatMap((i) => [{ id: i.id, label: i.label }, ...(i.children ?? [])]),
)
