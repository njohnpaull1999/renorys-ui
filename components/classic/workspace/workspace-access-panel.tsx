'use client'
// Polaris Classic: the origin/master version of components/workspace/workspace-access-panel.tsx, kept for the Classic theme.

/**
 * Who can reach a workspace, and adding or revoking access, live against
 * Microsoft 365 through the Polaris API (`/workspaces/{id}/access`).
 *
 * - People join the workspace's Microsoft 365 group as an Owner or a Member.
 * - Groups get Edit or Read on the document library. Microsoft 365 groups
 *   can't contain groups, so this is the only way a group gets in.
 *
 * RENORYS's Business Owners (from RENORYS's own record) are listed apart from
 * the Microsoft 365 permissions, shown as they actually are (Part 6, addendum A).
 * Selecting a SharePoint group's row expands its membership in place (`GroupTree`);
 * an Entra group, there or given directly, opens `GroupMembersDialog` with its
 * Owners and Members tabs, which adds, removes and contacts members under the
 * service's rules, as before. Members view simplification (13 Dec): Microsoft 365
 * group owners and members appear inside the SharePoint group their claim sits in
 * (with Revoke there), not in sections of their own; site collection
 * administrators aren't returned to this view.
 *
 * Changes take effect immediately; nothing is staged. The service enforces
 * owner-only changes, POL-003 minimum owners and the sharing policy. The
 * panel disables what it can predict and shows the service's reason for
 * anything else.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight, Loader2, Lock, RefreshCw, ShieldAlert, UserMinus, UserPlus, Users } from 'lucide-react'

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
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { GroupMembersDialog } from '@/components/classic/workspace/group-members-dialog'
import { ACCESS_SECTIONS, businessOwnerRows, isTechnical, siteOwners } from '@/components/shared/workspace-access/access-sections'
import { GroupTree } from '@/components/shared/workspace-access/group-tree'
import { PrincipalIcon, PrincipalPicker } from '@/components/classic/workspace/principal-picker'
import { OwnershipSummary } from '@/components/shared/renspace/ownership-summary'
import { WorkspaceGuestAccess } from '@/components/shared/renspace/workspace-guest-access'
import { displayText } from '@/lib/branding'
import { PolicyError, isPolicyMessage } from '@/components/shared/governance/policy-message'

const ROLE_HINT: Record<AccessRole, string> = {
  Owner: 'Business Owner: accountable for the workspace; manages access',
  Member: 'Can edit content',
  Edit: 'Can edit files in the library',
  Read: 'Can view files in the library',
  'Full control': 'SharePoint Full Control: manage the site, its permissions and its groups',
}



function message(cause: unknown, fallback: string) {
  return cause instanceof ApiError ? cause.message : fallback
}

export function WorkspaceAccessPanel({
  workspaceId,
  onChanged,
  askOwnership = 0,
  onOwnershipRequested,
}: {
  workspaceId: string
  /** Called after a grant or revoke, so the page can refresh owners it shows. */
  onChanged?: () => void
  /** Bumped by Nominate Business Owner: opens the ownership change. */
  askOwnership?: number
  onOwnershipRequested?: () => void
}) {
  const [access, setAccess] = useState<WorkspaceAccess | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** A member, not an owner or reviewer: the membership isn't theirs to see. */
  const [restricted, setRestricted] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [openGroup, setOpenGroup] = useState<{ ref: string; name: string; via: string[] } | null>(null)
  /** Bumped when the group dialog changes a group, so groups expanded in place are read again. */
  const [treeRevision, setTreeRevision] = useState(0)
  /** Groups expanded in place, by entry key. */
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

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

  /** Read who has access again, keeping what is shown until it arrives (Refresh, and after a guest is added). */
  const [reloading, setReloading] = useState(false)
  const [readAt, setReadAt] = useState<Date | null>(null)
  const reload = useCallback(async () => {
    setReloading(true)
    try {
      setAccess(await getWorkspaceAccess(workspaceId))
      setReadAt(new Date())
      setTreeRevision((n) => n + 1)
    } catch (cause) {
      setError(message(cause, 'Could not load who has access.'))
    } finally {
      setReloading(false)
    }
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

  const live = access
  /** Revoke, for an owner of the workspace, with its confirmation. */
  const revokeAction = (entry: AccessEntry, key: string) => {
    const p = entry.principal
    const blocked = blockedReason(entry)
    const isBusy = busy === p.id
    if (!live.canManage) return null
    return confirming === key ? (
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
      <Button
        size="sm"
        variant="outline"
        disabled={blocked !== null || busy !== null}
        title={blocked ?? `Remove ${p.displayName}'s access`}
        aria-label={`Revoke ${p.displayName}`}
        onClick={() => setConfirming(key)}
      >
        <UserMinus aria-hidden />
        Revoke
      </Button>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="workspace-access">
      <OwnershipSummary
        workspaceId={workspaceId}
        revision={access.entries.length}
        canRequest={access.canManage}
        onChanged={() => {
          void reload()
          onChanged?.()
        }}
        askKey={askOwnership}
        onRequested={onOwnershipRequested}
      />
      {/* Guests are managed from the workspace by its owners; administrators also have the Guest Access list. */}
      <WorkspaceGuestAccess
        workspaceId={workspaceId}
        canRequest={access.canManage}
        onChanged={() => {
          void reload()
          onChanged?.()
        }}
      />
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
      {error &&
        (isPolicyMessage(error) ? (
          <PolicyError text={error} />
        ) : (
          <Alert variant="destructive">
            <ShieldAlert aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ))}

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

      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1" data-testid="access-refresh-bar">
        <span className="text-xs text-muted-foreground">
          {readAt
            ? `Read from Microsoft 365 at ${readAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
            : 'Someone just added can take a minute to appear in Microsoft 365.'}
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void reload()}
          disabled={reloading}
          aria-label="Refresh who has access"
          data-testid="access-refresh"
        >
          <RefreshCw className={cn(reloading && 'animate-spin')} aria-hidden />
          Refresh
        </Button>
      </div>

      <ClassicBusinessOwners access={access} />

      {ACCESS_SECTIONS.map(({ key: section, title, hint, match }) => {
        const entries = access.entries.filter(match)
        if (entries.length === 0) return null
        return (
          <section key={section} className="flex flex-col gap-2" data-testid={`access-section-${section}`}>
            <h4 className="text-xs font-medium text-muted-foreground">
              {title} · {entries.length} <span className="font-normal">— {hint}</span>
            </h4>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {entries.map((entry) => {
                const p = entry.principal
                const key = `${p.id}-${entry.source}`
                // A SharePoint group opens in place; an Entra group opens its Owners and Members tabs.
                const inPlace = p.kind === 'group' && p.id.startsWith('sitegroup:')
                const open = () => (inPlace ? toggle(key) : setOpenGroup({ ref: p.id, name: p.displayName, via: [] }))
                const isOpen = inPlace && expanded.has(key)
                return (
                  <li key={key} className="flex flex-col" data-testid="access-entry">
                  <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                    {p.kind === 'group' && (
                      <button
                        type="button"
                        className="text-muted-foreground"
                        aria-expanded={inPlace ? isOpen : undefined}
                        aria-label={inPlace ? `${isOpen ? 'Hide' : 'Show'} who is in ${p.displayName}` : `Open ${p.displayName}: owners and members`}
                        onClick={open}
                        data-testid="access-group-toggle"
                      >
                        <ChevronRight className={isOpen ? 'size-4 rotate-90' : 'size-4'} aria-hidden />
                      </button>
                    )}
                    <PrincipalIcon kind={p.kind} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
                        {p.kind === 'group' ? (
                          <button type="button" className="truncate text-left hover:underline" onClick={open}>
                            {p.displayName}
                          </button>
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
                    {p.kind === 'group' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setOpenGroup({ ref: p.id, name: p.displayName, via: [] })}
                        aria-label={`Manage members of ${p.displayName}`}
                      >
                        <Users aria-hidden />
                        Manage
                      </Button>
                    )}
                    <Badge variant="secondary" title={ROLE_HINT[entry.role]}>
                      {entry.role}
                    </Badge>
                    {revokeAction(entry, key)}
                  </div>
                  {isOpen && (
                    <div className="border-t border-border bg-muted/30">
                      <GroupTree
                        key={treeRevision}
                        fresh={treeRevision > 0}
                        workspaceId={access.workspaceId}
                        groupRef={p.id}
                        access={access}
                        onOpenGroup={(ref, name, via) => setOpenGroup({ ref, name, via })}
                        level={entry.role}
                        claimActions={access.canManage ? (e) => revokeAction(e, `${e.principal.id}-${e.source}`) : undefined}
                      />
                    </div>
                  )}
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
      <p className="text-xs text-muted-foreground">
        {access.minimumOwners > 1
          ? `POL-003: this workspace keeps at least ${access.minimumOwners} owners.`
          : 'Every workspace keeps at least one owner.'}{' '}
        Member and group changes apply in Microsoft 365 straight away and are audited. Business Owners change by request and approval.
      </p>
      <GroupMembersDialog
        workspaceId={access.workspaceId}
        groupRef={openGroup?.ref ?? null}
        fallbackName={openGroup?.name}
        via={openGroup?.via}
        owners={siteOwners(access)}
        onChanged={() => setTreeRevision((n) => n + 1)}
        onOpenChange={(open) => !open && setOpenGroup(null)}
      />
    </div>
  )
}


/** RENORYS's Business Owners, apart from the Microsoft 365 permissions (Part 6, addendum A). */
function ClassicBusinessOwners({ access }: { access: WorkspaceAccess }) {
  const rows = businessOwnerRows(access)
  if (rows.length === 0) return null
  return (
    <section className="flex flex-col gap-2" data-testid="access-section-business-owners">
      <h4 className="text-xs font-medium text-muted-foreground">
        RENORYS Business Owners · {rows.length}{' '}
        <span className="font-normal">— accountable in RENORYS; not a Microsoft 365 permission</span>
      </h4>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {rows.map((r) => (
          <li key={r.upn} className="flex flex-wrap items-center gap-3 px-3 py-2.5" data-testid="business-owner">
            <PrincipalIcon kind="user" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-foreground">{r.displayName}</span>
              <span className="truncate text-xs text-muted-foreground">
                {r.upn} · {r.holds}
              </span>
            </div>
            <Badge variant="secondary">{r.position} Business Owner</Badge>
          </li>
        ))}
      </ul>
    </section>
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
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3" data-testid="add-internal-access">
      <h4 className="text-[13px] font-medium text-foreground">Add internal users and groups</h4>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <PrincipalPicker value={selected} onChange={choose} existing={existing} noGuests
          placeholder="Search internal people and groups…" />

        <ToggleGroup
          variant="outline"
          size="sm"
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

        <Button size="sm" onClick={add} disabled={!selected || !role || saving || !!guestBlocked}>
          {saving ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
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
              : 'Pick a person or a group, then a role. Guests aren’t added here: use Add guest under Guest access.'}
      </p>
    </div>
  )
}
