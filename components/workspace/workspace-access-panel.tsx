'use client'

/**
 * Who can reach a workspace, and adding or revoking access, live against
 * Microsoft 365 through the Polaris API (`/workspaces/{id}/access`).
 *
 * - People join the workspace's Microsoft 365 group as an Owner or a Member.
 * - Groups get Edit or Read on the document library. Microsoft 365 groups
 *   can't contain groups, so this is the only way a group gets in.
 *
 * RENORYS's Business Owners (a governance responsibility, from RENORYS's own
 * record) are listed apart from the Microsoft 365 permissions, which are shown
 * as they actually are (Part 6, addendum A; `access-sections.ts`).
 *
 * Members view simplification (13 Dec): Business Owners once at the top, then only
 * the site's SharePoint groups (collapsed, at their actual permission level) and
 * what is given directly on the library. Microsoft 365 group owners and members
 * appear inside the SharePoint group their claim sits in, with Revoke there.
 * Site collection administrators aren't returned to this view (administrators see
 * them in Administration).
 *
 * Selecting a SharePoint group expands its membership in place (`GroupTree`). An
 * Entra group, there or given directly, opens `GroupMembersDialog` with its Owners
 * and Members tabs, nested groups included; who may change it is the service's
 * rule (Entra ownership; dynamic groups never).
 *
 * Changes take effect immediately; nothing is staged. The service enforces
 * owner-only changes, POL-003 minimum owners and the sharing policy. The
 * panel disables what it can predict and shows the service's reason for
 * anything else.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight, Info, Loader2, Lock, MoreHorizontal, Plus, RefreshCw, ShieldAlert, UserMinus, Users } from 'lucide-react'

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
import { GroupMembersDialog } from '@/components/workspace/group-members-dialog'
import { PrincipalIcon, PrincipalPicker } from '@/components/workspace/principal-picker'
import { OwnershipSummary } from '@/components/shared/renspace/ownership-summary'
import { WorkspaceGuestAccess } from '@/components/shared/renspace/workspace-guest-access'
import { displayText } from '@/lib/branding'
import { ACCESS_SECTIONS, businessOwnerRows, isTechnical, siteOwners } from '@/components/shared/workspace-access/access-sections'
import { GroupTree } from '@/components/shared/workspace-access/group-tree'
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
  /** A row's "⋯" menu: Manage members for a group, Revoke for an owner of the workspace. */
  const actions = (entry: AccessEntry, key: string) => {
    const p = entry.principal
    const isGroup = p.kind === 'group'
    const isBusy = busy === p.id
    const blocked = blockedReason(entry)
    if (!isGroup && !live.canManage) return null
    if (confirming === key) {
      return (
        <span className="flex items-center gap-1">
          <Button size="sm" variant="destructive" disabled={isBusy} onClick={() => revoke(p)}>
            {isBusy && <Loader2 className="animate-spin" aria-hidden />}
            Revoke now
          </Button>
          <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => setConfirming(null)}>
            Cancel
          </Button>
        </span>
      )
    }
    return (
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
          {isGroup && (
            <DropdownMenuItem
              onClick={() => setOpenGroup({ ref: p.id, name: p.displayName, via: [] })}
              aria-label={`Manage members of ${p.displayName}`}
            >
              <Users aria-hidden />
              Manage members
            </DropdownMenuItem>
          )}
          {live.canManage && (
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

      <BusinessOwners access={access} />

      {ACCESS_SECTIONS.map(({ key: section, title, hint, match }) => {
        const entries = access.entries.filter(match)
        if (entries.length === 0) return null
        return (
          <section key={section} className="flex flex-col gap-2" data-testid={`access-section-${section}`}>
            <h4 className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-muted-foreground">
              <span>
                {title} · {entries.length}
              </span>
              <span className="text-xs text-muted-foreground/80">{hint}</span>
            </h4>
            <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border/70 bg-card">
              {entries.map((entry) => {
                const p = entry.principal
                const key = `${p.id}-${entry.source}`
                const isGroup = p.kind === 'group'
                // A SharePoint group opens in place; an Entra group opens its Owners and Members tabs.
                const inPlace = isGroup && p.id.startsWith('sitegroup:')
                const isOpen = expanded.has(key)
                const name = (
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
                      {p.displayName}
                      {p.guest && <Badge variant="outline">Guest</Badge>}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {[p.email, isGroup ? p.groupType ?? 'Group' : p.jobTitle, entry.source].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                )
                return (
                  <li key={key} className="flex flex-col" data-testid="access-entry">
                    <div className="flex flex-wrap items-center gap-3 px-3.5 py-2 transition-colors duration-150 hover:bg-muted/30">
                      {isGroup ? (
                        // The whole name opens the group in place: no separate "View" step.
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          aria-expanded={inPlace ? isOpen : undefined}
                          aria-label={
                            inPlace
                              ? `${isOpen ? 'Hide' : 'Show'} who is in ${p.displayName}`
                              : `Open ${p.displayName}: owners and members`
                          }
                          onClick={() =>
                            inPlace ? toggle(key) : setOpenGroup({ ref: p.id, name: p.displayName, via: [] })
                          }
                          data-testid="access-group-toggle"
                        >
                          <ChevronRight
                            className={cn('size-4 shrink-0 text-muted-foreground transition-transform', inPlace && isOpen && 'rotate-90')}
                            aria-hidden
                          />
                          <PrincipalIcon kind={p.kind} name={p.displayName} />
                          {name}
                        </button>
                      ) : (
                        <>
                          <PrincipalIcon kind={p.kind} name={p.displayName} />
                          {name}
                        </>
                      )}
                      <RolePill role={entry.role} />
                      {/* Managing a group's members and revoking live in the row's "⋯" menu. */}
                      {actions(entry, key)}
                    </div>
                    {inPlace && isOpen && (
                      <div className="border-t border-border/60 bg-muted/20">
                        <GroupTree
                          key={treeRevision}
                          fresh={treeRevision > 0}
                          workspaceId={access.workspaceId}
                          groupRef={p.id}
                          access={access}
                          onOpenGroup={(ref, name, via) => setOpenGroup({ ref, name, via })}
                          level={entry.role}
                          claimActions={access.canManage ? (e) => actions(e, `${e.principal.id}-${e.source}`) : undefined}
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
        via={openGroup?.via}
        owners={siteOwners(access)}
        onChanged={() => setTreeRevision((n) => n + 1)}
        onOpenChange={(open) => !open && setOpenGroup(null)}
      />
    </div>
  )
}


/**
 * RENORYS's Business Owners: a governance responsibility held in RENORYS, listed apart from the
 * Microsoft 365 permissions, with what each actually holds there now (Part 6, addendum A).
 */
function BusinessOwners({ access }: { access: WorkspaceAccess }) {
  const rows = businessOwnerRows(access)
  if (rows.length === 0) return null
  return (
    <section className="flex flex-col gap-2" data-testid="access-section-business-owners">
      <h4 className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-muted-foreground">
        <span>RENORYS Business Owners · {rows.length}</span>
        <span className="text-xs text-muted-foreground/80">Accountable in RENORYS; not a Microsoft 365 permission</span>
      </h4>
      <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border/70 bg-card">
        {rows.map((r) => (
          <li key={r.upn} className="flex flex-wrap items-center gap-3 px-3.5 py-2" data-testid="business-owner">
            <PrincipalIcon kind="user" name={r.displayName} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-foreground">{r.displayName}</span>
              <span className="truncate text-xs text-muted-foreground">
                {r.upn} · {r.holds}
              </span>
            </div>
            <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-brand-muted px-2.5 text-xs font-medium text-primary">
              {r.position} Business Owner
            </span>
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
    <div className="flex flex-col gap-2" data-testid="add-internal-access">
      <h4 className="text-[13px] font-medium text-foreground">Add internal users and groups</h4>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <PrincipalPicker value={selected} onChange={choose} existing={existing} noGuests
            placeholder="Search internal people and groups…" />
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
              : 'Pick a person or a group, then a role. Guests aren’t added here: use Add guest under Guest access.'}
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
  'Full control': 'bg-brand-muted text-primary',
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
