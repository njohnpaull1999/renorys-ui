'use client'

/**
 * Guest Access (both themes): the workspaces the person owns (every one for an
 * administrator) that currently hold guests, for a Business Owner to review and
 * act on. Workspaces without a guest aren't listed.
 *
 * For each workspace: its sharing policy, each guest with what they hold, how,
 * its status, sponsor and end date, and what an owner can do: ask for an
 * existing guest to be given access (approved before anything changes), remove
 * a guest RENORYS manages, and review the workspace's access.
 *
 * It uses what RENORYS already holds (owners, members, the latest permission
 * scan, its own requests). New guests are asked for on Guest Users (approved by
 * their sponsors first); this page never changes a sharing setting: where the workspace's policy
 * doesn't allow guests it says why. A guest held through SharePoint
 * permissions is shown as an exception with what to do, because RENORYS can't
 * remove it. A workspace that hasn't been scanned says so.
 */

import { useEffect, useState } from 'react'
import { ShieldAlert, UserMinus, UserPlus } from 'lucide-react'

import { cancelWorkspaceChange, getGuestAccess, requestWorkspaceChange, type GuestAccessGuest, type GuestAccessWorkspace } from '@/lib/api/renspace'
import { ApiError } from '@/lib/api/client'
import { ChangeRequestDialog } from '@/components/shared/renspace/workspace-changes'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import {
  ActionError,
  EmptyNote,
  Figure,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

function GuestSummary({ w }: { w: GuestAccessWorkspace }) {
  if (w.guests.length > 0 && !w.guestsAllowed) {
    return <StatusIndicator tone="danger">{w.guests.length} not allowed by policy</StatusIndicator>
  }
  if (w.guests.length > 0) {
    return <StatusIndicator tone="warning">{w.guests.length === 1 ? '1 guest' : `${w.guests.length} guests`}</StatusIndicator>
  }
  if (!w.scannedAt) return <StatusIndicator tone="neutral">Not checked yet</StatusIndicator>
  return <StatusIndicator tone="success">No guests</StatusIndicator>
}

function RemoveGuestDialog({
  target,
  onClose,
  onDone,
}: {
  target: { workspace: GuestAccessWorkspace; guest: GuestAccessGuest } | null
  onClose: () => void
  onDone: () => void
}) {
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit() {
    if (!target) return
    setBusy(true)
    setError(null)
    try {
      const out = await requestWorkspaceChange(target.workspace.workspaceId, {
        kind: 'guest-remove',
        subject: target.guest.upn,
        justification: why.trim(),
      })
      if (out.status === 'Failed') {
        setError(out.error ?? 'The guest could not be removed.')
      } else {
        setWhy('')
        onClose()
      }
      onDone()
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'The guest could not be removed.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent data-testid="remove-guest-dialog">
        <DialogHeader>
          <DialogTitle>Remove {target?.guest.name}’s access?</DialogTitle>
          <DialogDescription>
            {target?.workspace.name}. Their access to this workspace is removed now and recorded in the audit log. Their
            guest account in your organisation’s directory is not changed.
          </DialogDescription>
        </DialogHeader>
        <Textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={3} maxLength={2000} aria-label="Reason" placeholder="Reason (at least 10 characters)" />
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={submit} disabled={busy || why.trim().length < 10}>Remove access</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function WorkspaceGuests({
  w,
  onAsk,
  onRemove,
  onReview,
  onOpen,
  onChanged,
}: {
  w: GuestAccessWorkspace
  onAsk: () => void
  onRemove: (g: GuestAccessGuest) => void
  onReview: () => void
  onOpen: () => void
  onChanged: () => void
}) {
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4" data-testid="guest-access-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-foreground" title={w.name}>{w.name}</h2>
          <p className="text-xs text-muted-foreground">
            {w.type} · {w.sensitivity} · {w.sharing} · Last checked {w.scannedAt ? formatWhen(w.scannedAt) : 'never'}
            {w.reviewDue ? ` · Review due ${w.reviewDue}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GuestSummary w={w} />
          <Button size="sm" variant="outline" onClick={onOpen}>Open</Button>
          {w.canReview && (
            <Button size="sm" variant="outline" onClick={onReview}>Review access</Button>
          )}
          {w.canRequestGuest && (
            <Button size="sm" onClick={onAsk} data-testid="request-guest-access">
              <UserPlus className="size-4" aria-hidden /> Request guest access
            </Button>
          )}
        </div>
      </div>

      {w.canManage && w.guestBlock && (
        <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[13px] text-foreground/90" data-testid="guest-block">
          Guests can’t be given access to this workspace: {w.guestBlock}
        </p>
      )}

      {w.guests.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-border/70">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Guest</TableHead>
                <TableHead>Access</TableHead>
                <TableHead className="hidden md:table-cell">Held through</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Sponsor</TableHead>
                <TableHead className="hidden sm:table-cell">Ends</TableHead>
                <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {w.guests.map((g) => (
                <TableRow key={g.upn} data-testid="guest-row">
                  <TableCell className="max-w-[14rem]">
                    <span className="block truncate font-medium" title={g.upn}>{g.name}</span>
                  </TableCell>
                  <TableCell>{g.access}</TableCell>
                  <TableCell className="hidden md:table-cell">{g.via}</TableCell>
                  <TableCell>
                    <StatusIndicator tone={g.status === 'Active' ? 'success' : 'danger'}>{g.status}</StatusIndicator>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{g.sponsor ? shortUpn(g.sponsor) : 'Not recorded'}</TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">{g.expiresAt ? g.expiresAt.slice(0, 10) : 'No end date'}</TableCell>
                  <TableCell className="text-right">
                    {w.canManage && g.removable ? (
                      <Button size="sm" variant="outline" onClick={() => onRemove(g)} data-testid="remove-guest">
                        <UserMinus className="size-4" aria-hidden /> Remove
                      </Button>
                    ) : g.exception ? (
                      <span className="block max-w-[18rem] text-left text-xs text-muted-foreground" data-testid="guest-exception">
                        {g.exception}
                      </span>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {w.pending.length > 0 && (
        <ul className="flex flex-col gap-1.5" aria-label="Open guest requests" data-testid="guest-pending">
          {w.pending.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-[13px]">
              <span className="min-w-0 break-words text-foreground">
                {r.kind === 'guest-add' ? 'Access requested for' : 'Removal of'} {r.subjectName ?? r.subject} ·{' '}
                <span className="font-medium">{r.status}</span> · asked by {shortUpn(r.requester)}
                {r.error ? ` · ${r.error}` : ''}
              </span>
              {r.canCancel && (
                <Button size="sm" variant="ghost" onClick={() => cancelWorkspaceChange(r.id).then(onChanged).catch(onChanged)}>
                  Cancel request
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

export function GuestAccessPage({ navigate }: { navigate: Navigate }) {
  const [query, setQuery] = useState('')
  // The server searches and pages: the browser holds one page of the caller's workspaces, never all of them.
  const [offset, setOffset] = useState(0)
  const { data, error, loading, reload } = useLoad((signal) => getGuestAccess(query.trim(), offset, signal))
  const [searched, setSearched] = useState('')
  useEffect(() => {
    if (query.trim() === searched) return
    const timer = setTimeout(() => {
      setSearched(query.trim())
      setOffset(0)
      reload()
    }, 300)
    return () => clearTimeout(timer)
  }, [query, searched, reload])
  const go = (to: number) => {
    setOffset(Math.max(0, to))
    reload()
  }
  const openWorkspace = useOpenWorkspace()
  const [asking, setAsking] = useState<GuestAccessWorkspace | null>(null)
  const [removing, setRemoving] = useState<{ workspace: GuestAccessWorkspace; guest: GuestAccessGuest } | null>(null)
  const rows = data?.workspaces ?? []
  const breaches = rows.filter((w) => w.guests.length > 0 && !w.guestsAllowed)

  return (
    <GovernancePage
      title="Guest Access"
      description="The workspaces you own that have guests: who the guests are, what they hold, and what you can do about it."
      actions={<RefreshButton onClick={reload} loading={loading} />}
      error={error}
      testId="guest-access-page"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="guest-access-figures">
        <Figure
          label="Workspaces with guests"
          value={data ? data.totals.withGuests : null}
          tone={data && data.totals.withGuests > 0 ? 'warning' : undefined}
        />
        <Figure label="Guests" value={data ? data.totals.guests : null} />
        <Figure
          label="Not checked yet"
          value={data ? data.totals.notScanned : null}
          tip="Workspaces not yet read by a permission scan: they may hold guests not listed here. Open the workspace and run a scan to check it."
        />
      </div>

      <p className="text-[13px] text-muted-foreground" data-testid="guest-access-scope">
        You can ask for a guest who already exists in your organisation’s directory to be given access, where the
        workspace’s sharing policy allows it; the request is approved before anything changes. To ask for someone who
        isn’t a guest yet, use{' '}
        <button type="button" className="text-primary underline" onClick={() => navigate('guest-users')} data-testid="guest-access-to-guest-users">
          Guest Users
        </button>
        . RENORYS doesn’t change sharing settings.
      </p>

      {breaches.length > 0 && (
        <Alert variant="destructive" data-testid="guest-access-breach">
          <ShieldAlert />
          <AlertTitle>
            {breaches.length === 1 ? '1 workspace has' : `${breaches.length} workspaces have`} guests its policy doesn’t allow
          </AlertTitle>
          <AlertDescription>
            External sharing is off for {breaches.length === 1 ? 'this workspace' : 'these workspaces'}. Remove the guest
            below where you can, or review it in Policy Violations.
          </AlertDescription>
        </Alert>
      )}

      {data && (data.total > rows.length || searched !== '') && (
        <div className="flex flex-col gap-1">
          <label htmlFor="guest-access-search" className="text-sm font-medium text-foreground">
            Find a workspace or a guest
          </label>
          <Input
            id="guest-access-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name of a workspace or a guest"
            className="max-w-md"
            data-testid="guest-access-search"
          />
          <p className="text-xs text-muted-foreground" data-testid="guest-access-shown">
            {rows.length > 0
              ? `Showing ${data.offset + 1} to ${data.offset + rows.length} of ${data.total} workspaces with guests.`
              : `Showing 0 of ${data.total} workspaces with guests.`}
          </p>
        </div>
      )}

      {loading && !data && <LoadingRows rows={3} />}
      {data && rows.length === 0 && searched !== '' && (
        <EmptyNote>No workspace or guest matches “{searched}”.</EmptyNote>
      )}
      {data && rows.length === 0 && searched === '' && (
        <div data-testid="guest-access-none">
          <EmptyNote>
            {data.totals.workspaces === 0
              ? 'You don’t own a workspace, so there is no guest access for you to review.'
              : 'No workspace you can review has guests. To give a guest access to a workspace, open the workspace and use Request guest access.'}
          </EmptyNote>
        </div>
      )}
      {rows.map((w) => (
        <WorkspaceGuests
          key={w.workspaceId}
          w={w}
          onAsk={() => setAsking(w)}
          onRemove={(guest) => setRemoving({ workspace: w, guest })}
          onReview={() => navigate('access-reviews')}
          onOpen={() => openWorkspace(w.workspaceId)}
          onChanged={reload}
        />
      ))}

      {data && data.total > data.limit && (
        <nav className="flex flex-wrap items-center justify-between gap-2" aria-label="Pages of workspaces" data-testid="guest-access-pages">
          <span className="text-xs tabular-nums text-muted-foreground">
            Page {Math.floor(data.offset / data.limit) + 1} of {Math.max(1, Math.ceil(data.total / data.limit))}
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={loading || data.offset === 0} onClick={() => go(data.offset - data.limit)} data-testid="guest-access-prev">
              Previous
            </Button>
            <Button size="sm" variant="outline" disabled={loading || data.offset + rows.length >= data.total} onClick={() => go(data.offset + data.limit)} data-testid="guest-access-next">
              Next
            </Button>
          </div>
        </nav>
      )}

      <ChangeRequestDialog
        workspaceId={asking?.workspaceId ?? ''}
        workspaceName={asking?.name ?? ''}
        mode="guest"
        owners={[]}
        approvedDomains={asking?.approvedDomains ?? []}
        open={asking !== null}
        onClose={() => setAsking(null)}
        onDone={reload}
      />
      <RemoveGuestDialog target={removing} onClose={() => setRemoving(null)} onDone={reload} />
    </GovernancePage>
  )
}
