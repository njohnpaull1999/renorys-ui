import {
  Archive,
  ArrowLeftRight,
  BadgeCheck,
  ClipboardCheck,
  FileStack,
  FolderTree,
  House,
  LayoutGrid,
  RefreshCcw,
  type LucideIcon,
  Plus,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
  UserCog,
} from 'lucide-react'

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
    items: [{ id: 'home', label: 'Home', icon: House }],
  },
  {
    id: 'workspaces',
    label: 'Workspaces',
    items: [
      { id: 'my-workspaces', label: 'My Workspaces', icon: LayoutGrid },
      { id: 'create-workspace', label: 'Create Workspace', icon: Plus },
      { id: 'manage-workspace', label: 'Manage Workspace', icon: SlidersHorizontal },
    ],
  },
  {
    id: 'governance',
    label: 'Governance',
    items: [
      { id: 'access-reviews', label: 'Access Reviews', icon: ShieldCheck, badge: 5 },
      { id: 'certifications', label: 'Certifications', icon: BadgeCheck, badge: 2 },
      { id: 'recertify-renew', label: 'Recertify & Renew', icon: RefreshCcw },
      {
        id: 'policy-violations',
        label: 'Policy Violations',
        icon: TriangleAlert,
        badge: 1,
        risk: true,
      },
      { id: 'approvals', label: 'Approvals', icon: ClipboardCheck, badge: 3 },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { id: 'migrations', label: 'Migrations', icon: ArrowLeftRight },
      { id: 'archive-restore', label: 'Archive & Restore', icon: Archive },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { id: 'templates', label: 'Templates', icon: FileStack },
      { id: 'policies', label: 'Policies', icon: ScrollText },
      { id: 'access-governance', label: 'Access Governance', icon: FolderTree },
      { id: 'audit', label: 'Audit', icon: UserCog },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
]
