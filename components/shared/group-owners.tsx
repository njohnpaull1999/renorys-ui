'use client'

/**
 * The Owners tab of the group dialog: who owns an Entra group, so a site owner
 * can contact them about membership. Read-only. Owning the SharePoint site
 * grants nothing over the group, and nothing here changes it.
 */

import { Bot, Info, Mail, ShieldAlert } from 'lucide-react'

import type { GroupDetail, GroupOwner } from '@/lib/api/types'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'

/** Why the list is empty, when it is. */
const EMPTY: Record<string, { title: string; body: string; warn?: boolean }> = {
  none: {
    title: 'No owners assigned',
    body: 'This group has no owners in Microsoft Entra ID. An Entra ID administrator manages its membership.',
  },
  'not-exposed': {
    title: 'Owner information unavailable',
    body: 'This group is managed outside Microsoft Entra ID (on-premises Active Directory or Exchange), so its owners aren’t listed here. Ask your IT team who manages it.',
  },
  forbidden: {
    title: 'Owners couldn’t be shown',
    body: 'RENORYS doesn’t have permission to read this group’s owners. Ask your IT team who manages it.',
    warn: true,
  },
  unavailable: {
    title: 'Owners couldn’t be loaded',
    body: 'Microsoft 365 didn’t answer just now. Try again in a moment.',
    warn: true,
  },
}

export const ownerCount = (group: GroupDetail) => group.owners?.length ?? 0

/** Whether this group has an Owners tab (Entra groups from an API that reports owners). */
export const hasOwners = (group: GroupDetail) => group.ownersStatus != null

const address = (o: GroupOwner) => o.email ?? o.upn

function OwnerRow({ owner, me, groupName }: { owner: GroupOwner; me: boolean; groupName: string }) {
  const app = owner.kind !== 'user'
  const mail = app ? null : owner.email
  const subject = encodeURIComponent(`Membership of ${groupName}`)
  return (
    <li className="flex items-center gap-3 px-3 py-2" data-testid="group-owner">
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-muted text-xs font-semibold text-primary"
      >
        {app ? <Bot className="size-4" /> : initials(owner.displayName)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
          {owner.displayName}
          {me && <Badge variant="secondary">You are an owner</Badge>}
          {app && <Badge variant="outline">App</Badge>}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {app ? 'An application owns this group' : (address(owner) ?? 'No email address')}
        </span>
      </span>
      {mail && !me && (
        <a
          href={`mailto:${mail}?subject=${subject}`}
          className={buttonVariants({ size: 'sm', variant: 'outline' })}
          aria-label={`Email ${owner.displayName}`}
          data-testid="group-owner-contact"
        >
          <Mail aria-hidden />
          Contact
        </a>
      )}
    </li>
  )
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase()
}

export function GroupOwners({ group }: { group: GroupDetail }) {
  const owners = group.owners ?? []
  const empty = owners.length === 0 ? EMPTY[group.ownersStatus ?? 'none'] ?? EMPTY.none : null

  return (
    <section className="flex flex-col gap-2" data-testid="group-owners">
      {owners.length > 0 && !group.callerIsOwner && (
        <p
          className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground"
          data-testid="group-not-owner"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          You do not own this security group. Please contact one of the group owners to request membership changes.
        </p>
      )}
      {empty && (
        <div
          className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm"
          data-testid="group-owners-empty"
          data-status={group.ownersStatus ?? 'none'}
        >
          {empty.warn ? (
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          ) : (
            <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <span className="flex flex-col gap-0.5">
            <span className="font-medium text-foreground">{empty.title}</span>
            <span className="text-muted-foreground">{empty.body}</span>
          </span>
        </div>
      )}
      {owners.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {owners.map((o) => (
            <OwnerRow key={o.id} owner={o} me={o.isCaller === true} groupName={group.displayName} />
          ))}
        </ul>
      )}
    </section>
  )
}
