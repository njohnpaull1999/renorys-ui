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
 */

import { useEffect, useState } from 'react'
import { ChevronRight, Loader2, Lock, RefreshCw, User, Users } from 'lucide-react'

import { ApiError, getEffectiveMembers, getGroup } from '@/lib/api/client'
import type { EffectiveMembers, GroupDetail, GroupMember, WorkspaceAccess } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { claimPeople } from '@/components/shared/workspace-access/access-sections'

/** Deepest nesting shown in place; deeper groups say so instead of reading on. */
const MAX_DEPTH = 6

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
}: {
  workspaceId: string
  /** `sitegroup:<id>` or an Entra object ID. */
  groupRef: string
  /** The workspace's access, already read: a Microsoft 365 claim expands into these people (when given). */
  access?: WorkspaceAccess
  /** The path from the group that grants access to this one (the service re-checks it). */
  via?: readonly string[]
  depth?: number
}) {
  const [group, setGroup] = useState<GroupDetail | null>(null)
  const [failed, setFailed] = useState<ReturnType<typeof why> | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setGroup(null)
    setFailed(null)
    getGroup(workspaceId, groupRef, controller.signal, via.length ? via : undefined)
      .then(setGroup)
      .catch((cause) => {
        if (!controller.signal.aborted) setFailed(why(cause))
      })
    return () => controller.abort()
    // `via` is a fresh array on each render of the parent: its contents are what matter.
  }, [workspaceId, groupRef, via.join('|'), attempt])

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

  const nested = group.members.filter((m) => m.kind === 'group' && !m.claim)
  const people = group.members.filter((m) => m.kind === 'user')
  const owners = group.owners ?? []
  return (
    <div className="flex flex-col gap-1 py-1" data-testid="group-tree" data-group={groupRef}>
      <p className="px-3 text-xs text-muted-foreground" data-testid="group-tree-summary">
        {group.source} · {plural(group.members.length, 'direct member')}
        {nested.length > 0 && ` · ${plural(nested.length, 'nested group')}`}
        {owners.length > 0 && ` · group owners (not members): ${owners.map((o) => o.displayName).join(', ')}`}
      </p>
      {group.members.length === 0 ? (
        <p className="px-3 text-xs text-muted-foreground" data-testid="group-tree-empty">
          Nobody is in this group.
        </p>
      ) : (
        <ul className="flex flex-col">
          {group.members.map((m) => (
            <MemberRow
              key={`${m.id}-${m.displayName}`}
              member={m}
              workspaceId={workspaceId}
              access={access}
              via={[...via, groupRef]}
              depth={depth}
            />
          ))}
        </ul>
      )}
      {!groupRef.startsWith('sitegroup:') && (nested.length > 0 || people.length > 0) && (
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
}: {
  member: GroupMember
  workspaceId: string
  access?: WorkspaceAccess
  via: string[]
  depth: number
}) {
  const [open, setOpen] = useState(false)
  const claimed = m.claim && access ? claimPeople(access, m.claim) : []
  const opensGroup = !m.claim && m.kind === 'group' && !!m.groupRef
  const circular = opensGroup && via.includes(m.groupRef!)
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
        <GroupTree workspaceId={workspaceId} groupRef={m.groupRef!} access={access} via={via} depth={depth + 1} />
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

/** Read-only: every user in an Entra group, through its nested groups, asked for only when wanted. */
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
  const [state, setState] = useState<'idle' | 'loading' | EffectiveMembers | { error: string }>('idle')

  async function load() {
    setState('loading')
    try {
      setState(await getEffectiveMembers(workspaceId, groupRef, via.length ? via : undefined))
    } catch (cause) {
      setState({ error: why(cause).text })
    }
  }

  if (state === 'idle' || state === 'loading') {
    return (
      <div className="px-3">
        <Button size="xs" variant="ghost" onClick={load} disabled={state === 'loading'}>
          {state === 'loading' && <Loader2 className="animate-spin" aria-hidden />}
          Show everyone, through nested groups
        </Button>
      </div>
    )
  }
  if ('error' in state) {
    return <p className="px-3 text-xs text-muted-foreground">Not resolved: {state.error}</p>
  }
  return (
    <div className="flex flex-col gap-1 px-3" data-testid="group-tree-everyone">
      <p className="text-xs text-muted-foreground">
        {plural(direct, 'direct person', 'direct people')} · {plural(state.members.length, 'person', 'people')} in all
        {state.truncated && ' (partial: more than could be listed)'}
      </p>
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
    </div>
  )
}
