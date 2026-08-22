export interface FlowOption {
  label: string
  reply: string
  patch: Record<string, string>
}

export interface FlowStep {
  assistant: string
  kind: 'options' | 'text'
  options?: FlowOption[]
  placeholder?: string
  field?: string
  replyPrefix?: string
}

export interface FlowSlot {
  key: string
  label: string
}

export interface FlowScript {
  intent: string
  title: string
  opener: string
  steps: FlowStep[]
  slots: FlowSlot[]
  policyChecks: string[]
  provisioningSteps: string[]
  successTitle: string
  successBody: string
  primaryCta: string
}

const createScript: FlowScript = {
  intent: 'create',
  title: 'Create a workspace',
  opener:
    "I'll guide you through provisioning a governed workspace. Everything is checked against your organisation's Microsoft 365 policies as we go.",
  steps: [
    {
      assistant: 'What type of workspace are you setting up?',
      kind: 'options',
      options: [
        {
          label: 'GADD deal site',
          reply: 'A GADD deal site.',
          patch: {
            type: 'GADD Deal Site',
            division: 'Global Advisory (GA)',
            template: 'GADD Deal Site v4',
          },
        },
        {
          label: 'Five Arrows deal site',
          reply: 'A Five Arrows deal site.',
          patch: {
            type: 'Five Arrows Deal Site',
            division: 'Five Arrows (FA)',
            template: 'Five Arrows Deal Site v2',
          },
        },
        {
          label: 'Microsoft Team',
          reply: 'A Microsoft Team.',
          patch: {
            type: 'Microsoft Team',
            division: 'Global Advisory (GA)',
            template: 'Collaboration Team v3',
          },
        },
        {
          label: 'SharePoint site',
          reply: 'A SharePoint site.',
          patch: {
            type: 'SharePoint Site',
            division: 'Global Advisory (GA)',
            template: 'Document Hub v3',
          },
        },
      ],
    },
    {
      assistant:
        'What should the workspace be called? I\u2019ll reserve the URL and access group automatically.',
      kind: 'text',
      field: 'name',
      placeholder: 'e.g. Project Northwind',
      replyPrefix: 'Call it ',
    },
    {
      assistant:
        'What is the sensitivity classification? This drives the label, encryption and sharing controls.',
      kind: 'options',
      options: [
        {
          label: 'Internal',
          reply: 'Internal.',
          patch: { sensitivity: 'Internal', label: 'Internal — no encryption' },
        },
        {
          label: 'Confidential',
          reply: 'Confidential.',
          patch: {
            sensitivity: 'Confidential',
            label: 'Confidential — encrypted, watermark',
          },
        },
        {
          label: 'Strictly Confidential',
          reply: 'Strictly Confidential.',
          patch: {
            sensitivity: 'Strictly Confidential',
            label: 'Strictly Confidential — encrypted, no download',
          },
        },
      ],
    },
    {
      assistant:
        'Governance requires two owners. Who should be the secondary owner alongside you?',
      kind: 'options',
      options: [
        {
          label: 'Amara Okafor',
          reply: 'Amara Okafor.',
          patch: { owners: 'Eleanor Vance, Amara Okafor' },
        },
        {
          label: 'James Whitfield',
          reply: 'James Whitfield.',
          patch: { owners: 'Eleanor Vance, James Whitfield' },
        },
        {
          label: 'Priya Nair',
          reply: 'Priya Nair.',
          patch: { owners: 'Eleanor Vance, Priya Nair' },
        },
      ],
    },
    {
      assistant:
        'Will external guests need access? For deal sites this requires a named approver.',
      kind: 'options',
      options: [
        {
          label: 'No external access',
          reply: 'No external guests.',
          patch: { external: 'Disabled — internal only' },
        },
        {
          label: 'Approved partners only',
          reply: 'Approved partner domains only.',
          patch: { external: 'Approved domains · owner-approved' },
        },
      ],
    },
  ],
  slots: [
    { key: 'type', label: 'Workspace type' },
    { key: 'name', label: 'Name' },
    { key: 'division', label: 'Division' },
    { key: 'sensitivity', label: 'Sensitivity' },
    { key: 'label', label: 'Applied label' },
    { key: 'owners', label: 'Owners' },
    { key: 'external', label: 'External sharing' },
    { key: 'template', label: 'Template' },
  ],
  policyChecks: [
    'Two named owners assigned',
    'Sensitivity label applied to container',
    'Access group provisioned and scoped',
    'Retention policy inherited from division',
    'External sharing within approved boundary',
  ],
  provisioningSteps: [
    'Reserving URL and creating container',
    'Applying sensitivity label and encryption',
    'Provisioning access group and owners',
    'Binding retention and audit policies',
  ],
  successTitle: 'Workspace provisioned',
  successBody:
    'The workspace is live and fully governed. Owners have been notified and the first certification is scheduled.',
  primaryCta: 'Provision workspace',
}

