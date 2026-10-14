/**
 * Site certification and renewal — preview data for the Certifications and
 * Recertify & Renew pages.
 *
 * The *sites* are real: names, URLs, owners and creation dates were read from
 * the CloudAventa tenant's Microsoft 365 groups on 24 Sep 2026. For sites
 * Polaris provisioned, sensitivity and division come from the governed name
 * (`<DIV>-<name>-<INT|CONF>`).
 *
 * Everything else is illustrative: the tenant holds no certification records
 * and no group expiration policy. The older sites (created before Polaris) are
 * shown as onboarded into governance with an assumed sensitivity and division,
 * so the due / overdue states have something real to attach to; the two
 * migration POC sites are left unenrolled. Certification, activity and lease
 * dates are invented. Nothing here is fetched or written; see
 * docs/development-log.md.
 */

import type { Sensitivity } from '@/lib/view-models'

/** Fixed so the preview renders the same on any day. */
export const AS_OF = new Date('2026-09-24T00:00:00Z')

/** POL-005 — certification interval by sensitivity. */
export const CADENCE_DAYS: Record<Sensitivity, number> = {
  'Strictly Confidential': 90,
  Confidential: 180,
  'External Limited': 90,
  Internal: 365,
}

export interface LifecycleSite {
  id: string
  name: string
  url: string
  division: string | null
  sensitivity: Sensitivity | null
  owners: string[]
  created: string
  /** Last completed certification; null if never certified. */
  lastCertified: string | null
  certifiedBy: string | null
  /** Illustrative last content activity. */
  lastActivity: string
  /** Site lease: when the owner must next renew or archive it. */
  leaseEnds: string | null
  /** Who can reach the site and through which group. Real where present. */
  access?: AccessGrant[]
  /** Illustrative only (not a tenant site): never checked against the tenant. */
  sample?: true
}

const host = 'https://cloudaventa.sharepoint.com/sites'

// --- access (real) --------------------------------------------------------
//
// Read from the tenant on 24 Sep 2026: each site's Microsoft 365 group owners
// and members and, for sites Polaris provisioned, its `sg-<site>-Owners` /
// `sg-<site>-Members` access groups. Sharing links and direct SharePoint
// permissions are not included: reading them needs SharePoint permissions this
// preview does not use.

export type AccessRole = 'Owner' | 'Member'

export interface Person {
  upn: string
  name: string
  jobTitle?: string
  guest?: boolean
}

export interface AccessGrant {
  group: string
  source: 'Microsoft 365 group' | 'RENORYS access group'
  role: AccessRole
  members: string[]
}

const CA = 'CloudAventa@CloudAventa.onmicrosoft.com'
const REVATHI = 'revathi.johnpaul@cloudaventa.onmicrosoft.com'
const NITHISH = 'nithish.rajkrish@cloudaventa.onmicrosoft.com'
const MT1 = 'migrationtest1@cloudaventa.onmicrosoft.com'
const MT2 = 'migrationtest2@cloudaventa.onmicrosoft.com'
const MT3 = 'migrationtest3@cloudaventa.onmicrosoft.com'

export const people: Record<string, Person> = {
  [CA]: { upn: CA, name: 'Cloud Aventa', jobTitle: 'Tenant administrator' },
  [REVATHI]: { upn: REVATHI, name: 'Revathi John Paul' },
  [NITHISH]: { upn: NITHISH, name: 'Nithish Raj Krish' },
  [MT1]: { upn: MT1, name: 'Migration Test User 1', jobTitle: 'Financial Analyst' },
  [MT2]: { upn: MT2, name: 'Migration Test User 2', jobTitle: 'HR Specialist' },
  [MT3]: { upn: MT3, name: 'Migration Test User 3', jobTitle: 'Legal Counsel' },
}

