'use client'

/**
 * Who is in a group that grants access to a workspace, and editing it.
 *
 * - SharePoint groups (`sitegroup:<id>`) belong to this site: its owners edit
 *   them. The workspace's own Microsoft 365 group appears inside them as a
 *   claim and is locked, since removing it would cut off every owner or
 *   member at once.
 * - Entra groups are tenant-wide. They're editable only where the service
 *   allows it (the caller owns the group, or it's this workspace's own
 *   `sg-…` group), because adding someone would give them everything the
 *   group can reach. Otherwise the dialog shows the members and says who
 *   manages them.
 *
 * Nested Entra groups open in place: the dialog keeps a path (breadcrumb)
 * from the group that grants access, and the service re-checks that path on
 * every call. Each level lists direct members only; "View all effective
 * members" is a read-only view through every nested group. Adding and
 * removing apply to the group being viewed, never to a parent.
 *
 * Changes apply straight away and are audited.
 *
 * Reading: the dialog opens at once with a skeleton. A group read in the last
 * minute is shown from this session's cache, and the API may reuse its own
 * read for up to about 30 s; the dialog says when Microsoft 365 was read, and
 * Refresh reads it now. Two opens of one group at once share one request.
 */

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react'

import { ApiError, addGroupMember, getEffectiveMembers, getGroup, removeGroupMember } from '@/lib/api/client'
import type { GroupApi } from '@/lib/api/ai-governance'
import type { DirectoryPrincipal, EffectiveMembers, GroupDetail, GroupMember } from '@/lib/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { GroupOwners, hasOwners, ownerCount } from '@/components/shared/group-owners'
import { useEnhancedGroupView } from '@/components/shared/group-name-button'
import { PrincipalIcon, PrincipalPicker } from '@/components/workspace/principal-picker'
import { displayText } from '@/lib/branding'

/** The service refuses paths deeper than this. */
const MAX_DEPTH = 10
/** How long a loaded group is reused within the session before it's fetched again. */
const CACHE_MS = 60_000
/** Rows shown per list before "Show all", so a very large group stays quick to open. */
const PAGE = 200

/** Shows this many effective members at most; beyond that, the Entra admin center lists them. */
const EFFECTIVE_CAP = 2000
/** The group's member list in the Microsoft Entra admin center (the viewer's own Entra role decides what they can do there). */
const entraMembersUrl = (groupId: string) =>
  `https://entra.microsoft.com/#view/Microsoft_AAD_IAM/GroupDetailsMenuBlade/~/Members/groupId/${encodeURIComponent(groupId)}`

/** One level of the path: a group, and the groups it was reached through. */
type Level = { ref: string; name: string; via: string[] }

/** Session cache of loaded groups, keyed by workspace and path. */
const cache = new Map<string, { group: GroupDetail; at: number }>()
const keyOf = (workspaceId: string, level: Level) => [workspaceId, ...level.via, level.ref].join('>')
const cached = (key: string | null) => {
  const hit = key ? cache.get(key) : undefined
  return hit && Date.now() - hit.at < CACHE_MS ? hit.group : null
}
/** The last read of a group, however old: what stays on screen while a fresh read is made. Without
 *  it, a group open for over a minute (picking someone to add) fell back to "Loading members…" with
 *  nothing reloading it (UAT, 13 Dec). */
const shown = (key: string | null) => (key ? cache.get(key)?.group ?? null : null)
/** Reads under way, so opening one group twice at once makes one request. */
const inflight = new Map<string, Promise<GroupDetail>>()
function load(key: string, read: () => Promise<GroupDetail>) {
  let pending = inflight.get(key)
  if (!pending) {
    pending = read().finally(() => inflight.delete(key))
    inflight.set(key, pending)
  }
  return pending
}

