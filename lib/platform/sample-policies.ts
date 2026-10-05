/**
 * SAMPLE DATA for the Policies & Compliance proof of concept.
 *
 * Nothing here comes from a tenant or the governance service: there is no
 * policy engine, scanner or scope discovery yet. These records exist so the
 * Policies UI can be designed and reviewed. Every screen that shows them says
 * "Sample data". Replace with API calls when the policy service exists.
 *
 * The model keeps the generic parts generic: a Policy points at a ScopeGroup
 * (which sites) and has Rules (what to check). Nothing GA/RBN/WM-specific is
 * hard-coded outside these sample records.
 */

export type PolicyStatus = 'Active' | 'Monitor' | 'Draft'
export type RemediationMode = 'report' | 'owner-review' | 'auto-direct'

/** How a scope picks sites. Only `siteNamePrefix` is used by the sample. */
export type ScopeCriterion =
  | { kind: 'siteNamePrefix'; value: string }
  | { kind: 'siteUrlPattern'; value: string }
  | { kind: 'division'; value: string }
  | { kind: 'department'; value: string }
  | { kind: 'template'; value: string }
  | { kind: 'selectedSites'; siteIds: string[] }
  | { kind: 'managedAttribute'; name: string; value: string }

export type LockState = 'ReadOnly' | 'NoAccess'

export interface ScopeGroup {
  id: string
  name: string
  include: ScopeCriterion[]
  /** Sites in these SharePoint lock states are left out. */
  excludeLocked: LockState[]
  description: string
}

/** Where a person's access to a site comes from. */
export type AccessSource =
  | { kind: 'direct' }
  | { kind: 'sharepointGroup'; group: string }
  | { kind: 'm365Group'; group: string }
  | { kind: 'entraGroup'; group: string; nested?: string[] }

export interface Policy {
  id: string
  name: string
  scope: string
  rule: string
  openViolations: number
  autoFix: boolean
  status: PolicyStatus
}

export type ViolationStatus = 'Open' | 'Review required' | 'Remediation pending' | 'Resolved' | 'Exception'

export interface Violation {
  id: string
  type: 'Information Barrier breach'
  policy: string
  user: string
  restrictedDivision: string
  workspace: string
  permission: 'Owner' | 'Member' | 'Visitor'
  source: AccessSource
  detectedAt: string
  status: ViolationStatus
}

export const SAMPLE_SCOPE_GROUPS: ScopeGroup[] = [
  {
    id: 'sg-ga',
    name: 'GA SharePoint Sites',
    include: [{ kind: 'siteNamePrefix', value: 'GA-' }],
    excludeLocked: ['ReadOnly', 'NoAccess'],
    description: 'Global Advisory sites, by name. Locked sites are excluded.',
  },
  {
    id: 'sg-managed',
    name: 'Managed sites',
    include: [{ kind: 'managedAttribute', name: 'Governed by', value: 'RenOrisX' }],
    excludeLocked: ['NoAccess'],
    description: 'Every site provisioned by RenOrisX.',
  },
  {
    id: 'sg-external',
    name: 'External sites',
    include: [{ kind: 'template', value: 'External Collaboration' }],
    excludeLocked: [],
    description: 'Sites shared with named external parties.',
  },
]

export const SAMPLE_POLICIES: Policy[] = [
  { id: 'p-ga-ib', name: 'GA Information Barrier', scope: 'GA Sites', rule: 'RBN / WM membership', openViolations: 2, autoFix: false, status: 'Active' },
  { id: 'p-ext', name: 'External Sharing', scope: 'Internal Sites', rule: 'External users', openViolations: 0, autoFix: false, status: 'Active' },
  { id: 'p-owners', name: 'Workspace Owners', scope: 'Managed Sites', rule: 'Minimum 2 owners', openViolations: 0, autoFix: false, status: 'Active' },
  { id: 'p-unique', name: 'Unique Permissions', scope: 'Managed Sites', rule: 'Unique permissions', openViolations: 0, autoFix: false, status: 'Monitor' },
  { id: 'p-stale', name: 'Stale Workspaces', scope: 'All Managed Sites', rule: 'No activity (90 days)', openViolations: 0, autoFix: false, status: 'Active' },
  { id: 'p-gdpr', name: 'GDPR Content', scope: 'Selected Sites', rule: 'Sensitive information', openViolations: 0, autoFix: false, status: 'Monitor' },
]

export const SAMPLE_VIOLATIONS: Violation[] = [
  {
    id: 'v-1',
    type: 'Information Barrier breach',
    policy: 'GA Information Barrier',
    user: 'John Smith',
    restrictedDivision: 'RBN',
    workspace: 'GA-Project-Apollo',
    permission: 'Member',
    source: { kind: 'entraGroup', group: 'RBN-All' },
    detectedAt: '2026-10-04T08:15:00Z',
    status: 'Review required',
  },
  {
    id: 'v-2',
    type: 'Information Barrier breach',
    policy: 'GA Information Barrier',
    user: 'Jane Smith',
    restrictedDivision: 'WM',
    workspace: 'GA-Project-Apollo',
    permission: 'Member',
    source: { kind: 'direct' },
    detectedAt: '2026-10-04T08:15:00Z',
    status: 'Review required',
  },
]

export function describeSource(source: AccessSource): string {
  switch (source.kind) {
    case 'direct':
      return 'Direct site membership'
    case 'sharepointGroup':
      return `${source.group} SharePoint group`
    case 'm365Group':
      return `${source.group} Microsoft 365 group`
    case 'entraGroup':
      return `${source.group} Entra group${source.nested?.length ? ` (via ${source.nested.join(' → ')})` : ''}`
  }
}

/** Group-derived access is never removed automatically: the group is reviewed instead. */
export const isInherited = (source: AccessSource) => source.kind !== 'direct'