function m365(name: string, owners: string[], members: string[]): AccessGrant[] {
  return [
    { group: name, source: 'Microsoft 365 group', role: 'Owner', members: owners },
    { group: name, source: 'Microsoft 365 group', role: 'Member', members },
  ]
}

function polarisGroups(name: string, owners: string[], members: string[]): AccessGrant[] {
  return [
    { group: `sg-${name}-Owners`, source: 'RENORYS access group', role: 'Owner', members: owners },
    { group: `sg-${name}-Members`, source: 'RENORYS access group', role: 'Member', members },
  ]
}

/** POL-003: Confidential and above need a secondary owner. */
export function minimumOwners(site: LifecycleSite) {
  return site.sensitivity === 'Confidential' || site.sensitivity === 'Strictly Confidential' ? 2 : 1
}

export const sites: LifecycleSite[] = [
  {
    id: '9a65e863-e9a1-4f20-8a82-ac7cd4f4d134',
    name: 'IT-test07-CONF',
    url: `${host}/ittest07conf`,
    division: 'IT',
    sensitivity: 'Confidential',
    owners: ['Revathi John Paul', 'Nithish Raj Krish'],
    created: '2026-09-20',
    lastCertified: '2026-09-20',
    certifiedBy: 'Revathi John Paul',
    lastActivity: '2026-09-23',
    leaseEnds: '2027-09-20',
  },
  {
    id: 'ff1b8351-ed74-4b09-ab20-1e4616dc5111',
    name: 'GA-gadddealsitetest01-CONF',
    url: `${host}/gagadddealsitetest01conf`,
    division: 'Global Advisory',
    sensitivity: 'Confidential',
    owners: ['Cloud Aventa', 'Migration Test User 1'],
    created: '2026-09-20',
    lastCertified: '2026-09-20',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2026-09-21',
    leaseEnds: '2026-10-15',
    access: [...m365('GA-gadddealsitetest01-CONF', [CA, MT1], []), ...polarisGroups('GA-gadddealsitetest01-CONF', [CA, MT1], [])],
  },
  {
    id: 'b5a92574-a875-4b67-97fe-f086579a0d47',
    name: 'FIN-test05-INT',
    url: `${host}/fintest05int`,
    division: 'Finance',
    sensitivity: 'Internal',
    owners: ['Revathi John Paul', 'Nithish Raj Krish'],
    created: '2026-09-21',
    lastCertified: '2026-09-21',
    certifiedBy: 'Nithish Raj Krish',
    lastActivity: '2026-09-22',
    leaseEnds: '2027-09-21',
  },
  {
    id: '7400cd08-7c9f-4e11-aaad-16b297bdac01',
    name: 'IT-Polo-INT',
    url: `${host}/itpoloint`,
    division: 'IT',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa', 'Migration Test User 1'],
    created: '2026-09-20',
    lastCertified: '2026-09-20',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2026-09-23',
    leaseEnds: '2027-09-20',
  },
  {
    id: '46f90636-1497-4117-9799-404cb736c747',
    name: 'HR-test10-INT',
    url: `${host}/hrtest10int`,
    division: 'HR',
    sensitivity: 'Internal',
    owners: ['Revathi John Paul', 'Nithish Raj Krish'],
    created: '2026-09-22',
    lastCertified: '2026-09-22',
    certifiedBy: 'Revathi John Paul',
    lastActivity: '2026-09-22',
    leaseEnds: '2027-09-22',
  },
  {
    id: '0fba12bb-53de-4fa1-a93d-cee721702220',
    name: 'WM-test13-INT',
    url: `${host}/wmtest13int`,
    division: 'Wealth Management',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa', 'Revathi John Paul'],
    created: '2026-09-22',
    lastCertified: null,
    certifiedBy: null,
    lastActivity: '2026-09-22',
    leaseEnds: '2026-10-06',
    access: [...m365('WM-test13-INT', [CA, REVATHI], []), ...polarisGroups('WM-test13-INT', [CA, REVATHI], [])],
  },
  {
    id: '944182bd-cada-4702-a653-508184c2eba1',
    name: 'IT-AzureMigrationTarget2246-INT',
    url: `${host}/itazuremigrationtarget2246int`,
    division: 'IT',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa', 'Migration Test User 1'],
    created: '2026-09-22',
    lastCertified: '2026-09-22',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2026-09-24',
    leaseEnds: '2027-09-22',
  },
  {
    id: '267aecfe-be37-46a5-ba66-5414f7b323cb',
    name: 'IT-MigrationTarget2200-INT',
    url: `${host}/itmigrationtarget2200int`,
    division: 'IT',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa', 'Migration Test User 1'],
    created: '2026-09-22',
    lastCertified: '2026-09-22',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2026-09-22',
    leaseEnds: '2026-11-30',
  },
  {
    id: 'cbbe54f8-ec44-4f7f-a19b-34cf0bdc53a8',
    name: 'GA-testteam-INT',
    url: `${host}/gatestteamint`,
    division: 'Global Advisory',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa', 'Migration Test User 1'],
    created: '2026-09-20',
    lastCertified: '2026-09-20',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2026-09-20',
    leaseEnds: '2027-09-20',
  },
  {
    id: '1a5df85c-a3c9-4bb2-88bc-023dc79b3367',
    name: 'Polaris Migration POC Source',
    url: `${host}/polmig-poc-src`,
    division: null,
    sensitivity: null,
    owners: ['Cloud Aventa'],
    created: '2026-09-22',
    lastCertified: null,
    certifiedBy: null,
    lastActivity: '2026-09-23',
    leaseEnds: null,
  },
  {
    id: '5a8923b0-b250-4ee1-a315-b5cbd75e3689',
    name: 'Polaris Migration POC Destination',
    url: `${host}/polmig-poc-dst`,
    division: null,
    sensitivity: null,
    owners: ['Cloud Aventa'],
    created: '2026-09-22',
    lastCertified: null,
    certifiedBy: null,
    lastActivity: '2026-09-23',
    leaseEnds: null,
  },
  {
    id: 'a87432dc-8583-40da-92b2-9f332818404d',
    name: 'ren-it',
    url: `${host}/ren-it`,
    division: 'IT',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa'],
    created: '2024-07-07',
    lastCertified: '2025-09-30',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2026-08-02',
    leaseEnds: null,
    access: m365('ren-it', [CA], [CA, MT1, MT2, MT3, REVATHI, NITHISH]),
  },
  {
    id: '91bd0ad0-6b0a-42f7-85ce-cbaa165825e5',
    name: 'BlobDemo2',
    url: `${host}/BlobDemo2`,
    division: 'IT',
    sensitivity: 'Confidential',
    owners: ['Cloud Aventa'],
    created: '2024-08-27',
    lastCertified: '2026-02-10',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2024-11-14',
    leaseEnds: '2026-09-30',
    access: m365('BlobDemo2', [CA], [CA]),
  },
  {
    id: '9a082f66-043d-45a3-8367-940787a9a05f',
    name: 'SQLMigrationTest',
    url: `${host}/SQLMigrationTest`,
    division: 'Finance',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa'],
    created: '2024-09-15',
    lastCertified: '2025-09-01',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2025-01-08',
    leaseEnds: '2026-09-15',
    access: m365('SQLMigrationTest', [CA], [CA]),
  },
  {
    id: '4894de86-efe7-4e88-b64d-9b20d8b22be7',
    name: 'SoulSip',
    url: `${host}/SoulSip`,
    division: 'Wealth Management',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa'],
    created: '2025-02-12',
    lastCertified: '2025-12-15',
    certifiedBy: 'Cloud Aventa',
    lastActivity: '2026-06-19',
    leaseEnds: null,
  },
  {
    id: '71403696-f113-4b19-8936-22957d81b36d',
    name: 'testsite',
    url: `${host}/testsite`,
    division: 'IT',
    sensitivity: 'Internal',
    owners: ['Cloud Aventa'],
    created: '2025-10-26',
    lastCertified: null,
    certifiedBy: null,
    lastActivity: '2025-12-01',
    leaseEnds: '2026-10-26',
    access: m365('testsite', [CA], [CA]),
  },
  // --- samples (illustrative; every certification state, CloudAventa people) ---
  {
    id: 'sample-01',
    name: 'GA-ProjectHarbour-CONF',
    url: `${host}/gaprojectharbourconf`,
    division: 'Global Advisory',
    sensitivity: 'Confidential',
    owners: ['Charlotte Ashby', 'Rahul Mehta'],
    created: '2026-02-10',
    lastCertified: '2026-08-01',
    certifiedBy: 'Charlotte Ashby',
    lastActivity: '2026-09-22',
    leaseEnds: '2027-02-10',
    sample: true,
  },
  {
    id: 'sample-02',
    name: 'HR-PeoplePolicies-INT',
    url: `${host}/hrpeoplepoliciesint`,
    division: 'Human Resources',
    sensitivity: 'Internal',
    owners: ['Natalie Brooks', 'Samuel Adeyemi'],
    created: '2025-11-04',
    lastCertified: '2026-03-10',
    certifiedBy: 'Natalie Brooks',
    lastActivity: '2026-09-18',
    leaseEnds: '2026-11-04',
    sample: true,
  },
  {
    id: 'sample-03',
    name: 'FIN-AnnualBudget-CONF',
    url: `${host}/finannualbudgetconf`,
    division: 'Finance',
    sensitivity: 'Confidential',
    owners: ['Helen Carter', 'Arjun Patel'],
    created: '2026-01-12',
    lastCertified: '2026-06-15',
    certifiedBy: 'Helen Carter',
    lastActivity: '2026-09-20',
    leaseEnds: '2027-01-12',
    sample: true,
  },
  {
    id: 'sample-04',
    name: 'FA-MeridianDealRoom-SCONF',
    url: `${host}/fameridiandealroomsconf`,
    division: 'Five Arrows',
    sensitivity: 'Strictly Confidential',
    owners: ['Marcus Webb', 'Aisha Rahman'],
    created: '2026-04-02',
    lastCertified: '2026-07-05',
    certifiedBy: 'Marcus Webb',
    lastActivity: '2026-09-23',
    leaseEnds: '2027-04-02',
    sample: true,
  },
  {
    id: 'sample-05',
    name: 'WM-ClientReporting-CONF',
    url: `${host}/wmclientreportingconf`,
    division: 'Wealth Management',
    sensitivity: 'Confidential',
    owners: ['Victoria Lang', 'Omar Haddad'],
    created: '2025-10-06',
    lastCertified: '2026-04-10',
    certifiedBy: 'Victoria Lang',
    lastActivity: '2026-09-12',
    leaseEnds: '2026-10-06',
    sample: true,
  },
  {
    id: 'sample-06',
    name: 'IT-PartnerPortal-EXT',
    url: `${host}/itpartnerportalext`,
    division: 'Information Technology',
    sensitivity: 'External Limited',
    owners: ['Daniel Okoro', 'Mei Chen'],
    created: '2026-04-10',
    lastCertified: '2026-07-10',
    certifiedBy: 'Daniel Okoro',
    lastActivity: '2026-09-19',
    leaseEnds: '2027-04-10',
    sample: true,
  },
  {
    id: 'sample-07',
    name: 'GA-LegacyMandates-CONF',
    url: `${host}/galegacymandatesconf`,
    division: 'Global Advisory',
    sensitivity: 'Confidential',
    owners: ['Rahul Mehta', 'Isabelle Fournier'],
    created: '2025-08-01',
    lastCertified: '2026-02-01',
    certifiedBy: 'Rahul Mehta',
    lastActivity: '2026-05-30',
    leaseEnds: '2026-08-01',
    sample: true,
  },
  {
    id: 'sample-08',
    name: 'COMP-AuditEvidence-SCONF',
    url: `${host}/compauditevidencesconf`,
    division: 'Compliance',
    sensitivity: 'Strictly Confidential',
    owners: ['Fiona MacLeod', 'Yusuf Ali'],
    created: '2026-01-20',
    lastCertified: '2026-05-01',
    certifiedBy: 'Fiona MacLeod',
    lastActivity: '2026-09-02',
    leaseEnds: '2027-01-20',
    sample: true,
  },
  {
    id: 'sample-09',
    name: 'HR-Onboarding-INT',
    url: `${host}/hronboardingint`,
    division: 'Human Resources',
    sensitivity: 'Internal',
    owners: ['Samuel Adeyemi', 'Natalie Brooks'],
    created: '2026-09-01',
    lastCertified: null,
    certifiedBy: null,
    lastActivity: '2026-09-21',
    leaseEnds: '2027-09-01',
    sample: true,
  },
  {
    id: 'sample-10',
    name: 'IT-ServiceDesk-CONF',
    url: `${host}/itservicedeskconf`,
    division: 'Information Technology',
    sensitivity: 'Confidential',
    owners: ['Tomasz Nowak', 'Daniel Okoro'],
    created: '2026-08-25',
    lastCertified: null,
    certifiedBy: null,
    lastActivity: '2026-09-23',
    leaseEnds: '2027-08-25',
    sample: true,
  },
  {
    id: 'sample-11',
    name: 'Marketing Events',
    url: `${host}/marketingevents`,
    division: null,
    sensitivity: null,
    owners: ['Sophie Brennan'],
    created: '2024-05-14',
    lastCertified: null,
    certifiedBy: null,
    lastActivity: '2026-03-02',
    leaseEnds: null,
    sample: true,
  },
  {
    id: 'sample-12',
    name: 'Old Projects Archive',
    url: `${host}/oldprojectsarchive`,
    division: null,
    sensitivity: null,
    owners: ['Kwame Mensah'],
    created: '2023-11-20',
    lastCertified: null,
    certifiedBy: null,
    lastActivity: '2025-12-11',
    leaseEnds: null,
    sample: true,
  },
]