const manageScript: FlowScript = {
  intent: 'manage',
  title: 'Manage a workspace',
  opener:
    'Tell me which workspace you want to manage and what needs to change. I\u2019ll stage the changes and check them against policy before anything is applied.',
  steps: [
    {
      assistant: 'Which workspace would you like to manage?',
      kind: 'options',
      options: [
        {
          label: 'GA · Project Atlas',
          reply: 'Project Atlas.',
          patch: { name: 'Project Atlas', division: 'Global Advisory (GA)' },
        },
        {
          label: 'IT · Service Operations',
          reply: 'Service Operations.',
          patch: {
            name: 'Service Operations',
            division: 'Information Technology (IT)',
          },
        },
        {
          label: 'FA · Project Cedar',
          reply: 'Project Cedar.',
          patch: { name: 'Project Cedar', division: 'Five Arrows (FA)' },
        },
      ],
    },
    {
      assistant: 'What would you like to change?',
      kind: 'options',
      options: [
        {
          label: 'Add a member',
          reply: 'Add a member.',
          patch: { change: 'Add member', detail: 'Grant access to 1 user' },
        },
        {
          label: 'Change sensitivity',
          reply: 'Change the sensitivity label.',
          patch: {
            change: 'Reclassify',
            detail: 'Update sensitivity label',
          },
        },
        {
          label: 'Transfer ownership',
          reply: 'Transfer ownership.',
          patch: { change: 'Transfer ownership', detail: 'Reassign primary owner' },
        },
      ],
    },
    {
      assistant:
        'Who is the change for? I\u2019ll record it for the audit trail.',
      kind: 'options',
      options: [
        {
          label: 'James Whitfield',
          reply: 'James Whitfield.',
          patch: { target: 'James Whitfield' },
        },
        {
          label: 'Amara Okafor',
          reply: 'Amara Okafor.',
          patch: { target: 'Amara Okafor' },
        },
      ],
    },
  ],
  slots: [
    { key: 'name', label: 'Workspace' },
    { key: 'division', label: 'Division' },
    { key: 'change', label: 'Requested change' },
    { key: 'detail', label: 'Detail' },
    { key: 'target', label: 'Applies to' },
  ],
  policyChecks: [
    'Change is within owner authority',
    'Segregation-of-duties respected',
    'Audit record created',
  ],
  provisioningSteps: [
    'Validating against workspace policy',
    'Staging change',
    'Writing audit record',
  ],
  successTitle: 'Change applied',
  successBody:
    'The change has been applied and logged to the audit trail. Affected members have been notified.',
  primaryCta: 'Apply change',
}

const reviewScript: FlowScript = {
  intent: 'review',
  title: 'Review access',
  opener:
    'I\u2019ll walk you through an access review. Select the workspace and I\u2019ll surface the effective access, guests and stale permissions for your decision.',
  steps: [
    {
      assistant: 'Which workspace should we review?',
      kind: 'options',
      options: [
        {
          label: 'GA · Project Orion',
          reply: 'Project Orion.',
          patch: {
            name: 'Project Orion',
            sensitivity: 'Strictly Confidential',
          },
        },
        {
          label: 'IT · Service Operations',
          reply: 'Service Operations.',
          patch: { name: 'Service Operations', sensitivity: 'Internal' },
        },
      ],
    },
    {
      assistant:
        'I found 32 members, 3 external guests and 4 accounts with no activity in 90 days. How should we handle the stale accounts?',
      kind: 'options',
      options: [
        {
          label: 'Remove stale accounts',
          reply: 'Remove the 4 stale accounts.',
          patch: {
            decision: 'Remove 4 stale accounts',
            outcome: '28 members retained',
          },
        },
        {
          label: 'Keep, flag for owner',
          reply: 'Keep them but flag for the owner.',
          patch: {
            decision: 'Retain, flag to owner',
            outcome: '32 members retained',
          },
        },
      ],
    },
    {
      assistant: 'How should the 3 external guests be handled?',
      kind: 'options',
      options: [
        {
          label: 'Recertify all guests',
          reply: 'Recertify all guests.',
          patch: { guests: '3 guests recertified' },
        },
        {
          label: 'Revoke guest access',
          reply: 'Revoke all guest access.',
          patch: { guests: '3 guests revoked' },
        },
      ],
    },
  ],
  slots: [
    { key: 'name', label: 'Workspace' },
    { key: 'sensitivity', label: 'Sensitivity' },
    { key: 'decision', label: 'Stale accounts' },
    { key: 'guests', label: 'External guests' },
    { key: 'outcome', label: 'Outcome' },
  ],
  policyChecks: [
    'Reviewer identity verified',
    'Decisions recorded per member',
    'Certification timestamp updated',
  ],
  provisioningSteps: [
    'Applying access decisions',
    'Updating group membership',
    'Recording certification',
  ],
  successTitle: 'Access review certified',
  successBody:
    'Access decisions have been applied and the workspace is certified for the next review cycle.',
  primaryCta: 'Certify review',
}

