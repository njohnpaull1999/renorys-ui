'use client'

/**
 * Who can reach a workspace, and adding or revoking access, live against
 * Microsoft 365 through the Polaris API (`/workspaces/{id}/access`).
 *
 * - People join the workspace's Microsoft 365 group as an Owner or a Member.
 * - Groups get Edit or Read on the document library. Microsoft 365 groups
 *   can't contain groups, so this is the only way a group gets in.
 *
 * Changes take effect immediately; nothing is staged. The service enforces
 * owner-only changes, POL-003 minimum owners and the sharing policy. The
 * panel disables what it can predict and shows the service's reason for
 * anything else.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Combobox } from '@base-ui/react/combobox'
import { Loader2, Lock, ShieldAlert, User, UserMinus, UserPlus, Users } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  ApiError,
  getWorkspaceAccess,
  grantWorkspaceAccess,
  revokeWorkspaceAccess,
  searchPrincipals,
} from '@/lib/api/client'
import type { AccessEntry, AccessRole, DirectoryPrincipal, WorkspaceAccess } from '@/lib/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const ROLE_HINT: Record<AccessRole, string> = {
  Owner: 'Full control; manages access',
  Member: 'Can edit content',
  Edit: 'Can edit files in the library',
  Read: 'Can view files in the library',
}

const SECTIONS: { title: string; match: (e: AccessEntry) => boolean }[] = [
  { title: 'Owners', match: (e) => e.role === 'Owner' },
  { title: 'Members', match: (e) => e.role === 'Member' },
  { title: 'Groups and people with library access', match: (e) => e.revocable && (e.role === 'Edit' || e.role === 'Read') },
  { title: 'SharePoint site groups', match: (e) => !e.revocable },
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
  const [busy, setBusy] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setAccess(null)
    setError(null)
    getWorkspaceAccess(workspaceId, controller.signal)
      .then(setAccess)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(message(cause, 'Could not load who has access.'))
      })
    return () => controller.abort()
  }, [workspaceId])

  const owners = useMemo(
    () => new Set(access?.entries.filter((e) => e.role === 'Owner').map((e) => e.principal.id)),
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
    if (!entry.revocable) return 'Managed in SharePoint'
    if (entry.role === 'Owner' && owners.size - 1 < access!.minimumOwners) {
      return access!.minimumOwners > 1
        ? `POL-003: needs ${access!.minimumOwners} owners. Add another owner first.`
        : 'Every workspace needs an owner. Add another owner first.'
    }
    return null
  }

  return (
    <div className="flex flex-col gap-4" data-testid="workspace-access">
      {!access.live && (
        <Alert>
          <ShieldAlert aria-hidden />
          <AlertDescription>{access.note ?? 'Microsoft 365 could not be read.'} Access can’t be changed until it can.</AlertDescription>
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
            <h4 className="text-xs font-medium text-muted-foreground">
              {title} · {entries.length}
            </h4>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {entries.map((entry) => {
                const p = entry.principal
                const key = `${p.id}-${entry.source}`
                const blocked = blockedReason(entry)
                const isBusy = busy === p.id
                return (
                  <li key={key} className="flex flex-wrap items-center gap-3 px-3 py-2.5" data-testid="access-entry">
                    <PrincipalIcon principal={p} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-2 truncate text-sm font-medium text-foreground">
                        {p.displayName}
                        {p.guest && <Badge variant="outline">Guest</Badge>}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {[p.email, p.kind === 'group' ? p.groupType ?? 'Group' : p.jobTitle, entry.source]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    <Badge variant="secondary" title={ROLE_HINT[entry.role]}>
                      {entry.role}
                    </Badge>
                    {access.canManage &&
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
                      ))}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      {access.entries.length === 0 && (
        <p className="text-sm text-muted-foreground">Nobody has access through anything Polaris manages.</p>
      )}
      <p className="text-xs text-muted-foreground">
        {access.minimumOwners > 1
          ? `POL-003: this workspace keeps at least ${access.minimumOwners} owners.`
          : 'Every workspace keeps at least one owner.'}{' '}
        Changes apply in Microsoft 365 straight away and are audited.
      </p>
    </div>
  )
}

function PrincipalIcon({ principal }: { principal: DirectoryPrincipal }) {
  const Icon = principal.kind === 'group' ? Users : User
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
      <Icon className="size-4" aria-hidden />
    </span>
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
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<DirectoryPrincipal[]>([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState<DirectoryPrincipal | null>(null)
  const [role, setRole] = useState<AccessRole | null>(null)
  const [saving, setSaving] = useState(false)

  // Debounced server-side search: the directory is too big to filter here.
  useEffect(() => {
    const controller = new AbortController()
    const term = selected && query === selected.displayName ? '' : query.trim()
    setSearching(true)
    const timer = setTimeout(() => {
      searchPrincipals(term, controller.signal)
        .then(setResults)
        .catch(() => {
          if (!controller.signal.aborted) setResults([])
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, selected])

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
      setQuery('')
    } catch (cause) {
      onError(message(cause, `Could not add ${selected.displayName}.`))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Combobox.Root<DirectoryPrincipal>
          items={results}
          filter={null}
          value={selected}
          onValueChange={(v) => choose(v)}
          inputValue={query}
          onInputValueChange={setQuery}
          itemToStringLabel={(p) => p.displayName}
          isItemEqualToValue={(a, b) => a.id === b.id}
        >
          <div className="relative flex-1">
            <Combobox.Input
              placeholder="Search people and groups…"
              aria-label="Person or group to add"
              className="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-1 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            {searching && (
              <Loader2 className="absolute top-2 right-2 size-4 animate-spin text-muted-foreground" aria-hidden />
            )}
          </div>
          <Combobox.Portal>
            <Combobox.Positioner sideOffset={4} className="isolate z-50 outline-none">
              <Combobox.Popup className="max-h-72 w-(--anchor-width) min-w-64 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
                <Combobox.Empty className="px-2 py-1.5 text-sm text-muted-foreground empty:hidden">
                  {searching ? 'Searching…' : 'No people or groups match.'}
                </Combobox.Empty>
                <Combobox.List>
                  {(p: DirectoryPrincipal) => (
                    <Combobox.Item
                      key={p.id}
                      value={p}
                      disabled={existing.has(p.id)}
                      className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                    >
                      <PrincipalIcon principal={p} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium">{p.displayName}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {p.kind === 'group'
                            ? `${p.groupType ?? 'Group'} group${p.email ? ` · ${p.email}` : ''}`
                            : [p.email, p.jobTitle].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {p.guest && <Badge variant="outline">Guest</Badge>}
                      {existing.has(p.id) && <span className="text-xs text-muted-foreground">Has access</span>}
                    </Combobox.Item>
                  )}
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>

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
              : 'Pick a person or a group, then a role.'}
      </p>
    </div>
  )
}
