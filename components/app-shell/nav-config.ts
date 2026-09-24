import type { LucideIcon } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'

export interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  badge?: number
  risk?: boolean
}

export interface NavGroup {
  id: string
  label?: string
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    id: 'top',
    items: [{ id: 'home', label: 'Home', icon: I.home }],
  },
  {
    id: 'workspaces',
    label: 'Workspaces',
    items: [
      { id: 'my-workspaces', label: 'My Workspaces', icon: I.workspaces },
      { id: 'create-workspace', label: 'Create Workspace', icon: I.create },
      { id: 'manage-workspace', label: 'Manage Workspace', icon: I.manage },
    ],
  },
  {
    id: 'governance',
    label: 'Governance',
    items: [
      { id: 'access-reviews', label: 'Access Reviews', icon: I.accessReview, badge: 5 },
      { id: 'certifications', label: 'Certifications', icon: I.certification, badge: 2 },
      { id: 'recertify-renew', label: 'Recertify & Renew', icon: I.recertify },
      {
        id: 'policy-violations',
        label: 'Policy Violations',
        icon: I.violation,
        badge: 1,
        risk: true,
      },
      { id: 'approvals', label: 'Approvals', icon: I.approval, badge: 3 },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { id: 'migrations', label: 'Migrations', icon: I.migration },
      { id: 'archive-restore', label: 'Archive & Restore', icon: I.archive },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { id: 'templates', label: 'Templates', icon: I.template },
      { id: 'policies', label: 'Policies', icon: I.policy },
      { id: 'access-governance', label: 'Access Governance', icon: I.accessGovernance },
      { id: 'audit', label: 'Audit', icon: I.audit },
      { id: 'settings', label: 'Settings', icon: I.settings },
    ],
  },
]
