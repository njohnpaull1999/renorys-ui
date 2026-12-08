'use client'

/**
 * Who can reach a workspace, and adding or revoking access, live against
 * Microsoft 365 through the Polaris API (`/workspaces/{id}/access`).
 *
 * - People join the workspace's Microsoft 365 group as an Owner or a Member.
 * - Groups get Edit or Read on the document library. Microsoft 365 groups
 *   can't contain groups, so this is the only way a group gets in.
 *
 * Clicking a group's name (or "View members" in its ⋯ menu) opens
 * `GroupMembersDialog`, which shows who is in it (and, for an Entra group, who
 * owns it) and, where the rules allow, edits its members.
 *
 * Changes take effect immediately; nothing is staged. The service enforces
 * owner-only changes, POL-003 minimum owners and the sharing policy. The
 * panel disables what it can predict and shows the service's reason for
 * anything else.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Info, Loader2, Lock, MoreHorizontal, Plus, ShieldAlert, UserMinus, Users } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  ApiError,
  getWorkspaceAccess,
  grantWorkspaceAccess,
  revokeWorkspaceAccess,
} from '@/lib/api/client'
import type { AccessEntry, AccessRole, DirectoryPrincipal, WorkspaceAccess } from '@/lib/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { GroupNameButton, useEnhancedGroupView } from '@/components/shared/group-name-button'
import { GroupMembersDialog } from '@/components/workspace/group-members-dialog'
import { PrincipalIcon, PrincipalPicker } from '@/components/workspace/principal-picker'
import { OwnershipSummary } from '@/components/shared/renspace/ownership-summary'
import { WorkspaceGuestAccess } from '@/components/shared/renspace/workspace-guest-access'
import { displayText } from '@/lib/branding'

const ROLE_HINT: Record<AccessRole, string> = {
  Owner: 'Business Owner: accountable for the workspace; manages access',
  Member: 'Can edit content',
  Edit: 'Can edit files in the library',
  Read: 'Can view files in the library',
}

/** Native ownership held by a technical ownership identity: the deployment's, not an owner's to change. */
const isTechnical = (e: AccessEntry) => e.source.startsWith('Technical owner')

const SECTIONS: { title: string; match: (e: AccessEntry) => boolean }[] = [
  { title: 'Business Owners', match: (e) => e.role === 'Owner' && !isTechnical(e) },
  { title: 'Technical ownership', match: isTechnical },
  { title: 'Members', match: (e) => e.role === 'Member' && !isTechnical(e) },
  { title: 'Groups and people with library access', match: (e) => e.revocable && (e.role === 'Edit' || e.role === 'Read') },
  { title: 'SharePoint site groups', match: (e) => !e.revocable && !isTechnical(e) },
]

function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

