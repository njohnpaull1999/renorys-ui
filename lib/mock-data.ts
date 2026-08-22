export type Sensitivity = 'Internal' | 'Confidential' | 'Strictly Confidential'

export type WorkspaceStatus =
  | 'Active'
  | 'Awaiting Approval'
  | 'Certification Due'
  | 'Policy Violation'
  | 'Migration In Progress'

export type WorkspaceType =
  | 'SharePoint Site'
  | 'Microsoft Team'
  | 'External Collaboration'
  | 'GADD Deal Site'
  | 'Five Arrows Deal Site'

export type Role = 'Owner' | 'Secondary Owner' | 'Member' | 'Reviewer'

export interface Workspace {
  id: string
  code: string
  name: string
  type: WorkspaceType
  division: string
  divisionCode: string
  sensitivity: Sensitivity
  role: Role
  status: WorkspaceStatus
  certificationDue: string | null
}

export const workspaces: Workspace[] = [
  {
    id: 'ws-atlas',
    code: 'GA',
    name: 'Project Atlas',
    type: 'GADD Deal Site',
    division: 'Global Advisory',
    divisionCode: 'GA',
    sensitivity: 'Confidential',
    role: 'Owner',
    status: 'Active',
    certificationDue: '12 Mar 2026',
  },
  {
    id: 'ws-orion',
    code: 'GA',
    name: 'Project Orion',
    type: 'GADD Deal Site',
    division: 'Global Advisory',
    divisionCode: 'GA',
    sensitivity: 'Strictly Confidential',
    role: 'Secondary Owner',
    status: 'Certification Due',
    certificationDue: '28 Feb 2026',
  },
  {
    id: 'ws-svcops',
    code: 'IT',
    name: 'Service Operations',
    type: 'Microsoft Team',
    division: 'Information Technology',
    divisionCode: 'IT',
    sensitivity: 'Internal',
    role: 'Owner',
    status: 'Active',
    certificationDue: '04 May 2026',
  },
  {
    id: 'ws-cedar',
    code: 'FA',
    name: 'Project Cedar',
    type: 'Five Arrows Deal Site',
    division: 'Five Arrows',
    divisionCode: 'FA',
    sensitivity: 'Confidential',
    role: 'Owner',
    status: 'Policy Violation',
    certificationDue: '19 Mar 2026',
  },
  {
    id: 'ws-meridian',
    code: 'FA',
    name: 'Project Meridian',
    type: 'External Collaboration',
    division: 'Five Arrows',
    divisionCode: 'FA',
    sensitivity: 'Strictly Confidential',
    role: 'Reviewer',
    status: 'Awaiting Approval',
    certificationDue: null,
  },
  {
    id: 'ws-hr-policy',
    code: 'HR',
    name: 'People & Policy',
    type: 'SharePoint Site',
    division: 'Human Resources',
    divisionCode: 'HR',
    sensitivity: 'Confidential',
    role: 'Member',
    status: 'Active',
    certificationDue: '22 Apr 2026',
  },
  {
    id: 'ws-legacy-fs',
    code: 'IT',
    name: 'Legacy File Share Migration',
    type: 'SharePoint Site',
    division: 'Information Technology',
    divisionCode: 'IT',
    sensitivity: 'Internal',
    role: 'Owner',
    status: 'Migration In Progress',
    certificationDue: null,
  },
]

export type PendingActionKind =
  | 'ownership'
  | 'access-review'
  | 'certification'
  | 'violation'

export interface PendingAction {
  id: string
  kind: PendingActionKind
  title: string
  count: number
  description: string
  emphasis: 'neutral' | 'warning' | 'risk' | 'governance'
}

