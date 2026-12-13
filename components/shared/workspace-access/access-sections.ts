/**
 * How a workspace's access is grouped on screen (both themes), from where each grant actually comes
 * from, never from a group's name (Part 6, addendum A).
 *
 * - **RENORYS Business Owners** are a governance responsibility held in RENORYS's own record
 *   (`WorkspaceAccess.businessOwners`). They are listed separately and are not a Microsoft 365
 *   permission: what each holds in Microsoft 365 is shown beside them.
 * - Everything else is the actual Microsoft 365 permission state, read now. While technical ownership
 *   enforcement is off, Microsoft 365 group owners still hold Full Control and are shown as such.
 */

import type { AccessEntry, WorkspaceAccess } from '@/lib/api/types'

/** Native ownership held by a technical ownership identity: the deployment's, not an owner's to change. */
export const isTechnical = (e: AccessEntry) => e.source.startsWith('Technical owner')

/** Site administration (a site collection administrator, or an owner of the library whose administrator
 *  status couldn't be read): technical access, not a library grant and not business ownership
 *  (Part 6, addendum D, R3). */
export const isSiteAdmin = (e: AccessEntry) =>
  e.source === 'Site collection administrator' || e.source === 'Owner of the document library (Full Control)'

export interface AccessSection {
  key: string
  title: string
  /** What the grant means in Microsoft 365, in a line. */
  hint: string
  match: (e: AccessEntry) => boolean
}

export const ACCESS_SECTIONS: AccessSection[] = [
  {
    key: 'm365-owners',
    title: 'Microsoft 365 group owners',
    hint: 'Full Control on the site, through its Owners group',
    match: (e) => e.role === 'Owner' && !isTechnical(e),
  },
  {
    key: 'technical',
    title: 'Technical owners',
    hint: 'Native Microsoft 365 ownership held by the technical ownership identity',
    match: isTechnical,
  },
  {
    key: 'members',
    title: 'Members',
    hint: 'Microsoft 365 group members: Edit, through the site’s Members group',
    match: (e) => e.role === 'Member' && !isTechnical(e),
  },
  {
    key: 'site-admins',
    title: 'Site administrators',
    hint: 'Effective Full Control over the whole site. Technical administration, not business ownership; managed in SharePoint',
    match: isSiteAdmin,
  },
  {
    key: 'site-groups',
    title: 'SharePoint groups',
    hint: 'The site’s own groups at their actual permission level. Select one to see who is in it',
    match: (e) => !e.revocable && !isTechnical(e) && !isSiteAdmin(e),
  },
  {
    key: 'additional',
    title: 'Additional permission groups and direct assignments',
    hint: 'Given directly on the document library',
    match: (e) => e.revocable && (e.role === 'Edit' || e.role === 'Read' || e.role === 'Full control'),
  },
]

export interface BusinessOwnerRow {
  upn: string
  position: 'Primary' | 'Secondary'
  displayName: string
  /** What they actually hold in Microsoft 365 for this workspace, in words. */
  holds: string
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.toLocaleLowerCase() === b.toLocaleLowerCase()

/** RENORYS's Business Owners, each with the Microsoft 365 access they actually hold now. */
export function businessOwnerRows(access: WorkspaceAccess): BusinessOwnerRow[] {
  return (access.businessOwners ?? []).map(({ upn, position }) => {
    const theirs = access.entries.filter((e) => e.principal.kind === 'user' && same(e.principal.email, upn))
    const has = (role: string) => theirs.some((e) => e.role === role && !isTechnical(e))
    const admin = theirs.some((e) => e.source === 'Site collection administrator')
    const holds = has('Owner')
      ? `In Microsoft 365: a group owner (Full Control)${admin ? ' and a site collection administrator' : ''}`
      : admin
        ? 'In Microsoft 365: a site collection administrator (Full Control)'
        : has('Member')
          ? 'In Microsoft 365: a member (Edit)'
          : theirs.length
            ? `In Microsoft 365: ${theirs.map((e) => e.role).join(', ')} on the library`
            : 'In Microsoft 365: no direct access found (may come through a group)'
    return { upn, position, displayName: theirs[0]?.principal.displayName ?? upn, holds }
  })
}

/** People a site group's Microsoft 365 claim stands for: the group's owners, or its members. */
export function claimPeople(access: WorkspaceAccess, claim: 'owners' | 'members'): AccessEntry[] {
  return access.entries.filter((e) =>
    claim === 'owners'
      ? e.role === 'Owner' && e.principal.kind === 'user'
      : e.role === 'Member' && e.principal.kind === 'user',
  )
}