/** When Microsoft 365 was read ("14:05:32"), or null from an API that doesn't say. */
function retrievedTime(at: string | null | undefined) {
  const when = at ? new Date(at) : null
  return when && !Number.isNaN(when.getTime())
    ? when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null
}

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The workspace's group API, in the shape the dialog uses (agents pass their own). */
function workspaceGroupApi(workspaceId: string): GroupApi {
  return {
    scope: workspaceId,
    get: (ref, signal, via, refresh) => getGroup(workspaceId, ref, signal, via, refresh),
    effective: (ref, via, signal) => getEffectiveMembers(workspaceId, ref, via, signal),
    add: (ref, principalId, kind, signal, via) => addGroupMember(workspaceId, ref, principalId, kind, signal, via),
    remove: (ref, memberId, signal, via) => removeGroupMember(workspaceId, ref, memberId, signal, via),
  }
}

export function GroupMembersDialog({
  workspaceId = '',
  api: apiProp,
  groupRef,
  fallbackName,
  via: rootVia,
  onOpenChange,
  onChanged,
}: {
  /** The workspace whose group this is; or pass `api` for another scope (an agent's audience). */
  workspaceId?: string
  api?: GroupApi
  /** Open when set: `sitegroup:<id>` or an Entra object ID. */
  groupRef: string | null
  fallbackName?: string
  /** For a nested group: the path of group IDs from the group that grants access down to its parent
   *  (the service re-checks it). Opened from a SharePoint group's members, for instance. */
  via?: readonly string[]
  onOpenChange: (open: boolean) => void
  /** Called after a member is added or removed, so the page can re-read what it shows. */
  onChanged?: () => void
}) {
  const api = useMemo(() => apiProp ?? workspaceGroupApi(workspaceId), [apiProp, workspaceId])
  const scope = api.scope
  const rootLevel = (ref: string | null): Level[] =>
    ref ? [{ ref, name: fallbackName ?? 'Group', via: [...(rootVia ?? [])] }] : []
  const rootKey = groupRef ? [...(rootVia ?? []), groupRef].join('>') : null
  const [root, setRoot] = useState(rootKey)
  const [stack, setStack] = useState<Level[]>(() => rootLevel(groupRef))
  const level = stack.at(-1) ?? null
  const key = level ? keyOf(scope, level) : null

  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const [attempt, setAttempt] = useState(0)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [selected, setSelected] = useState<DirectoryPrincipal | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  /** Entra groups open on Members, as before; Owners says who to contact. */
  const [tab, setTab] = useState<'owners' | 'members'>('members')
  const [effective, setEffective] = useState<{ key: string; data?: EffectiveMembers; error?: string } | null>(
    null,
  )
  /** Refresh and "retrieved at" (the "Enhanced group view" setting). */
  const enhanced = useEnhancedGroupView()
  const [refreshing, setRefreshing] = useState(false)
  /** A Refresh that failed: what's shown is from the earlier read, and says so. */
  const [refreshError, setRefreshError] = useState<{ key: string; message: string } | null>(null)
  /** Lists showing every row rather than the first PAGE. */
  const [showAll, setShowAll] = useState<ReadonlySet<string>>(new Set())
  // A different group was opened: start a new path, on its Members tab.
  if (root !== rootKey) {
    setRoot(rootKey)
    setStack(rootLevel(groupRef))
    setTab('members')
    setShowAll(new Set())
  }

  const group = shown(key)
  const loadError = failure?.key === key ? failure.message : null
  const staleError = refreshError?.key === key ? refreshError.message : null
  const showEffective = effective?.key === key

  // Load the level being viewed, unless the session already has it. The read is
  // shared and left to finish if the dialog closes, so reopening finds it cached.
  useEffect(() => {
    // Read when there is nothing fresh; whatever was read before stays shown meanwhile.
    if (!key || !level || cached(key)) return
    let live = true
    load(key, () => api.get(level.ref, undefined, level.via))
      .then((g) => {
        cache.set(key, { group: g, at: Date.now() })
        if (live) rerender()
      })
      .catch((cause) => {
        if (live) setFailure({ key, message: message(cause, 'Could not load this group.') })
      })
    return () => {
      live = false
    }
  }, [api, key, level, attempt])

  /** Read Microsoft 365 now (owners and members), bypassing this session's and the API's caches. */
  const refresh = async () => {
    // One read at a time; never while a change is being made (its own answer is the fresh group).
    if (!level || !key || refreshing || busy !== null) return
    setRefreshing(true)
    setRefreshError(null)
    try {
      const g = await api.get(level.ref, undefined, level.via, true)
      cache.set(key, { group: g, at: Date.now() })
      setEffective(null)
    } catch (cause) {
      setRefreshError({ key, message: message(cause, 'Could not refresh this group.') })
    } finally {
      setRefreshing(false)
    }
  }

  /** This group only (owners and members), read from Microsoft 365 now: no workspace or directory scan. */
  const refreshButton = group ? (
    <Button
      size="icon-sm"
      variant="ghost"
      onClick={refresh}
      disabled={refreshing || busy !== null}
      aria-busy={refreshing}
      aria-label={`Refresh ${group.displayName} owners and members`}
      title="Refresh owners and members from Microsoft 365"
      data-testid="group-refresh"
    >
      <RefreshCw className={refreshing ? 'animate-spin' : undefined} aria-hidden />
    </Button>
  ) : null

  // Each level keeps its scroll position, so going back lands where you were.
  const listRef = useRef<HTMLDivElement>(null)
  const scrolls = useRef(new Map<string, number>())
  const loaded = group !== null
  useLayoutEffect(() => {
    if (key && loaded && listRef.current) listRef.current.scrollTop = scrolls.current.get(key) ?? 0
  }, [key, loaded])

  const resetLevelState = () => {
    setSelected(null)
    setConfirming(null)
    setActionError(null)
    setTab('members')
    setShowAll(new Set())
  }

  const open = (member: GroupMember) => {
    if (!level || !member.groupRef) return
    if (key && listRef.current) scrolls.current.set(key, listRef.current.scrollTop)
    resetLevelState()
    setStack((s) => [...s, { ref: member.groupRef!, name: member.displayName, via: [...level.via, level.ref] }])
  }

  const backTo = (index: number) => {
    resetLevelState()
    setStack((s) => s.slice(0, index + 1))
  }

  const retry = () => {
    if (key) cache.delete(key)
    setFailure(null)
    setAttempt((a) => a + 1)
  }

  /** After a change: this level is fresh; parents' counts and effective views are stale. */
  const changed = useCallback(
    (g: GroupDetail) => {
      if (!key) return
      for (const k of cache.keys()) if (k.startsWith(`${scope}>`)) cache.delete(k)
      cache.set(key, { group: g, at: Date.now() })
      setEffective(null)
      setRefreshError(null)
      rerender()
      onChanged?.()
    },
    [scope, key, onChanged],
  )

  const existing = useMemo(
    () =>
      new Set(
        (group?.members ?? []).flatMap((m) => [m.id, ...(m.email ? [m.email.toLowerCase()] : [])]),
      ),
    [group],
  )

  const add = useCallback(async () => {
    if (!level || !selected) return
    setBusy('add')
    setActionError(null)
    try {
      changed(await api.add(level.ref, selected.id, selected.kind, undefined, level.via))
      setSelected(null)
    } catch (cause) {
      setActionError(message(cause, `Could not add ${selected.displayName}.`))
    } finally {
      setBusy(null)
    }
  }, [api, level, selected, changed])

  const remove = useCallback(
    async (member: GroupMember) => {
      if (!level) return
      setBusy(member.id)
      setActionError(null)
      try {
        changed(await api.remove(level.ref, member.id, undefined, level.via))
      } catch (cause) {
        setActionError(message(cause, `Could not remove ${member.displayName}.`))
      } finally {
        setBusy(null)
        setConfirming(null)
      }
    },
    [api, level, changed],
  )

  const toggleEffective = () => {
    if (!level || !key) return
    if (showEffective) {
      setEffective(null)
      return
    }
    setEffective({ key })
    api.effective(level.ref, level.via)
      .then((data) => setEffective((e) => (e?.key === key ? { key, data } : e)))
      .catch((cause) =>
        setEffective((e) =>
          e?.key === key ? { key, error: message(cause, 'Could not load the effective members.') } : e,
        ),
      )
  }

  const people = group?.members.filter((m) => m.kind === 'user') ?? []
  const groups = group?.members.filter((m) => m.kind === 'group') ?? []
  const nested = stack.length > 1
  const inPath = new Set(stack.map((l) => l.ref.toLowerCase()))
  const crumbName = (l: Level) => shown(keyOf(scope, l))?.displayName ?? l.name

  const listId = (name: string) => `${key}:${name}`
  const visible = <T,>(items: T[], name: string) => (showAll.has(listId(name)) ? items : items.slice(0, PAGE))
  const showAllButton = (count: number, name: string) =>
    count > PAGE && !showAll.has(listId(name)) ? (
      <Button
        size="sm"
        variant="ghost"
        className="self-start"
        onClick={() => setShowAll((s) => new Set(s).add(listId(name)))}
        data-testid="group-show-all"
      >
        Show all {count.toLocaleString()} ({(count - PAGE).toLocaleString()} more)
      </Button>
    ) : null
  const retrieved = retrievedTime(group?.retrievedAt)

  const row = (m: GroupMember) => {
    const isGroup = m.kind === 'group'
    const loop = isGroup && !!m.groupRef && inPath.has(m.groupRef.toLowerCase())
    const tooDeep = stack.length > MAX_DEPTH
    const openable = isGroup && !!m.groupRef && !loop && !tooDeep
    const detail = isGroup
      ? [
          m.groupType,
          m.memberCount != null ? plural(m.memberCount, 'direct member') : null,
          loop ? 'Already open above (membership loop)' : null,
          tooDeep && !loop ? `Nested more than ${MAX_DEPTH} deep` : null,
          m.locked,
        ]
          .filter(Boolean)
          .join(' · ')
      : (m.locked ?? m.email ?? '')
    const label = (
      <>
        <PrincipalIcon kind={m.kind} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
            {m.displayName}
            {m.guest && <Badge variant="outline">Guest</Badge>}
          </span>
          <span className="truncate text-xs text-muted-foreground">{detail}</span>
        </span>
      </>
    )
    return (
      <li key={m.id} className="flex items-center gap-2 px-3 py-2" data-testid="group-member">
        {openable ? (
          <button
            type="button"
            onClick={() => open(m)}
            className="-my-1 -ml-1.5 flex min-w-0 flex-1 items-center gap-3 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {label}
          </button>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-3">{label}</span>
        )}
        {group?.editable &&
          (m.locked ? (
            <Lock className="size-4 shrink-0 text-muted-foreground" aria-label={m.locked} />
          ) : confirming === m.id ? (
            <span className="flex items-center gap-1">
              <Button
                size="sm"
                variant="destructive"
                disabled={busy !== null}
                onClick={() => remove(m)}
                data-testid="group-member-confirm-remove"
              >
                {busy === m.id && <Loader2 className="animate-spin" aria-hidden />}
                Remove
              </Button>
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirming(null)}>
                Cancel
              </Button>
            </span>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null}
              aria-label={`Remove ${m.displayName} from ${group.displayName}`}
              onClick={() => setConfirming(m.id)}
            >
              <UserMinus aria-hidden />
              Remove
            </Button>
          ))}
        {openable && (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`Open ${m.displayName}`}
            title={`Open ${m.displayName}`}
            onClick={() => open(m)}
            data-testid="group-open"
          >
            <ChevronRight aria-hidden />
          </Button>
        )}
      </li>
    )
  }

  /** The direct members, add and remove, and the effective view: the dialog as it was before owners. */
  const membersView = (
    <>
      {group && !group.editable && group.reason && (
        <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          {displayText(group.reason)}
        </p>
      )}

      {group?.editable && !showEffective && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <PrincipalPicker
            value={selected}
            onChange={(p) => {
              setSelected(p)
              setActionError(null)
            }}
            existing={existing}
            existingLabel="In group"
            kinds={group.accepts}
            placeholder={group.accepts.includes('group') ? 'Add a person or group…' : 'Add a person…'}
            label={`Person or group to add to ${group.displayName}`}
          />
          <Button size="sm" onClick={add} disabled={!selected || busy !== null}>
            {busy === 'add' ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
            Add
          </Button>
        </div>
      )}

      <div ref={listRef} className="-mx-1 flex max-h-[50dvh] min-h-0 flex-col gap-3 overflow-y-auto px-1">
        {!group && !loadError && <Skeleton className="h-32 w-full" />}

        {group && showEffective && (
          <section className="flex flex-col gap-1.5" data-testid="group-effective">
            <h4 className="text-xs font-medium text-muted-foreground">
              Everyone with access through {group.displayName}, including nested groups (read-only)
              {effective?.data && ` · ${effective.data.members.length}${effective.data.truncated ? '+' : ''}`}
            </h4>
            {!effective?.data && !effective?.error && <Skeleton className="h-24 w-full" />}
            {effective?.error && <p className="text-sm text-destructive">{effective.error}</p>}
            {effective?.data?.truncated && (
              <p
                className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground"
                data-testid="group-effective-truncated"
              >
                <span>
                  More than {EFFECTIVE_CAP.toLocaleString()} people have access through this group, so only the first{' '}
                  {EFFECTIVE_CAP.toLocaleString()} are shown here.
                </span>
                <a
                  href={entraMembersUrl(group.ref)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
                  data-testid="group-entra-link"
                >
                  View the full list in Microsoft Entra
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
                <span className="text-xs">
                  Opens the Entra admin center in a new tab; what you can see or change there depends on your Entra role.
                </span>
              </p>
            )}
            {effective?.data && effective.data.members.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">Nobody, even through nested groups.</p>
            )}
            {effective?.data && effective.data.members.length > 0 && (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {visible(effective.data.members, 'effective').map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-3 py-2">
                    <PrincipalIcon kind={m.kind} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
                        {m.displayName}
                        {m.guest && <Badge variant="outline">Guest</Badge>}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{m.email ?? ''}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {effective?.data && showAllButton(effective.data.members.length, 'effective')}
          </section>
        )}

        {group && !showEffective && group.members.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">Nobody is in this group.</p>
        )}
        {group &&
          !showEffective &&
          [
            { title: 'People', members: people },
            { title: 'Groups', members: groups },
          ].map(({ title, members }) =>
            members.length === 0 ? null : (
              <section key={title} className="flex flex-col gap-1.5">
                <h4 className="text-xs font-medium text-muted-foreground">
                  {title} · {members.length}
                </h4>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {visible(members, title).map(row)}
                </ul>
                {showAllButton(members.length, title)}
              </section>
            ),
          )}
      </div>

      {group && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {!group.editable
              ? null
              : group.source === 'SharePoint group'
                ? 'This group belongs to this site only. Changes apply straight away and are audited.'
                : nested
                  ? `Changes apply to ${group.displayName} only, everywhere it’s used, straight away, and are audited.`
                  : 'This directory group may be used elsewhere. Changes apply everywhere it’s used, straight away, and are audited.'}
          </p>
          {group.source !== 'SharePoint group' && groups.length > 0 && (
            <Button size="sm" variant="outline" onClick={toggleEffective} data-testid="group-effective-toggle">
              <Users aria-hidden />
              {showEffective ? 'Direct members' : 'View all effective members'}
            </Button>
          )}
        </div>
      )}
    </>
  )

  return (
    <Dialog open={groupRef !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" data-testid="group-members-dialog">
        <DialogHeader>
          {nested && (
            <nav aria-label="Group path" data-testid="group-breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1 text-xs">
              {stack.map((l, i) => (
                <Fragment key={`${i}-${l.ref}`}>
                  {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                  {i < stack.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => backTo(i)}
                      className="max-w-40 truncate rounded text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      {crumbName(l)}
                    </button>
                  ) : (
                    <span className="max-w-48 truncate font-medium text-foreground" aria-current="page">
                      {crumbName(l)}
                    </span>
                  )}
                </Fragment>
              ))}
            </nav>
          )}
          <div className="flex min-w-0 items-center gap-1.5">
            {nested && (
              <Button
                size="icon-sm"
                variant="ghost"
                className="-ml-1.5"
                aria-label={`Back to ${crumbName(stack[stack.length - 2])}`}
                onClick={() => backTo(stack.length - 2)}
                data-testid="group-back"
              >
                <ArrowLeft aria-hidden />
              </Button>
            )}
            <DialogTitle className="truncate">{group?.displayName ?? level?.name ?? fallbackName ?? 'Group'}</DialogTitle>
          </div>
          <DialogDescription>
            {group
              ? `${group.source} · ${plural(group.members.length, 'direct member')}${
                  hasOwners(group) ? ` · ${plural(ownerCount(group), 'owner')}` : ''
                }${nested ? ' · nested group' : ''}`
              : loadError
                ? 'Members couldn’t be loaded.'
                : 'Loading members…'}
          </DialogDescription>
        </DialogHeader>

        {group && (enhanced || refreshing || !hasOwners(group)) && (
          <div
            className="-mt-2 flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted-foreground"
            data-testid="group-freshness"
          >
            <span aria-live="polite">
              {refreshing ? 'Reading Microsoft 365…' : enhanced && retrieved ? `Retrieved from Microsoft 365 at ${retrieved}` : ''}
            </span>
            {/* Without the Owners and Members tabs (a SharePoint group), the refresh sits here. */}
            {!hasOwners(group) && refreshButton}
          </div>
        )}

        {staleError && group && (
          <Alert data-testid="group-refresh-error">
            <ShieldAlert aria-hidden />
            <AlertDescription>
              Couldn’t refresh from Microsoft 365: {staleError.trim().replace(/[.\s]*$/, '.')} What’s shown below is from the earlier read
              {retrieved ? ` at ${retrieved}` : ''} and may be out of date.
            </AlertDescription>
          </Alert>
        )}

        {loadError && (
          <Alert variant="destructive" data-testid="group-load-error">
            <ShieldAlert aria-hidden />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{loadError}</span>
              <Button size="sm" variant="outline" onClick={retry} data-testid="group-retry">
                <RefreshCw aria-hidden />
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {actionError && (
          <Alert variant="destructive">
            <ShieldAlert aria-hidden />
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        )}

        {group && hasOwners(group) ? (
          <Tabs value={tab} onValueChange={(v) => setTab(v as 'owners' | 'members')} className="min-h-0 gap-3">
            <div className="flex items-center justify-between gap-2">
            <TabsList aria-label="Group details">
              <TabsTrigger value="owners" data-testid="group-tab-owners">
                Owners
                <span className="text-xs text-muted-foreground tabular-nums">{ownerCount(group)}</span>
              </TabsTrigger>
              <TabsTrigger value="members" data-testid="group-tab-members">
                Members
                <span className="text-xs text-muted-foreground tabular-nums">{group.members.length}</span>
              </TabsTrigger>
            </TabsList>
            {refreshButton}
            </div>
            <TabsContent value="owners">
              <GroupOwners group={group} />
            </TabsContent>
            <TabsContent value="members" className="flex min-h-0 flex-col gap-4">
              {membersView}
            </TabsContent>
          </Tabs>
        ) : (
          membersView
        )}
      </DialogContent>
    </Dialog>
  )
}
