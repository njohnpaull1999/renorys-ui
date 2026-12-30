/**
 * How a workspace's access is grouped on screen (both themes), from where each grant actually comes
 * from, never from a group's name (Part 6, addendum A).
 *
 * - **RENORYS Business Owners** are a governance responsibility held in RENORYS's own record
 *   (`WorkspaceAccess.businessOwners`). They are listed separately and are not a Microsoft 365
 *   permission: what each holds in Microsoft 365 is shown beside them.
 * - Everything else is the actual Microsoft 365 permission state, read now. While technical ownership
 *   enforcement is off, Microsoft 365 group owners still hold Full Control and are shown as such.
 * - Native ownership is read from where a grant comes from (`source`), never from `role`: under
 *   Controlled Ownership the API counts a Business Owner who is a Microsoft 365 member as an Owner for
 *   the minimum-owner rules, but in Microsoft 365 they are a member (Edit) and are shown as one
 *   (UAT, 28 Dec: IT-ProjectMercury-EXT showed its Business Owners as group owners).
 */

import type { AccessEntry, WorkspaceAccess } from '@/lib/api/types'

/** Native ownership held by a technical ownership identity: the deployment's, not an owner's to change. */
export const isTechnical = (e: AccessEntry) => e.source.startsWith('Technical owner')

/** Where Microsoft 365 holds the person: its group's owners or its members (`AccessSource`). */
const M365_OWNERS = 'Microsoft 365 group owners'
const M365_MEMBERS = 'Microsoft 365 group members'
/** A native Microsoft 365 group owner (Full Control); a technical owner keeps the role it was read with. */
const nativeOwner = (e: AccessEntry) => e.source === M365_OWNERS || (isTechnical(e) && e.role === 'Owner')
/** A Microsoft 365 group member, whatever role the governance rules count them as. */
const nativeMember = (e: AccessEntry) => e.source === M365_MEMBERS || (isTechnical(e) && e.role === 'Member')

export interface AccessSection {
  key: string
  title: string
  /** What the grant means in Microsoft 365, in a line. */
  hint: string
  match: (e: AccessEntry) => boolean
}

/**
 * The sections under the Business Owners (Members view simplification, 13 Dec): only the site's
 * SharePoint groups and what is given directly on the library. Microsoft 365 group owners and members
 * are not listed again on their own: they appear inside the SharePoint group their group's claim sits
 * in. Site collection administrators and other technical administration aren't returned to this view
 * at all; administrators see them in Administration (the API enforces it).
 */
export const ACCESS_SECTIONS: AccessSection[] = [
  {
    key: 'site-groups',
    title: 'SharePoint groups',
    hint: 'The site’s own groups at their actual permission level. Select one to see who is in it',
    match: (e) => e.source === 'SharePoint site group',
  },
  {
    key: 'additional',
    title: 'Additional permission groups and direct assignments',
    hint: 'Given directly on the document library',
    match: (e) => e.source === 'Document library permission' || e.source === 'Owner of the document library (Full Control)',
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
    const holds = theirs.some((e) => e.source === M365_OWNERS)
      ? 'In Microsoft 365: a group owner (Full Control)'
      : theirs.some((e) => e.source === M365_MEMBERS)
          ? 'In Microsoft 365: a member (Edit)'
          : theirs.length
            ? `In Microsoft 365: ${theirs.map((e) => e.role).join(', ')} on the library`
            : 'In Microsoft 365: no direct access found (may come through a group)'
    return { upn, position, displayName: theirs[0]?.principal.displayName ?? upn, holds }
  })
}

/** People a site group's Microsoft 365 claim stands for: the group's owners, or its members. */
export function claimPeople(access: WorkspaceAccess, claim: 'owners' | 'members'): AccessEntry[] {
  return access.entries.filter(
    (e) => e.principal.kind === 'user' && (claim === 'owners' ? nativeOwner(e) : nativeMember(e)),
  )
}

/** Who already has the workspace as an owner, for the add box of its SharePoint groups. */
export interface SiteOwners {
  /** IDs and emails of people with owner access: no need to add them again. */
  withAccess: ReadonlySet<string>
  /** Emails of registered Business Owners, who may have no Microsoft 365 access yet. */
  registered: ReadonlySet<string>
}

/** From the access the page has already read. The API counts a Business Owner who is a Microsoft 365 member as an Owner. */
export function siteOwners(access: WorkspaceAccess): SiteOwners {
  return {
    withAccess: new Set(
      access.entries
        .filter((e) => e.role === 'Owner' && e.principal.kind === 'user')
        .flatMap((e) => [e.principal.id, ...(e.principal.email ? [e.principal.email.toLowerCase()] : [])]),
    ),
    registered: new Set((access.businessOwners ?? []).map((o) => o.upn.toLowerCase())),
  }
}