// --- derived state --------------------------------------------------------

export type CertificationState =
  | 'Certified'
  | 'Due soon'
  | 'Overdue'
  | 'Not certified'
  | 'Not enrolled'

const DAY = 86_400_000
/** Certifications this close to expiry are flagged as due. */
export const DUE_SOON_DAYS = 30

function parse(date: string) {
  return new Date(`${date}T00:00:00Z`)
}

export function daysBetween(from: Date, to: Date) {
  return Math.round((to.getTime() - from.getTime()) / DAY)
}

export function formatDate(date: string | Date) {
  const d = typeof date === 'string' ? parse(date) : date
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export interface CertificationView {
  site: LifecycleSite
  state: CertificationState
  cadenceDays: number | null
  certifiedUntil: Date | null
  /** Days until the certification lapses; negative once overdue. */
  daysLeft: number | null
  /** Share of the certification period still remaining, 0–1. */
  remaining: number | null
}

export function certification(site: LifecycleSite): CertificationView {
  if (!site.sensitivity) {
    return { site, state: 'Not enrolled', cadenceDays: null, certifiedUntil: null, daysLeft: null, remaining: null }
  }
  const cadenceDays = CADENCE_DAYS[site.sensitivity]
  if (!site.lastCertified) {
    return { site, state: 'Not certified', cadenceDays, certifiedUntil: null, daysLeft: null, remaining: null }
  }
  const certifiedUntil = new Date(parse(site.lastCertified).getTime() + cadenceDays * DAY)
  const daysLeft = daysBetween(AS_OF, certifiedUntil)
  const state: CertificationState =
    daysLeft < 0 ? 'Overdue' : daysLeft <= DUE_SOON_DAYS ? 'Due soon' : 'Certified'
  return {
    site,
    state,
    cadenceDays,
    certifiedUntil,
    daysLeft,
    remaining: Math.max(0, Math.min(1, daysLeft / cadenceDays)),
  }
}

export type RenewalState = 'Renewal due' | 'Lease expired' | 'Inactive' | 'Healthy' | 'No lease'

/** Sites with no content activity for this long are proposed for archive. */
export const INACTIVE_DAYS = 180
export const RENEWAL_WINDOW_DAYS = 30

export interface RenewalView {
  site: LifecycleSite
  state: RenewalState
  leaseDaysLeft: number | null
  inactiveDays: number
}

export function renewal(site: LifecycleSite): RenewalView {
  const inactiveDays = daysBetween(parse(site.lastActivity), AS_OF)
  const leaseDaysLeft = site.leaseEnds ? daysBetween(AS_OF, parse(site.leaseEnds)) : null
  let state: RenewalState
  if (leaseDaysLeft !== null && leaseDaysLeft < 0) state = 'Lease expired'
  else if (leaseDaysLeft !== null && leaseDaysLeft <= RENEWAL_WINDOW_DAYS) state = 'Renewal due'
  else if (inactiveDays >= INACTIVE_DAYS) state = 'Inactive'
  else if (leaseDaysLeft === null) state = 'No lease'
  else state = 'Healthy'
  return { site, state, leaseDaysLeft, inactiveDays }
}

// --- campaigns (illustrative) ---------------------------------------------

export interface Campaign {
  id: string
  name: string
  scope: string
  reviewers: string
  starts: string
  ends: string
  siteIds: string[]
  completed: number
  status: 'Active' | 'Scheduled' | 'Closed'
}

export const campaigns: Campaign[] = [
  {
    id: 'camp-2026-q3-conf',
    name: 'Q3 2026 — Confidential sites',
    scope: 'Sensitivity: Confidential',
    reviewers: 'Primary + secondary owner',
    starts: '2026-09-01',
    ends: '2026-10-15',
    siteIds: ['9a65e863-e9a1-4f20-8a82-ac7cd4f4d134', 'ff1b8351-ed74-4b09-ab20-1e4616dc5111'],
    completed: 1,
    status: 'Active',
  },
  {
    id: 'camp-2026-annual-int',
    name: 'Annual 2026 — Internal sites',
    scope: 'Sensitivity: Internal',
    reviewers: 'Primary owner',
    starts: '2026-09-15',
    ends: '2026-11-30',
    siteIds: [
      'b5a92574-a875-4b67-97fe-f086579a0d47',
      '7400cd08-7c9f-4e11-aaad-16b297bdac01',
      '46f90636-1497-4117-9799-404cb736c747',
      '0fba12bb-53de-4fa1-a93d-cee721702220',
      '944182bd-cada-4702-a653-508184c2eba1',
      '267aecfe-be37-46a5-ba66-5414f7b323cb',
      'cbbe54f8-ec44-4f7f-a19b-34cf0bdc53a8',
    ],
    completed: 4,
    status: 'Active',
  },
  {
    id: 'camp-2026-legacy',
    name: 'Legacy site onboarding',
    scope: 'Sites created outside RENORYS',
    reviewers: 'IT governance team',
    starts: '2026-10-01',
    ends: '2026-12-31',
    siteIds: [
      'a87432dc-8583-40da-92b2-9f332818404d',
      '91bd0ad0-6b0a-42f7-85ce-cbaa165825e5',
      '9a082f66-043d-45a3-8367-940787a9a05f',
      '4894de86-efe7-4e88-b64d-9b20d8b22be7',
      '71403696-f113-4b19-8936-22957d81b36d',
    ],
    completed: 0,
    status: 'Scheduled',
  },
]
