'use client'

/**
 * A group's membership, shown in place under its row (Part 6, addendum A, section 4), in both themes.
 *
 * - Read on demand: nothing is read until a group is expanded, and each nested group only when it is
 *   expanded in turn. The same service as the group dialog answers (`getGroup`, which re-checks the
 *   path from the group that grants access on every call), so there is no second permission engine.
 * - Direct members are listed as such. A site group's own Microsoft 365 group claim expands into the
 *   people it stands for (the group's owners, or its members), from the access already read. A nested
 *   Entra group expands into its own members. "Everyone, through nested groups" is a read-only count
 *   and list, asked for only when wanted.
 * - Empty, inaccessible, unresolved and partial results say so in words.
 * - Changing members (Add, Remove, Contact) stays in "Manage members", with its existing rules and
 *   protections; nothing here changes anything.
 * - Part 6, addendum C: large groups are searched and paged on the server (`memberTotal`), and a
 *   security group's owners are shown apart from its members, with the existing Contact action
 *   (`GroupOwners`). Owning a group is not being in it, and neither is access by itself.
 * - Members view simplification (13 Dec): where the panel passes `onOpenGroup`, an Entra group inside a
 *   SharePoint group (security, dynamic or nested) opens the existing group dialog, with its Owners and
 *   Members tabs, at its path; nothing about who may change it is decided here.
 */

/** Open an Entra group in the group dialog: its ref, its name and the path from the granting group. */
export type OpenGroup = (ref: string, name: string, via: string[]) => void

/** The panel's own actions (its existing Revoke menu) for a person shown through the Microsoft 365 claim. */
export type ClaimActions = (entry: AccessEntry) => ReactNode

import { useEffect, useState, type ReactNode } from 'react'
import { ChevronRight, Loader2, Lock, RefreshCw, Search, User, Users } from 'lucide-react'

import { ApiError, getEffectiveMembers, getGroup } from '@/lib/api/client'
import type { AccessEntry, EffectiveMembers, GroupDetail, GroupMember, WorkspaceAccess } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { claimPeople } from '@/components/shared/workspace-access/access-sections'
import { GroupOwners } from '@/components/shared/group-owners'

/** Deepest nesting shown in place; deeper groups say so instead of reading on. */
const MAX_DEPTH = 6

/** Members read per page; a bigger group is searched and paged on the server. */
const MEMBER_PAGE = 100
/** Show the search box from this many direct members. */
const SEARCH_FROM = 15

