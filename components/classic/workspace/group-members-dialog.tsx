'use client'
// Polaris Classic: the origin/master version of components/workspace/group-members-dialog.tsx, kept for the Classic theme.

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
 * Changes apply straight away and are audited.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, Lock, ShieldAlert, UserMinus, UserPlus } from 'lucide-react'

import { ApiError, addGroupMember, getGroup, removeGroupMember } from '@/lib/api/client'
import type { DirectoryPrincipal, GroupDetail, GroupMember } from '@/lib/api/types'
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
import { PrincipalIcon, PrincipalPicker } from '@/components/classic/workspace/principal-picker'
import { displayText } from '@/lib/branding'

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

export function GroupMembersDialog({
  workspaceId,
  groupRef,
  fallbackName,
  onOpenChange,
}: {
  workspaceId: string
  /** Open when set: `sitegroup:<id>` or an Entra object ID. */
  groupRef: string | null
  fallbackName?: string
  onOpenChange: (open: boolean) => void
}) {
  const [group, setGroup] = useState<GroupDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<DirectoryPrincipal | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)

  useEffect(() => {
    if (!groupRef) return
    const controller = new AbortController()
    setGroup(null)
    setError(null)
    setSelected(null)
    setConfirming(null)
    getGroup(workspaceId, groupRef, controller.signal)
      .then(setGroup)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(message(cause, 'Could not load the group.'))
      })
    return () => controller.abort()
  }, [workspaceId, groupRef])

  const existing = useMemo(
    () =>
      new Set(
        (group?.members ?? []).flatMap((m) => [m.id, ...(m.email ? [m.email.toLowerCase()] : [])]),
      ),
    [group],
  )

  const add = useCallback(async () => {
    if (!groupRef || !selected) return
    setBusy('add')
    setError(null)
    try {
      setGroup(await addGroupMember(workspaceId, groupRef, selected.id, selected.kind))
      setSelected(null)
    } catch (cause) {
      setError(message(cause, `Could not add ${selected.displayName}.`))
    } finally {
      setBusy(null)
    }
  }, [workspaceId, groupRef, selected])

  const remove = useCallback(
    async (member: GroupMember) => {
      if (!groupRef) return
      setBusy(member.id)
      setError(null)
      try {
        setGroup(await removeGroupMember(workspaceId, groupRef, member.id))
      } catch (cause) {
        setError(message(cause, `Could not remove ${member.displayName}.`))
      } finally {
        setBusy(null)
        setConfirming(null)
      }
    },
    [workspaceId, groupRef],
  )

  const people = group?.members.filter((m) => m.kind === 'user') ?? []
  const groups = group?.members.filter((m) => m.kind === 'group') ?? []

  return (
    <Dialog open={groupRef !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" data-testid="group-members-dialog">
        <DialogHeader>
          <DialogTitle>{group?.displayName ?? fallbackName ?? 'Group'}</DialogTitle>
          <DialogDescription>
            {group
              ? `${group.source} · ${group.members.length} ${group.members.length === 1 ? 'member' : 'members'}`
              : 'Loading members…'}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <ShieldAlert aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {group && !group.editable && group.reason && (
          <p className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
            {displayText(group.reason)}
          </p>
        )}

        {group?.editable && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <PrincipalPicker
              value={selected}
              onChange={(p) => {
                setSelected(p)
                setError(null)
              }}
              existing={existing}
              existingLabel="In group"
              kinds={group.accepts}
              placeholder={group.accepts.includes('group') ? 'Add a person or group…' : 'Add a person…'}
              label="Person or group to add to the group"
            />
            <Button size="sm" onClick={add} disabled={!selected || busy !== null}>
              {busy === 'add' ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
              Add
            </Button>
          </div>
        )}

        <div className="-mx-1 flex min-h-0 flex-col gap-3 overflow-y-auto px-1">
          {!group && !error && <Skeleton className="h-32 w-full" />}
          {group && group.members.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">Nobody is in this group.</p>
          )}
          {[
            { title: 'People', members: people },
            { title: 'Groups', members: groups },
          ].map(({ title, members }) =>
            members.length === 0 ? null : (
              <section key={title} className="flex flex-col gap-1.5">
                <h4 className="text-xs font-medium text-muted-foreground">
                  {title} · {members.length}
                </h4>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {members.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 px-3 py-2" data-testid="group-member">
                      <PrincipalIcon kind={m.kind} />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
                          {m.displayName}
                          {m.guest && <Badge variant="outline">Guest</Badge>}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">{m.locked ?? m.email ?? ''}</span>
                      </div>
                      {group?.editable &&
                        (m.locked ? (
                          <Lock className="size-4 shrink-0 text-muted-foreground" aria-label={m.locked} />
                        ) : confirming === m.id ? (
                          <span className="flex items-center gap-1">
                            <Button size="sm" variant="destructive" disabled={busy !== null} onClick={() => remove(m)}>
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
                            aria-label={`Remove ${m.displayName} from the group`}
                            onClick={() => setConfirming(m.id)}
                          >
                            <UserMinus aria-hidden />
                            Remove
                          </Button>
                        ))}
                    </li>
                  ))}
                </ul>
              </section>
            ),
          )}
        </div>

        {group?.editable && (
          <p className="text-xs text-muted-foreground">
            {group.source === 'SharePoint group'
              ? 'This group belongs to this site only. Changes apply straight away and are audited.'
              : 'This directory group may be used elsewhere. Changes apply everywhere it’s used, straight away, and are audited.'}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