export function WorkspaceAccessPanel({
  workspaceId,
  onChanged,
}: {
  workspaceId: string
  /** Called after a grant or revoke, so the page can refresh owners it shows. */
  onChanged?: () => void
}) {
  const [access, setAccess] = useState<WorkspaceAccess | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** A member, not an owner or reviewer: the membership isn't theirs to see. */
  const [restricted, setRestricted] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [openGroup, setOpenGroup] = useState<{ ref: string; name: string } | null>(null)
  /** Clickable group names (the "Enhanced group view" setting). */
  const enhanced = useEnhancedGroupView()

  useEffect(() => {
    const controller = new AbortController()
    setAccess(null)
    setError(null)
    setRestricted(false)
    getWorkspaceAccess(workspaceId, controller.signal)
      .then(setAccess)
      .catch((cause) => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 403) setRestricted(true)
        else setError(message(cause, 'Could not load who has access.'))
      })
    return () => controller.abort()
  }, [workspaceId])

  const owners = useMemo(
    () => new Set(access?.entries.filter((e) => e.role === 'Owner' && !isTechnical(e)).map((e) => e.principal.id)),
    [access],
  )

  const revoke = useCallback(
    async (principal: DirectoryPrincipal) => {
      setBusy(principal.id)
      setError(null)
      try {
        setAccess(await revokeWorkspaceAccess(workspaceId, principal.id))
        onChanged?.()
      } catch (cause) {
        setError(message(cause, `Could not revoke ${principal.displayName}'s access.`))
      } finally {
        setBusy(null)
        setConfirming(null)
      }
    },
    [workspaceId, onChanged],
  )

  if (restricted) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="access-restricted">
        The workspace&apos;s owners and reviewers manage its membership. Ask an owner if you need someone added.
      </p>
    )
  }

  if (!access) {
    return error ? (
      <Alert variant="destructive">
        <ShieldAlert aria-hidden />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    ) : (
      <Skeleton className="h-40 w-full" />
    )
  }

  /** Why this entry can't be revoked here, or null. */
  function blockedReason(entry: AccessEntry): string | null {
    if (isTechnical(entry)) return 'Set by your organisation’s RENORYS configuration'
    if (!entry.revocable) return 'Managed in SharePoint'
    // Business Owners change by request and approval (Ownership, above), never directly.
    if (entry.role === 'Owner') return 'Changed by an ownership change request'
    return null
  }

  return (
    <div className="flex flex-col gap-4" data-testid="workspace-access">
      <OwnershipSummary
        workspaceId={workspaceId}
        revision={access.entries.length}
        canRequest={access.canManage}
        onChanged={() => {
          getWorkspaceAccess(workspaceId).then(setAccess).catch(() => undefined)
          onChanged?.()
        }}
      />
      {/* Guests are managed from the workspace by its owners; administrators also have the Guest Access list. */}
      <WorkspaceGuestAccess workspaceId={workspaceId} canRequest={access.canManage} onChanged={onChanged} />
      {!access.live && (
        <Alert>
          <ShieldAlert aria-hidden />
          <AlertDescription>{displayText(access.note) ?? 'Microsoft 365 could not be read.'} Access can’t be changed until it can.</AlertDescription>
        </Alert>
      )}
      {access.live && !access.canManage && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" aria-hidden />
          Only the workspace’s owners can add or revoke access.
        </p>
      )}
      {error && (
        <Alert variant="destructive">
          <ShieldAlert aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {access.canManage && (
        <AddAccess
          access={access}
          onGranted={(next) => {
            setAccess(next)
            setError(null)
            onChanged?.()
          }}
          onError={setError}
        />
      )}

      {SECTIONS.map(({ title, match }) => {
        const entries = access.entries.filter(match)
        if (entries.length === 0) return null
        return (
          <section key={title} className="flex flex-col gap-2">
            <h4 className="text-[13px] text-muted-foreground">
              {title} · {entries.length}
            </h4>
            <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border/70 bg-card">
              {entries.map((entry) => {
                const p = entry.principal
                const key = `${p.id}-${entry.source}`
                const blocked = blockedReason(entry)
                const isBusy = busy === p.id
                return (
                  <li
                    key={key}
                    className="flex flex-wrap items-center gap-3 px-3.5 py-2 transition-colors duration-150 hover:bg-muted/30"
                    data-testid="access-entry"
                  >
                    <PrincipalIcon kind={p.kind} name={p.displayName} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
                        {enhanced && p.kind === 'group' ? (
                          <GroupNameButton
                            name={p.displayName}
                            sharePoint={p.id.startsWith('sitegroup:')}
                            onOpen={() => setOpenGroup({ ref: p.id, name: p.displayName })}
                          />
                        ) : (
                          p.displayName
                        )}
                        {p.guest && <Badge variant="outline">Guest</Badge>}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {[p.email, p.kind === 'group' ? p.groupType ?? 'Group' : p.jobTitle, entry.source]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    <RolePill role={entry.role} />
                    {/* Group members and revoke live in the row's "⋯" menu. */}
                    {(p.kind === 'group' || access.canManage) &&
                      (confirming === key ? (
                        <span className="flex items-center gap-1">
                          <Button size="sm" variant="destructive" disabled={isBusy} onClick={() => revoke(p)}>
                            {isBusy && <Loader2 className="animate-spin" aria-hidden />}
                            Revoke now
                          </Button>
                          <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => setConfirming(null)}>
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${p.displayName}`}
                                className="text-muted-foreground"
                                disabled={busy !== null}
                              />
                            }
                          >
                            <MoreHorizontal aria-hidden />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-60">
                            {p.kind === 'group' && (
                              <DropdownMenuItem
                                onClick={() => setOpenGroup({ ref: p.id, name: p.displayName })}
                                aria-label={`Members of ${p.displayName}`}
                              >
                                <Users aria-hidden />
                                View members
                              </DropdownMenuItem>
                            )}
                            {access.canManage && (
                              <DropdownMenuItem
                                variant="destructive"
                                disabled={blocked !== null}
                                onClick={() => setConfirming(key)}
                                aria-label={`Revoke ${p.displayName}`}
                              >
                                <UserMinus aria-hidden />
                                <span className="flex flex-col">
                                  Revoke access
                                  {blocked && <span className="text-xs text-muted-foreground">{blocked}</span>}
                                </span>
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ))}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      {access.entries.length === 0 && (
        <p className="text-sm text-muted-foreground">Nobody has access through anything RENORYS manages.</p>
      )}
      <p className="flex items-start gap-2.5 rounded-lg border border-primary/15 bg-brand-muted/50 px-3.5 py-2.5 text-[13px] text-foreground/80">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <span>
          {access.minimumOwners > 1
            ? `POL-003: this workspace keeps at least ${access.minimumOwners} owners.`
            : 'Every workspace keeps at least one owner.'}{' '}
          Member and group changes apply in Microsoft 365 straight away and are audited. Business Owners change by request and approval.
        </span>
      </p>
      <GroupMembersDialog
        workspaceId={access.workspaceId}
        groupRef={openGroup?.ref ?? null}
        fallbackName={openGroup?.name}
        onOpenChange={(open) => !open && setOpenGroup(null)}
      />
    </div>
  )
}


function AddAccess({
  access,
  onGranted,
  onError,
}: {
  access: WorkspaceAccess
  onGranted: (next: WorkspaceAccess) => void
  onError: (message: string | null) => void
}) {
  const [selected, setSelected] = useState<DirectoryPrincipal | null>(null)
  const [role, setRole] = useState<AccessRole | null>(null)
  const [saving, setSaving] = useState(false)

  const existing = useMemo(() => new Set(access.entries.map((e) => e.principal.id)), [access])
  const roles = selected ? access.roles[selected.kind] : []
  const guestBlocked = selected?.guest && access.externalSharing === 'Disabled'

  function choose(p: DirectoryPrincipal | null) {
    setSelected(p)
    setRole(p ? (p.kind === 'group' ? 'Read' : 'Member') : null)
    onError(null)
  }

  async function add() {
    if (!selected || !role) return
    setSaving(true)
    try {
      onGranted(await grantWorkspaceAccess(access.workspaceId, selected.id, selected.kind, role))
      setSelected(null)
      setRole(null)
    } catch (cause) {
      onError(message(cause, `Could not add ${selected.displayName}.`))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <PrincipalPicker value={selected} onChange={choose} existing={existing} />
        </div>

        <ToggleGroup
          variant="outline"
          value={role ? [role] : []}
          onValueChange={(v: string[]) => v[0] && setRole(v[0] as AccessRole)}
          aria-label="Role"
          disabled={!selected}
        >
          {(roles.length ? roles : access.roles.user).map((r) => (
            <ToggleGroupItem key={r} value={r} title={ROLE_HINT[r]}>
              {r}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <Button onClick={add} disabled={!selected || !role || saving || !!guestBlocked} className="px-4">
          {saving ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          Add
        </Button>
      </div>
      <p className={cn('text-xs', guestBlocked ? 'text-destructive' : 'text-muted-foreground')}>
        {guestBlocked
          ? `${selected!.displayName} is a guest, and external sharing is disabled for this workspace.`
          : selected?.kind === 'group'
            ? 'Groups get access to the document library. Microsoft 365 groups can’t contain other groups, so a group can’t be an owner or member.'
            : selected
              ? `${role ? ROLE_HINT[role] : 'Choose a role'}. They join the workspace’s Microsoft 365 group.`
              : 'Pick a person or a group, then a role.'}
      </p>
    </div>
  )
}

/** Each role in its own colour, so a list of grants reads at a glance. */
const ROLE_TINT: Record<AccessRole, string> = {
  Owner: 'bg-brand-muted text-primary',
  Member: 'bg-success-muted text-success',
  Edit: 'bg-teal-muted text-teal',
  Read: 'bg-governance-muted text-governance',
}

function RolePill({ role }: { role: AccessRole }) {
  return (
    <span
      title={ROLE_HINT[role]}
      className={cn('inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-medium', ROLE_TINT[role])}
    >
      {role}
    </span>
  )
}