const migrateScript: FlowScript = {
  intent: 'migrate',
  title: 'Migrate content',
  opener:
    'I\u2019ll set up a governed migration. Tell me the source and destination and I\u2019ll estimate scope and apply the right controls on arrival.',
  steps: [
    {
      assistant: 'What is the source of the content?',
      kind: 'options',
      options: [
        {
          label: 'On-prem file share',
          reply: 'An on-prem file share.',
          patch: { source: 'On-prem file share (\\\\corp\\legal)' },
        },
        {
          label: 'Legacy SharePoint 2016',
          reply: 'Legacy SharePoint 2016.',
          patch: { source: 'SharePoint Server 2016 site' },
        },
      ],
    },
    {
      assistant: 'Where should it land?',
      kind: 'options',
      options: [
        {
          label: 'New governed SharePoint site',
          reply: 'A new governed SharePoint site.',
          patch: { destination: 'New governed SharePoint site' },
        },
        {
          label: 'Existing Team',
          reply: 'An existing Microsoft Team.',
          patch: { destination: 'IT · Service Operations' },
        },
      ],
    },
    {
      assistant:
        'I estimate 1.4 TB across 82,300 items. What classification should be applied on arrival?',
      kind: 'options',
      options: [
        {
          label: 'Confidential',
          reply: 'Confidential.',
          patch: {
            classification: 'Confidential',
            scope: '1.4 TB · 82,300 items',
          },
        },
        {
          label: 'Internal',
          reply: 'Internal.',
          patch: { classification: 'Internal', scope: '1.4 TB · 82,300 items' },
        },
      ],
    },
  ],
  slots: [
    { key: 'source', label: 'Source' },
    { key: 'destination', label: 'Destination' },
    { key: 'scope', label: 'Estimated scope' },
    { key: 'classification', label: 'Classification on arrival' },
  ],
  policyChecks: [
    'Destination is a governed container',
    'Sensitivity applied on arrival',
    'Permissions remapped to access group',
    'Migration audit log enabled',
  ],
  provisioningSteps: [
    'Scanning source and estimating scope',
    'Preparing destination container',
    'Transferring and classifying content',
    'Remapping permissions',
  ],
  successTitle: 'Migration scheduled',
  successBody:
    'The migration is queued and will run in the next window. You\u2019ll be notified as batches complete.',
  primaryCta: 'Schedule migration',
}

export const flowScripts: Record<string, FlowScript> = {
  create: createScript,
  manage: manageScript,
  review: reviewScript,
  migrate: migrateScript,
}

const keywordMap: { keywords: string[]; intent: string }[] = [
  { keywords: ['create', 'new', 'set up', 'provision', 'deal site'], intent: 'create' },
  { keywords: ['manage', 'change', 'edit', 'transfer', 'add member'], intent: 'manage' },
  { keywords: ['review', 'access', 'certif', 'recertif'], intent: 'review' },
  { keywords: ['migrat', 'move', 'file share', 'import'], intent: 'migrate' },
]

export function resolveIntent(input: string): string {
  const lower = input.toLowerCase()
  for (const { keywords, intent } of keywordMap) {
    if (keywords.some((k) => lower.includes(k))) return intent
  }
  return 'create'
}