export const pendingActions: PendingAction[] = [
  {
    id: 'pa-ownership',
    kind: 'ownership',
    title: 'Secondary ownership approvals',
    count: 3,
    description: 'Awaiting your approval to confirm co-ownership.',
    emphasis: 'neutral',
  },
  {
    id: 'pa-access',
    kind: 'access-review',
    title: 'Access reviews',
    count: 5,
    description: 'Effective access needs your sign-off.',
    emphasis: 'governance',
  },
  {
    id: 'pa-cert',
    kind: 'certification',
    title: 'Certification requests',
    count: 2,
    description: 'Recertification due within 14 days.',
    emphasis: 'warning',
  },
  {
    id: 'pa-violation',
    kind: 'violation',
    title: 'Policy violations',
    count: 1,
    description: 'External sharing breach on Project Cedar.',
    emphasis: 'risk',
  },
]

export interface GovernanceMetric {
  id: string
  label: string
  value: number
  hint: string
  tone: 'neutral' | 'governance' | 'warning' | 'risk'
}

export const governanceMetrics: GovernanceMetric[] = [
  {
    id: 'm-active',
    label: 'Active workspaces',
    value: 248,
    hint: 'Across 6 divisions',
    tone: 'neutral',
  },
  {
    id: 'm-cert',
    label: 'Certifications due',
    value: 17,
    hint: 'Next 30 days',
    tone: 'warning',
  },
  {
    id: 'm-violations',
    label: 'Open violations',
    value: 4,
    hint: '1 high severity',
    tone: 'risk',
  },
  {
    id: 'm-approvals',
    label: 'Pending approvals',
    value: 9,
    hint: 'Awaiting review',
    tone: 'governance',
  },
]

export type ActivityKind =
  | 'created'
  | 'approved'
  | 'reviewed'
  | 'violation'
  | 'migration'
  | 'archived'

export interface ActivityItem {
  id: string
  kind: ActivityKind
  actor: string
  action: string
  target: string
  meta: string
  time: string
}

export const recentActivity: ActivityItem[] = [
  {
    id: 'act-1',
    kind: 'violation',
    actor: 'Policy engine',
    action: 'flagged external sharing on',
    target: 'FA · Project Cedar',
    meta: 'Guest access outside approved domain',
    time: '12 min ago',
  },
  {
    id: 'act-2',
    kind: 'approved',
    actor: 'Amara Okafor',
    action: 'approved secondary ownership for',
    target: 'GA · Project Atlas',
    meta: 'Co-owner: J. Whitfield',
    time: '48 min ago',
  },
  {
    id: 'act-3',
    kind: 'reviewed',
    actor: 'You',
    action: 'completed access review for',
    target: 'IT · Service Operations',
    meta: '32 members · 4 removed',
    time: '2 hours ago',
  },
  {
    id: 'act-4',
    kind: 'created',
    actor: 'Priya Nair',
    action: 'created deal site',
    target: 'GA · Project Orion',
    meta: 'Strictly Confidential · Access group provisioned',
    time: 'Yesterday, 16:20',
  },
  {
    id: 'act-5',
    kind: 'migration',
    actor: 'Migration service',
    action: 'started file share migration to',
    target: 'IT · Legacy File Share Migration',
    meta: '1.4 TB · 82,300 items',
    time: 'Yesterday, 09:05',
  },
  {
    id: 'act-6',
    kind: 'archived',
    actor: 'Retention policy',
    action: 'archived inactive workspace',
    target: 'HR · Recruitment 2023',
    meta: 'No activity for 18 months',
    time: '2 days ago',
  },
]

export interface SuggestedAction {
  id: string
  label: string
}

export const suggestedActions: SuggestedAction[] = [
  { id: 'sa-create', label: 'Create a workspace' },
  { id: 'sa-manage', label: 'Manage a workspace' },
  { id: 'sa-review', label: 'Review access' },
  { id: 'sa-migrate', label: 'Migrate content' },
  { id: 'sa-gadd', label: 'Create a GADD deal site' },
  { id: 'sa-five-arrows', label: 'Create a Five Arrows deal site' },
]

export const currentUser = {
  name: 'Eleanor Vance',
  initials: 'EV',
  division: 'Global Advisory',
  role: 'Workspace Governance Lead',
  email: 'eleanor.vance@contoso.com',
}