function why(cause: unknown): { text: string; kind: 'inaccessible' | 'unresolved' } {
  if (cause instanceof ApiError && (cause.status === 403 || cause.status === 404)) {
    return { text: cause.message || 'This group’s members can’t be shown to you.', kind: 'inaccessible' }
  }
  return {
    text: cause instanceof ApiError ? cause.message : 'Microsoft 365 couldn’t be read just now.',
    kind: 'unresolved',
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function GroupTree({
  workspaceId,
  groupRef,
  access,
  via = [],
  depth = 0,
  onOpenGroup,
  claimActions,
  level,
  ownersOpen = false,
  fresh = false,
}: {
  /** Read Microsoft 365 now, not the API's short display cache: after Refresh. */
  fresh?: boolean
  /** The permission level the group grants (its SharePoint group's), shown on AD groups inside it. */
  level?: string
  /** Show a security group's owners open, not behind the toggle: the unique-permissions sheet, which has no
   *  group dialog with an Owners tab (UAT, 27 Dec). */
  ownersOpen?: boolean
  workspaceId: string
  /** `sitegroup:<id>` or an Entra object ID. */
  groupRef: string
  /** The workspace's access, already read: a Microsoft 365 claim expands into these people (when given). */
  access?: WorkspaceAccess
  /** The path from the group that grants access to this one (the service re-checks it). */
  via?: readonly string[]
  depth?: number
  /** Given: an Entra group member opens the group dialog instead of expanding here. */
  onOpenGroup?: OpenGroup
  claimActions?: ClaimActions
}) {
  const [group, setGroup] = useState<GroupDetail | null>(null)
  const [failed, setFailed] = useState<ReturnType<typeof why> | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const [offset, setOffset] = useState(0)
  const [paging, setPaging] = useState(false)
  const [showOwners, setShowOwners] = useState(ownersOpen)

  // Another group in the same place: start again.
  useEffect(() => {
    setGroup(null)
    setQuery('')
    setQ('')
    setOffset(0)
  }, [groupRef])

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(query.trim())
      setOffset(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const controller = new AbortController()
    setFailed(null)
    setPaging(true)
    getGroup(workspaceId, groupRef, controller.signal, via.length ? via : undefined, fresh || undefined, {
      q: q || undefined,
      offset,
      limit: MEMBER_PAGE,
    })
      .then(setGroup)
      .catch((cause) => {
        if (!controller.signal.aborted) setFailed(why(cause))
      })
      .finally(() => {
        if (!controller.signal.aborted) setPaging(false)
      })
    return () => controller.abort()
    // `via` is a fresh array on each render of the parent: its contents are what matter.
  }, [workspaceId, groupRef, via.join('|'), attempt, q, offset])

  if (failed) {
    return (
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs text-muted-foreground" data-testid="group-tree-state">
        <Lock className="size-3.5 shrink-0" aria-hidden />
        <span>
          {failed.kind === 'inaccessible' ? 'Not shown: ' : 'Not resolved: '}
          {failed.text}
        </span>
        {failed.kind === 'unresolved' && (
          <Button size="xs" variant="ghost" onClick={() => setAttempt((n) => n + 1)}>
            <RefreshCw aria-hidden />
            Try again
          </Button>
        )}
      </div>
    )
  }
  if (!group) {
    return (
      <div className="flex flex-col gap-1.5 px-3 py-2" aria-busy="true" data-testid="group-tree-loading">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-1/3" />
      </div>
    )
  }

  // One row per person: someone who is both a direct member and in through the Microsoft 365 group's
  // claim is listed once, with both sources (UAT, 19 Dec).
  const viaClaim = new Set(
    access
      ? group.members
          .filter((m) => m.claim)
          .flatMap((m) => claimPeople(access, m.claim!).map((e) => (e.principal.email ?? '').toLowerCase()))
          .filter(Boolean)
      : [],
  )
  const directEmails = new Set(
    group.members.filter((m) => m.kind === 'user' && !m.claim && m.email).map((m) => m.email!.toLowerCase()),
  )
  const nested = group.members.filter((m) => m.kind === 'group' && !m.claim)
  const people = group.members.filter((m) => m.kind === 'user')
  const owners = group.owners ?? []
  const total = group.memberTotal ?? group.members.length
  const searchable = Boolean(q) || total >= SEARCH_FROM
  const directory = !groupRef.startsWith('sitegroup:')
  return (
    <div className="flex flex-col gap-1 py-1" data-testid="group-tree" data-group={groupRef}>
      <p className="px-3 text-xs text-muted-foreground" data-testid="group-tree-summary">
        {group.source} · {q ? `${plural(total, 'direct member')} matching` : plural(total, 'direct member')}
        {nested.length > 0 && ` · ${plural(nested.length, 'nested group')}`}
      </p>
      {directory && (owners.length > 0 || group.ownersStatus) && (
        <div className="px-3">
          <Button
            size="xs"
            variant="ghost"
            aria-expanded={showOwners}
            onClick={() => setShowOwners((v) => !v)}
            data-testid="group-tree-owners-toggle"
          >
            <ChevronRight className={cn('transition-transform', showOwners && 'rotate-90')} aria-hidden />
            {owners.length > 0 ? `Group owners · ${owners.length}` : 'Group owners'}
            <span className="text-muted-foreground">(own the group; not members)</span>
          </Button>
          {showOwners && (
            <div className="py-1" data-testid="group-tree-owners">
              <GroupOwners group={group} />
            </div>
          )}
        </div>
      )}
      {searchable && (
        <div className="relative mx-3 max-w-xs">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search members"
            aria-label={`Search members of ${group.displayName}`}
            className="h-7 pl-7 text-xs"
          />
        </div>
      )}
      {group.members.length === 0 ? (
        <p className="px-3 text-xs text-muted-foreground" data-testid="group-tree-empty">
          {q ? 'No member matches.' : 'Nobody is in this group.'}
        </p>
      ) : (
        <ul className="flex flex-col">
          {group.members
            .filter((m) => !(m.kind === 'user' && !m.claim && m.email && viaClaim.has(m.email.toLowerCase())))
            .map((m) => (
            <MemberRow
              key={`${m.id}-${m.displayName}`}
              alsoDirect={directEmails}
              member={m}
              workspaceId={workspaceId}
              access={access}
              via={[...via, groupRef]}
              depth={depth}
              onOpenGroup={onOpenGroup}
              claimActions={claimActions}
              level={level}
            />
          ))}
        </ul>
      )}
      {total > MEMBER_PAGE && (
        <div className="flex items-center gap-2 px-3 text-xs text-muted-foreground" data-testid="group-tree-pager">
          <span>
            {offset + 1}–{offset + group.members.length} of {total}
          </span>
          <Button size="xs" variant="ghost" disabled={offset === 0 || paging} onClick={() => setOffset(Math.max(0, offset - MEMBER_PAGE))}>
            Previous
          </Button>
          <Button size="xs" variant="ghost" disabled={offset + MEMBER_PAGE >= total || paging} onClick={() => setOffset(offset + MEMBER_PAGE)}>
            Next
          </Button>
        </div>
      )}
      {directory && (nested.length > 0 || people.length > 0) && (
        <Everyone workspaceId={workspaceId} groupRef={groupRef} via={via} direct={people.length} />
      )}
    </div>
  )
}

function MemberRow({
  member: m,
  workspaceId,
  access,
  via,
  depth,
  onOpenGroup,
  claimActions,
  alsoDirect,
  level,
}: {
  level?: string
  /** People who are also direct members of this group: their claim row says so. */
  alsoDirect?: ReadonlySet<string>
  member: GroupMember
  workspaceId: string
  access?: WorkspaceAccess
  via: string[]
  depth: number
  onOpenGroup?: OpenGroup
  claimActions?: ClaimActions
}) {
  const [open, setOpen] = useState(false)
  const claimed = m.claim && access ? claimPeople(access, m.claim) : []
  // The Microsoft 365 group's owners or members claim, where the people it stands for are known: no
  // separate "Owners" / "Members" heading to open, just the people, each saying how they're here
  // (the redundant headings removed; every person still shown).
  if (m.claim && access) {
    const via = m.claim === 'owners' ? 'Microsoft 365 group owner' : 'Microsoft 365 group member'
    const pad = { paddingLeft: `${0.75 + depth * 1.25}rem` }
    if (claimed.length === 0) {
      return (
        <li className="px-3 py-1.5 text-xs text-muted-foreground" style={pad} data-testid="group-tree-claim">
          {m.claim === 'owners' ? 'Microsoft 365 group owners' : 'Microsoft 365 group members'}: nobody, as read from
          Microsoft 365.
        </li>
      )
    }
    return (
      <>
        {claimed.map((e) => (
          <li
            key={`${m.claim}-${e.principal.id}`}
            className="flex items-center gap-2 px-3 py-1.5 text-sm"
            style={pad}
            data-testid="group-tree-claim"
            data-claim={m.claim}
          >
            <span className="size-3.5 shrink-0" aria-hidden />
            <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-foreground">{e.principal.displayName}</span>
              <span className="truncate text-xs text-muted-foreground">{e.principal.email}</span>
            </span>
            <Badge variant="secondary" className="ml-auto shrink-0">
              Via {via}s
            </Badge>
            {alsoDirect?.has((e.principal.email ?? '').toLowerCase()) && (
              <Badge variant="outline" className="shrink-0" title="Also added to this group directly">
                Direct
              </Badge>
            )}
            {m.locked && (
              <span className="flex shrink-0 items-center" title={m.locked} aria-label={`Protected: ${m.locked}`}>
                <Lock className="size-3.5 text-muted-foreground" aria-hidden />
              </span>
            )}
            {claimActions?.(e)}
          </li>
        ))}
      </>
    )
  }
  const opensGroup = !m.claim && m.kind === 'group' && !!m.groupRef
  const circular = opensGroup && via.includes(m.groupRef!)
  if (opensGroup && !circular && onOpenGroup) {
    // An Entra group: its Owners and Members tabs, in the existing dialog, at this path.
    return (
      <li className="flex flex-col" data-testid="group-tree-member">
        <div className="flex items-center gap-2 rounded-md px-3 py-1.5 hover:bg-muted/40" style={{ paddingLeft: `${0.75 + depth * 1.25}rem` }}>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            aria-label={`Open ${m.displayName}: owners and members`}
            onClick={() => onOpenGroup(m.groupRef!, m.displayName, via)}
            data-testid="group-tree-open-group"
          >
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <Users className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <Name m={m} label={m.groupType ?? 'Group'} />
          </button>
          {level && (
            <Badge variant="secondary" className="shrink-0" title="The permission level this group's members have here">
              {level}
            </Badge>
          )}
          <Badge variant="outline" className="shrink-0">Direct</Badge>
          {m.locked && (
            <span className="flex shrink-0 items-center" title={m.locked} aria-label={`Protected: ${m.locked}`}>
              <Lock className="size-3.5 text-muted-foreground" aria-hidden />
            </span>
          )}
        </div>
      </li>
    )
  }
  const expandable = (!!m.claim && !!access) || (opensGroup && !circular && depth + 1 < MAX_DEPTH)
  const label = m.claim
    ? m.claim === 'owners'
      ? 'Microsoft 365 group owners'
      : 'Microsoft 365 group members'
    : m.kind === 'group'
      ? m.groupType ?? 'Group'
      : null

  return (
    <li className="flex flex-col" data-testid="group-tree-member">
      <div
        className={cn('flex items-center gap-2 rounded-md px-3 py-1.5', expandable && 'hover:bg-muted/40')}
        style={{ paddingLeft: `${0.75 + depth * 1.25}rem` }}
      >
        {expandable ? (
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronRight className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')} aria-hidden />
            <Users className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <Name m={m} label={label} />
          </button>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="size-3.5 shrink-0" aria-hidden />
            {m.kind === 'group' ? (
              <Users className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <Name m={m} label={label} />
          </span>
        )}
        <Badge variant="outline" className="shrink-0">Direct</Badge>
        {m.locked && (
          <span className="flex shrink-0 items-center" title={m.locked} aria-label={`Protected: ${m.locked}`}>
            <Lock className="size-3.5 text-muted-foreground" aria-hidden />
          </span>
        )}
      </div>
      {circular && (
        <p className="text-xs text-muted-foreground" style={{ paddingLeft: `${2.5 + depth * 1.25}rem` }}>
          Contains a group already shown above; not repeated.
        </p>
      )}
      {opensGroup && !circular && depth + 1 >= MAX_DEPTH && (
        <p className="text-xs text-muted-foreground" style={{ paddingLeft: `${2.5 + depth * 1.25}rem` }}>
          Nested more deeply than shown here: use Manage members to follow it.
        </p>
      )}
      {open && m.claim && (
        <ul className="flex flex-col" data-testid="group-tree-claim">
          {claimed.length === 0 ? (
            <li className="text-xs text-muted-foreground" style={{ paddingLeft: `${2.5 + (depth + 1) * 1.25}rem` }}>
              Nobody, as read from Microsoft 365.
            </li>
          ) : (
            claimed.map((e) => (
              <li
                key={e.principal.id}
                className="flex items-center gap-2 py-1 text-sm"
                style={{ paddingLeft: `${2.5 + (depth + 1) * 1.25}rem` }}
              >
                <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate text-foreground">{e.principal.displayName}</span>
                <span className="truncate text-xs text-muted-foreground">{e.principal.email}</span>
                <Badge variant="secondary" className="shrink-0">Through this group</Badge>
              </li>
            ))
          )}
        </ul>
      )}
      {open && opensGroup && !circular && (
        <GroupTree
          workspaceId={workspaceId}
          groupRef={m.groupRef!}
          access={access}
          via={via}
          depth={depth + 1}
          onOpenGroup={onOpenGroup}
          claimActions={claimActions}
          level={level}
        />
      )}
    </li>
  )
}

function Name({ m, label }: { m: GroupMember; label: string | null }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex items-center gap-1.5 truncate text-sm text-foreground">
        {m.displayName}
        {m.guest && <Badge variant="outline">Guest</Badge>}
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {[m.email, label, m.memberCount != null ? plural(m.memberCount, 'direct member') : null]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </span>
  )
}

/** Read-only: every user in an Entra group, through its nested groups, asked for only when wanted.
 *  Searched and paged on the server for a big group (addendum C). */
function Everyone({
  workspaceId,
  groupRef,
  via,
  direct,
}: {
  workspaceId: string
  groupRef: string
  via: readonly string[]
  direct: number
}) {
  const [wanted, setWanted] = useState(false)
  const [state, setState] = useState<'loading' | EffectiveMembers | { error: string } | null>(null)
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(query.trim())
      setOffset(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!wanted) return
    const controller = new AbortController()
    setState((prev) => (prev && prev !== 'loading' && !('error' in prev) ? prev : 'loading'))
    getEffectiveMembers(workspaceId, groupRef, via.length ? via : undefined, controller.signal, {
      q: q || undefined,
      offset,
      limit: MEMBER_PAGE,
    })
      .then(setState)
      .catch((cause) => {
        if (!controller.signal.aborted) setState({ error: why(cause).text })
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, workspaceId, groupRef, via.join('|'), q, offset])

  if (!wanted || state === null || state === 'loading') {
    return (
      <div className="px-3">
        <Button size="xs" variant="ghost" onClick={() => setWanted(true)} disabled={wanted}>
          {wanted && <Loader2 className="animate-spin" aria-hidden />}
          Show everyone, through nested groups
        </Button>
      </div>
    )
  }
  if ('error' in state) {
    return <p className="px-3 text-xs text-muted-foreground">Not resolved: {state.error}</p>
  }
  const total = state.memberTotal ?? state.members.length
  return (
    <div className="flex flex-col gap-1 px-3" data-testid="group-tree-everyone">
      <p className="text-xs text-muted-foreground">
        {plural(direct, 'direct person', 'direct people')} · {plural(total, 'person', 'people')}{' '}
        {q ? 'matching' : 'in all'}
        {state.truncated && ' (partial: more than could be listed)'}
      </p>
      {(q || total >= SEARCH_FROM) && (
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search everyone"
            aria-label="Search everyone through nested groups"
            className="h-7 pl-7 text-xs"
          />
        </div>
      )}
      <ul className="flex flex-col">
        {state.members.map((m) => (
          <li key={m.id} className="flex items-center gap-2 py-0.5 text-sm">
            <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate text-foreground">{m.displayName}</span>
            <span className="truncate text-xs text-muted-foreground">{m.email}</span>
            {m.guest && <Badge variant="outline">Guest</Badge>}
          </li>
        ))}
      </ul>
      {total > MEMBER_PAGE && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            {offset + 1}–{offset + state.members.length} of {total}
          </span>
          <Button size="xs" variant="ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - MEMBER_PAGE))}>
            Previous
          </Button>
          <Button size="xs" variant="ghost" disabled={offset + MEMBER_PAGE >= total} onClick={() => setOffset(offset + MEMBER_PAGE)}>
            Next
          </Button>
        </div>
      )}
    </div>
  )
}
