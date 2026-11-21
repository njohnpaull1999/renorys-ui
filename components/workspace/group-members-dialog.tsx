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
import { PrincipalIcon, PrincipalPicker } from '@/components/workspace/principal-picker'
import { displayText } from '@/lib/branding'

/** The service refuses paths deeper than this. */
const MAX_DEPTH = 10
/** How long a loaded group is reused within the session before it's fetched again. */
const CACHE_MS = 2 * 60_000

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

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The workspace's group API, in the shape the dialog uses (agents pass their own). */
function workspaceGroupApi(workspaceId: string): GroupApi {
  return {
    scope: workspaceId,
    get: (ref, signal, via) => getGroup(workspaceId, ref, signal, via),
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
  onOpenChange,
}: {
  /** The workspace whose group this is; or pass `api` for another scope (an agent's audience). */
  workspaceId?: string
  api?: GroupApi
  /** Open when set: `sitegroup:<id>` or an Entra object ID. */
  groupRef: string | null
  fallbackName?: string
  onOpenChange: (open: boolean) => void
}) {
  const api = useMemo(() => apiProp ?? workspaceGroupApi(workspaceId), [apiProp, workspaceId])
  const scope = api.scope
  const rootLevel = (ref: string | null): Level[] => (ref ? [{ ref, name: fallbackName ?? 'Group', via: [] }] : [])
  const [root, setRoot] = useState(groupRef)
  const [stack, setStack] = useState<Level[]>(() => rootLevel(groupRef))
  // A different group was opened: start a new path.
  if (root !== groupRef) {
    setRoot(groupRef)
    setStack(rootLevel(groupRef))
  }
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

  const group = cached(key)
  const loadError = failure?.key === key ? failure.message : null
  const showEffective = effective?.key === key

  // Load the level being viewed, unless the session already has it.
  useEffect(() => {
    if (!key || !level || cached(key)) return
    const controller = new AbortController()
    api.get(level.ref, controller.signal, level.via)
      .then((g) => {
        cache.set(key, { group: g, at: Date.now() })
        rerender()
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setFailure({ key, message: message(cause, 'Could not load this group.') })
      })
    return () => controller.abort()
  }, [api, key, level, attempt])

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
      rerender()
    },
    [scope, key],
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
  const crumbName = (l: Level) => cached(keyOf(scope, l))?.displayName ?? l.name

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
                {effective.data.members.map((m) => (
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
                <ul className="divide-y divide-border rounded-lg border border-border">{members.map(row)}</ul>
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
