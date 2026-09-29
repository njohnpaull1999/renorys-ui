import type { LucideIcon } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'

export interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  /** A `/dashboard/metrics` id whose value is shown as the item's counter.
   *  Counters are only ever real: no metric, no counter. */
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
      { id: 'access-reviews', label: 'Access Reviews', icon: I.accessReview },
      { id: 'certifications', label: 'Certifications', icon: I.certification, metricId: 'm-cert' },
      { id: 'recertify-renew', label: 'Recertify & Renew', icon: I.recertify },
      {
        id: 'policy-violations',
        label: 'Policy Violations',
        icon: I.violation,
        metricId: 'm-violations',
        risk: true,
      },
      { id: 'approvals', label: 'Approvals', icon: I.approval, metricId: 'm-approvals' },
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
          { id: 'migration-history', label: 'Migration History' },
        ],
      },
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
      // Audit and Settings were placeholders ("Not available in this
      // release") and are left out until they exist.
    ],
  },
]

/** Every page id and its title, sub-pages included. A parent comes before its
 *  children, so an id shared with the first child takes the parent's title. */
export const allNavPages: { id: string; label: string }[] = navGroups.flatMap((g) =>
  g.items.flatMap((i) => [{ id: i.id, label: i.label }, ...(i.children ?? [])]),
)
