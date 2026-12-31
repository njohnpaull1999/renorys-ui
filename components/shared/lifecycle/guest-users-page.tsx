'use client'

/**
 * Guest Users (both themes): the external people RENORYS governs, and asking for new ones.
 *
 * - The list: the guests a person sponsors (an administrator can switch to all of them), with
 *   their sponsors, invitation and renewal state, and what is waiting. Opening one shows its
 *   details, the workspaces it can reach, its history, and what the person may do: change the
 *   sponsors, send the invitation, renew.
 * - Create Guest Users (the request form): one or several guests in one request, on a grid. Shared sponsors fill every row
 *   and a row can name its own. Each row is checked as it is typed (address, domain, duplicates,
 *   existing accounts, sponsors) and the problems are shown on the row. Both nominated sponsors approve
 *   it, the requester too when they are one of them. A change of sponsors is a request in the same way.
 *   A Service Administrator may approve by override where allowed.
 * - Administrators bring existing directory guests under sponsorship.
 *
 * A guest's last sign-in is shown only when it can be read: otherwise it says why.
 * The invitation is sent only when the guest policy allows it and the permission is granted;
 * otherwise the guest is recorded and the page says it wasn't sent.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardPaste, Download, Link2, MailPlus, Plus, RefreshCw, Trash2, Upload, UserPlus, Users } from 'lucide-react'

import {
  changeGuestSponsors,
  checkGuests,
  enrolGuests,
  getDirectoryGuests,
  getGuest,
  getGuests,
  getMyGuestRequests,
  inviteGuest,
  getInvitationLink,
  deleteGuestRecord,
  disableGuest,
  enableGuest,
  submitGuestRequest,
  type CheckedRow,
  type DirectoryGuest,
  type GovernedGuest,
  type GuestRequest,
  type GuestRow,
} from '@/lib/api/lifecycle'
import { SponsorChangeCard } from '@/components/shared/lifecycle/sponsor-change-card'
import { lifecycleTarget, openDetail, setLifecycleTarget, type DetailOrigin } from '@/lib/lifecycle-target'

const GUEST_USERS: DetailOrigin = { view: 'guest-users', label: 'Guest Users', section: 'Lifecycle' }
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { CountTabs, ListSearch } from '@/components/shared/list-page'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useCurrentUser } from '@/hooks/use-current-user'
import { forgetCounters } from '@/hooks/use-counters'
import { GuestRequestCard } from '@/components/shared/lifecycle/guest-request-card'
import {
  ActionError,
  EmptyNote,
  Figure,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  errorText,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'
import { AccessFollowUps, AccessPaths, CoverageNote, PrimarySponsorField, SignInValue, SponsorField, day, invitationText, renewalTone, selectClass } from '@/components/shared/lifecycle/common'
import { independentApprovalText } from '@/components/shared/approvals/approval-rules'

const STATUSES = ['', 'Renewal Due', 'Renewal Pending', 'Renewal Overdue', 'Active', 'Invitation not sent']
const MAX_ROWS = 200

let rowSeq = 0
const blankRow = (): GuestRow => ({
  key: `r${++rowSeq}`,
  firstName: '',
  lastName: '',
  displayName: '',
  email: '',
  organisation: '',
  primarySponsor: '',
  secondarySponsor: '',
})

// --- the list ------------------------------------------------------------------------------------------------

/** The guest's account in Entra ID as RENORYS knows it; a disablement not carried out reads "pending". */
function accountText(g: GovernedGuest): { text: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  const kinds = new Set(g.flags.map((f) => f.kind))
  if (kinds.has('disable-failed')) return { text: 'Disabling failed', tone: 'danger' }
  if (kinds.has('disable-pending')) return { text: 'Disable pending', tone: 'warning' }
  if (g.enabled === false) return { text: 'Disabled', tone: 'danger' }
  if (g.enabled === true) return { text: 'Enabled', tone: 'success' }
  return { text: g.invitation === 'Not sent' || !g.userId ? 'No account yet' : 'Created; not read yet', tone: 'neutral' }
}

export function GuestUsersPage({ navigate }: { navigate: Navigate }) {
  const [mode, setMode] = useState<'list' | 'new'>(() => (lifecycleTarget('guest-users') === 'new' ? 'new' : 'list'))
  useEffect(() => {
    // Opened on "new request" once; a later visit opens the list.
    if (lifecycleTarget('guest-users') === 'new') setLifecycleTarget('guest-users', '')
  }, [])
  if (mode === 'new') return <NewGuestRequest onDone={() => setMode('list')} />
  return <GuestList navigate={navigate} onNew={() => setMode('new')} />
}

function GuestList({ navigate, onNew }: { navigate: Navigate; onNew: () => void }) {
  const [scope, setScope] = useState<'mine' | 'all'>('mine')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const { data, error, loading, reload } = useLoad((signal) => getGuests(scope, q.trim(), status, signal))
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(reload, 250)
    return () => clearTimeout(t)
  }, [scope, q, status, reload])
  // Opened on one guest (a notification's link): once; a later visit opens the list.
  const [open, setOpen] = useState<string | null>(() => {
    const target = lifecycleTarget('guest-users')
    return target && target !== 'new' ? target : null
  })
  useEffect(() => setLifecycleTarget('guest-users', ''), [])
  const [enrolling, setEnrolling] = useState(false)
  const rows = data?.items ?? []
  const due = rows.filter((g) => g.renewalOpen).length
  const overdue = rows.filter((g) => g.renewalStatus === 'Renewal Overdue').length
  const notSent = rows.filter((g) => g.invitation === 'Not sent').length
  const attention = rows.filter((g) => g.flags.length > 0).length

  return (
    <GovernancePage
      title="Guest Users"
      description="Register guests from outside your organisation, one or many at a time, and manage the guests you sponsor: their sponsors, invitation, account and renewal. Workspace access for existing guests stays in Guest Access."
      actions={
        <>
          <RefreshButton onClick={reload} loading={loading} />
          {data?.isAdmin && (
            <Button variant="outline" onClick={() => setEnrolling(true)} data-testid="guest-enrol-open">
              <Users className="size-4" aria-hidden /> Bring in existing guests
            </Button>
          )}
          <Button size="lg" onClick={onNew} data-testid="guest-new-request">
            <UserPlus className="size-4" aria-hidden /> Create Guest Users
          </Button>
        </>
      }
      error={error}
      testId="guest-users-page"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label={scope === 'all' ? 'Governed guests' : 'Guests you sponsor'} value={data ? rows.length : null} />
        <Figure
          label="Renewal open"
          value={data ? due : null}
          hint={data && overdue > 0 ? `${overdue} overdue` : undefined}
          tone={overdue > 0 ? 'danger' : due > 0 ? 'warning' : undefined}
        />
        <Figure
          label="Invitation not sent"
          value={data ? notSent : null}
          tip="A guest is recorded when the request is approved. The invitation is sent only when the guest policy allows it and RENORYS has the permission to invite."
        />
        <Figure label="Need attention" value={data ? attention : null} tone={attention > 0 ? 'warning' : undefined} tip="A sponsor who has left or been disabled, or a renewal that was escalated." />
      </div>

      {data && !data.policy.invitations && (
        <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[13px] text-foreground/90" data-testid="guest-invitations-off">
          Invitations are switched off in the guest policy. Approved guests are recorded with their sponsors and can be
          invited later; no email is sent to them yet.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {data?.isAdmin ? (
          <CountTabs
            label="Which guests"
            value={scope}
            onChange={setScope}
            tabs={[
              { id: 'mine', label: 'Sponsored by me', count: scope === 'mine' ? rows.length : 0 },
              { id: 'all', label: 'All guests', count: scope === 'all' ? rows.length : 0 },
            ]}
          />
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <select className={selectClass.replace('w-full', 'w-48')} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s || 'Any status'}
              </option>
            ))}
          </select>
          <ListSearch value={q} onChange={setQ} label="Find a guest" placeholder="Name, email, organisation or sponsor" />
        </div>
      </div>

      {loading && !data && <LoadingRows rows={4} />}
      {data && rows.length === 0 && (
        <EmptyNote>
          {q || status
            ? 'No guest matches these filters.'
            : scope === 'mine'
              ? 'You don’t sponsor a guest yet. Register one with Create Guest Users.'
              : 'No guest is governed in RENORYS yet.'}
        </EmptyNote>
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Guest</TableHead>
                <TableHead className="hidden lg:table-cell">Organisation</TableHead>
                <TableHead className="hidden md:table-cell">Sponsors</TableHead>
                <TableHead>Invitation</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Renewal</TableHead>
                <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((g) => {
                const inv = invitationText(g.invitation)
                const acct = accountText(g)
                return (
                  <TableRow key={g.id} data-testid="guest-user-row">
                    <TableCell className="max-w-[16rem]">
                      <button type="button" className="block max-w-full truncate text-left font-medium text-primary hover:underline" onClick={() => setOpen(g.id)}>
                        {g.displayName}
                      </button>
                      <span className="block truncate text-xs text-muted-foreground">{g.email}</span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">{g.organisation || '—'}</TableCell>
                    <TableCell className="hidden text-xs md:table-cell">
                      <span className="block">{shortUpn(g.primarySponsor)}</span>
                      <span className="block text-muted-foreground">{g.secondarySponsor ? shortUpn(g.secondarySponsor) : 'No secondary sponsor'}</span>
                    </TableCell>
                    <TableCell>
                      <StatusIndicator tone={inv.tone}>{inv.text}</StatusIndicator>
                    </TableCell>
                    <TableCell data-testid="guest-account-status">
                      <StatusIndicator tone={acct.tone}>{acct.text}</StatusIndicator>
                    </TableCell>
                    <TableCell>
                      <StatusIndicator tone={renewalTone(g.renewalStatus)}>{g.renewalStatus}</StatusIndicator>
                      <span className="block text-xs tabular-nums text-muted-foreground">Due {day(g.nextRenewalDue)}</span>
                      {g.workspaceCount !== undefined && (
                        <span className="block text-xs tabular-nums text-muted-foreground" data-testid="guest-workspace-count">
                          {g.workspaceCount === 1 ? '1 workspace' : `${g.workspaceCount} workspaces`}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {g.renewalOpen && g.isSponsor && (
                          <Button size="sm" onClick={() => openDetail(navigate, 'guest-renewal', g.id, GUEST_USERS)} data-testid="guest-renew">
                            Renew
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => setOpen(g.id)}>
                          Details
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <MyGuestRequests />

      <GuestDetails
        id={open}
        onClose={() => setOpen(null)}
        onChanged={reload}
        navigate={navigate}
        admin={Boolean(data?.isAdmin)}
        disableEnforced={Boolean(data?.policy.disableEnforced)}
      />
      {data?.isAdmin && <EnrolDialog open={enrolling} onClose={() => setEnrolling(false)} onDone={reload} />}
    </GovernancePage>
  )
}

// --- the person's own guest requests ----------------------------------------------------------------------------

/**
 * The guest creation requests this person made, whatever their status: waiting for a sponsor, approved
 * with an invitation not sent (and why), rejected or cancelled. The same requests are in My Tasks → My
 * Requests; opening one shows its stages, decisions and each guest's result.
 */
function MyGuestRequests() {
  const { data, reload } = useLoad(getMyGuestRequests)
  const [open, setOpen] = useState<string | null>(null)
  const items = data?.items ?? []
  if (!data || items.length === 0) return null
  return (
    <section className="flex flex-col gap-2" aria-label="Your guest requests" data-testid="my-guest-requests">
      <h3 className="text-sm font-medium text-foreground">Your guest requests · {items.length}</h3>
      <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Guests</TableHead>
              <TableHead className="hidden md:table-cell">Submitted</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">Waiting on · result</TableHead>
              <TableHead className="text-right"><span className="sr-only">Open</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((r) => {
              const waiting = r.stages.find((s) => s.current && !s.decision)
              const problem = r.guests.find((g) => g.result && !['Invited', 'Awaiting approval'].includes(g.status))
              return (
                <TableRow key={r.id} data-testid="my-guest-request-row">
                  <TableCell>
                    <span className="block max-w-[18rem] truncate font-medium" title={r.guests.map((g) => g.email).join(', ')}>
                      {r.guests.map((g) => g.displayName || g.email).join(', ')}
                    </span>
                    <span className="block font-mono text-xs text-muted-foreground">{r.id}</span>
                  </TableCell>
                  <TableCell className="hidden tabular-nums md:table-cell">{formatWhen(r.createdAt)}</TableCell>
                  <TableCell>
                    <StatusIndicator tone={r.status === 'Awaiting Approval' || r.status.startsWith('Completed with') ? 'warning' : r.status === 'Completed' ? 'success' : r.status === 'Rejected' ? 'danger' : 'neutral'}>
                      {r.status}
                    </StatusIndicator>
                  </TableCell>
                  <TableCell className="hidden max-w-[22rem] lg:table-cell">
                    <span className="block truncate text-[13px] text-muted-foreground" title={problem?.result ?? undefined} data-testid="my-guest-request-next">
                      {waiting ? `Waiting on ${waiting.approver}` : problem ? `${problem.status}: ${problem.result}` : '—'}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setOpen(r.id)}>Open</Button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="my-guest-request-details">
          <DialogHeader>
            <DialogTitle>Guest request</DialogTitle>
            <DialogDescription>Its stages, decisions and each guest’s result.</DialogDescription>
          </DialogHeader>
          {open && <GuestRequestCard id={open} onDone={() => { reload(); forgetCounters() }} />}
        </DialogContent>
      </Dialog>
    </section>
  )
}

// --- one guest -------------------------------------------------------------------------------------------------

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words text-foreground [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

function GuestDetails({
  id,
  onClose,
  onChanged,
  navigate,
  admin,
  disableEnforced,
}: {
  id: string | null
  onClose: () => void
  onChanged: () => void
  navigate: Navigate
  admin: boolean
  disableEnforced: boolean
}) {
  const [guest, setGuest] = useState<GovernedGuest | null>(null)
  const [asking, setAsking] = useState<'disable' | 'enable' | 'delete' | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [askWhy, setAskWhy] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [primary, setPrimary] = useState('')
  const [secondary, setSecondary] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setGuest(null)
    setError(null)
    setEditing(false)
    setNotice(null)
    setAsking(null)
    setLink(null)
    if (!id) return
    const controller = new AbortController()
    getGuest(id, controller.signal)
      .then((g) => {
        setGuest(g)
        setPrimary(g.primarySponsor)
        setSecondary(g.secondarySponsor)
      })
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "Couldn't read this guest.")))
    return () => controller.abort()
  }, [id])

  const act = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      onChanged()
    } catch (cause) {
      setError(errorText(cause, "That didn't work."))
    } finally {
      setBusy(false)
    }
  }

  const inv = invitationText(guest?.invitation)
  return (
    <Dialog open={id !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="guest-details">
        <DialogHeader>
          <DialogTitle>{guest?.displayName ?? 'Guest'}</DialogTitle>
          <DialogDescription>{guest?.email}</DialogDescription>
        </DialogHeader>
        {!guest && !error && <LoadingRows rows={3} />}
        {guest && (
          <>
            {guest.pendingActions.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="Waiting">
                {guest.pendingActions.map((p) => (
                  <li key={p}>
                    <StatusIndicator tone="warning" pill>{p}</StatusIndicator>
                  </li>
                ))}
              </ul>
            )}
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              <Fact label="Organisation">{guest.organisation || '—'}</Fact>
              <Fact label="Invitation"><StatusIndicator tone={inv.tone}>{inv.text}</StatusIndicator></Fact>
              <Fact label="Primary sponsor">{guest.primarySponsor}</Fact>
              <Fact label="Secondary sponsor">{guest.secondarySponsor || 'None'}</Fact>
              <Fact label="Account">
                {guest.enabled === true
                  ? 'Enabled'
                  : guest.enabled === false
                    ? 'Disabled'
                    : guest.userId
                      ? 'Created in Entra ID; state not read yet'
                      : 'Not created yet'}
              </Fact>
              {guest.userId && <Fact label="Entra object ID"><span className="font-mono text-xs" data-testid="guest-object-id">{guest.userId}</span></Fact>}
              {guest.graphInvitation && (
                <Fact label="Microsoft Graph answer">
                  <span data-testid="guest-graph-invitation">
                    {guest.graphInvitation.resend ? 'Resent' : 'Sent'} {formatWhen(guest.graphInvitation.at)} · status {guest.graphInvitation.status}
                    {guest.graphInvitation.invitationId ? ` · invitation ${guest.graphInvitation.invitationId}` : ''}. Microsoft sends the email from
                    invites@microsoft.com; its delivery isn’t reported to RENORYS.
                  </span>
                </Fact>
              )}
              <Fact label="Last successful sign-in"><SignInValue guest={guest} /></Fact>
              <Fact label="Renewal">
                <StatusIndicator tone={renewalTone(guest.renewalStatus)}>{guest.renewalStatus}</StatusIndicator> · due {day(guest.nextRenewalDue)}
              </Fact>
              <Fact label="Last renewed">{guest.lastRenewedAt ? formatWhen(guest.lastRenewedAt) : 'Not yet'}</Fact>
              <Fact label="Why they have access">{guest.justification || '—'}</Fact>
              <Fact label="Recorded">{formatWhen(guest.createdAt)} · {guest.source}</Fact>
            </dl>

            <section className="flex flex-col gap-1.5" aria-label="Workspaces">
              <h3 className="text-xs font-medium text-foreground">Workspaces they can reach ({(guest.workspaces ?? []).length})</h3>
              {guest.workspaceCoverage && <CoverageNote text={guest.workspaceCoverage} />}
              {(guest.workspaces ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">This guest reaches none of the workspaces registered in RENORYS.</p>
              ) : (
                <ul className="flex flex-col gap-1 text-[13px]">
                  {(guest.workspaces ?? []).map((w) => (
                    <li key={w.workspaceId} className="rounded-md bg-muted/40 px-3 py-1.5">
                      <span className="font-medium">{w.name}</span> · {w.type} · {w.classification} · owners {w.owners.map(shortUpn).join(', ') || '—'}
                      <AccessPaths paths={w.paths} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <AccessFollowUps items={guest.accessFollowUps ?? []} />

            {guest.sponsorChange && (
              <section className="flex flex-col gap-1.5 rounded-md border border-warning/40 p-3" aria-label="Sponsor change">
                <h3 className="text-xs font-medium text-foreground">Sponsor change</h3>
                <SponsorChangeCard
                  id={guest.sponsorChange.id}
                  initial={guest.sponsorChange}
                  onDone={() => {
                    onChanged()
                    getGuest(guest.id).then(setGuest).catch(() => undefined)
                  }}
                />
              </section>
            )}

            {editing && (
              <section className="flex flex-col gap-2 rounded-md border border-border p-3" aria-label="Change sponsors" data-testid="guest-sponsors-form">
                <SponsorField label="Primary sponsor" value={primary} onChange={setPrimary} />
                <SponsorField label="Secondary sponsor" value={secondary} onChange={setSecondary} />
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={1000} aria-label="Reason" placeholder="Why the sponsors change (at least 10 characters)" />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
                  <Button
                    size="sm"
                    disabled={busy || !primary || !secondary || reason.trim().length < 10}
                    onClick={() =>
                      act(async () => {
                        const g = await changeGuestSponsors(guest.id, primary, secondary, reason.trim())
                        setGuest({ ...guest, ...g })
                        setEditing(false)
                        setReason('')
                        setNotice(
                          'Sponsor change requested. Both nominated sponsors are asked to approve; the sponsors change once both have.',
                        )
                      })
                    }
                  >
                    Save sponsors
                  </Button>
                </div>
              </section>
            )}

            {guest.events.length > 0 && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer text-primary">History ({guest.events.length})</summary>
                <ol className="mt-1.5 flex flex-col gap-1">
                  {[...guest.events].reverse().map((e, i) => (
                    <li key={i}>
                      {formatWhen(e.at)} · {shortUpn(e.actor)} · {e.action}
                      {e.detail ? ` — ${e.detail}` : ''}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        )}
        {asking && guest && (
          <section className="flex flex-col gap-2 rounded-md border border-border p-3" aria-label={asking === 'delete' ? 'Delete record' : asking === 'disable' ? 'Disable account' : 'Re-enable account'} data-testid="guest-enable-form">
            <p className="text-xs text-muted-foreground">
              {asking === 'delete'
                ? 'This guest was never created in Entra ID. Their RENORYS record is deleted; its history is kept in the audit log, and the request that created it records the deletion.'
                : asking === 'disable'
                  ? 'The account is disabled and can be re-enabled after the guest is renewed. Disabling it yourself starts no recovery period and never leads to deletion.'
                  : 'Re-enabling needs the guest to be renewed first.'}{' '}
              {asking === 'delete' || disableEnforced ? '' : 'Carrying this out in Entra ID is switched off in the lifecycle policy, so it is recorded only.'}
            </p>
            <Textarea value={askWhy} onChange={(e) => setAskWhy(e.target.value)} rows={2} maxLength={1000} aria-label="Reason" placeholder="Why (at least 10 characters)" />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setAsking(null)} disabled={busy}>Cancel</Button>
              <Button
                size="sm"
                disabled={busy || askWhy.trim().length < 10}
                onClick={() =>
                  act(async () => {
                    if (asking === 'delete') {
                      await deleteGuestRecord(guest.id, askWhy.trim())
                      setAsking(null)
                      setAskWhy('')
                      onClose()
                      return
                    }
                    const g = asking === 'disable' ? await disableGuest(guest.id, askWhy.trim()) : await enableGuest(guest.id, askWhy.trim())
                    setGuest({ ...guest, ...g })
                    setAsking(null)
                    setAskWhy('')
                    setNotice(asking === 'disable' ? 'Recorded. The sponsors were told.' : 'Re-enabled.')
                  })
                }
                data-testid="guest-enable-submit"
              >
                {asking === 'delete' ? 'Delete record' : asking === 'disable' ? 'Disable account' : 'Re-enable account'}
              </Button>
            </div>
          </section>
        )}
        {link && (
          <div className="flex flex-col gap-1" data-testid="guest-link-fallback">
            <p className="text-xs text-muted-foreground">Copy the link below and send it to the guest yourself.</p>
            <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invitation link" className="h-8 rounded-md border border-input bg-muted/40 px-2 font-mono text-xs" />
          </div>
        )}
        {notice && <p className="text-xs text-success-foreground" role="status">{notice}</p>}
        <ActionError message={error} />
        <DialogFooter className="flex-wrap">
          {guest && !editing && (
            <Button variant="outline" onClick={() => setEditing(true)} disabled={busy || !!guest.sponsorChange?.open} data-testid="guest-change-sponsors">
              Change sponsors
            </Button>
          )}
          {guest?.invitation === 'Not sent' && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const out = await inviteGuest(guest.id)
                  setGuest({ ...guest, ...out.guest })
                  setNotice(out.result)
                })
              }
              data-testid="guest-invite"
            >
              <MailPlus className="size-4" aria-hidden /> Send invitation
            </Button>
          )}
          {guest?.invitation === 'PendingAcceptance' && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const out = await inviteGuest(guest.id)
                  setGuest({ ...guest, ...out.guest })
                  setNotice(out.result)
                })
              }
              data-testid="guest-resend"
            >
              <MailPlus className="size-4" aria-hidden /> Resend invitation
            </Button>
          )}
          {guest?.invitation === 'PendingAcceptance' && guest.userId && (
            <Button
              variant="outline"
              disabled={busy}
              title="For when the email doesn't arrive: the link works only for the invited address. Its issue is recorded."
              onClick={() =>
                act(async () => {
                  const out = await getInvitationLink(guest.id)
                  setLink(null)
                  try {
                    await navigator.clipboard.writeText(out.url)
                  } catch {
                    setLink(out.url)
                  }
                  setNotice(`Invitation link copied. It works only for ${out.email}: send it to the guest yourself. Its issue was recorded.`)
                })
              }
              data-testid="guest-copy-link"
            >
              <Link2 className="size-4" aria-hidden /> Copy invitation link
            </Button>
          )}
          {guest && !guest.userId && (
            <Button variant="outline" disabled={busy} onClick={() => setAsking('delete')} data-testid="guest-delete-record">
              <Trash2 className="size-4" aria-hidden /> Delete record
            </Button>
          )}
          {guest && admin && guest.enabled !== false && !guest.pendingActions.some((p) => p.startsWith('Disable')) && (
            <Button variant="outline" disabled={busy} onClick={() => setAsking('disable')} data-testid="guest-disable">
              Disable account
            </Button>
          )}
          {guest && admin && (guest.enabled === false || guest.pendingActions.some((p) => p.startsWith('Disabl'))) && (
            <Button variant="outline" disabled={busy} onClick={() => setAsking('enable')} data-testid="guest-enable">
              Re-enable account
            </Button>
          )}
          {guest?.renewalOpen && guest.isSponsor && (
            <Button onClick={() => openDetail(navigate, 'guest-renewal', guest.id, GUEST_USERS)}>Renew</Button>
          )}
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// --- new guest request ------------------------------------------------------------------------------------------

/** Addresses from pasted text or a CSV: `email`, or `email, first name, last name, organisation`. */
function parseRows(text: string): GuestRow[] {
  const out: GuestRow[] = []
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ''))
    const emails = cells.filter((c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c))
    if (emails.length === 0) continue
    if (emails.length > 1) {
      // A list of addresses on one line.
      emails.forEach((e) => out.push({ ...blankRow(), email: e.toLowerCase() }))
      continue
    }
    const [email, firstName = '', lastName = '', organisation = ''] = [emails[0], ...cells.filter((c) => c !== emails[0])]
    out.push({ ...blankRow(), email: email.toLowerCase(), firstName, lastName, organisation })
  }
  return out
}

/** The columns a guest CSV file holds, in the order they are read. The header row itself is skipped (it has no address). */
export const GUEST_CSV_HEADER = 'Email,First name,Last name,Organisation'

/** A blank CSV file with the supported column names, to fill in and upload. */
function downloadGuestCsvTemplate() {
  const blob = new Blob([`${GUEST_CSV_HEADER}\r\n`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'guest-upload-template.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function NewGuestRequest({ onDone }: { onDone: () => void }) {
  const { user: me } = useCurrentUser()
  const [rows, setRows] = useState<GuestRow[]>(() => [blankRow()])
  const [primary, setPrimary] = useState('')
  // The requester is the Primary sponsor without being asked; Edit nominates another person.
  const proposed = useRef(false)
  useEffect(() => {
    if (me?.upn && !me.guest && !me.nominationBlocked && !proposed.current) {
      proposed.current = true
      setPrimary((p) => p || me.upn)
    }
  }, [me?.upn])
  const [secondary, setSecondary] = useState('')
  const [own, setOwn] = useState<Set<string>>(new Set())
  const [why, setWhy] = useState('')
  const [checked, setChecked] = useState<Record<string, CheckedRow>>({})
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<GuestRequest | null>(null)
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const file = useRef<HTMLInputElement>(null)

  // Shared sponsors fill every row that doesn't name its own.
  const effective = useMemo(
    () => rows.map((r) => (own.has(r.key) ? r : { ...r, primarySponsor: primary, secondarySponsor: secondary })),
    [rows, own, primary, secondary],
  )
  const filled = effective.filter((r) => r.email.trim() || r.firstName.trim() || r.lastName.trim())

  useEffect(() => {
    if (filled.length === 0) {
      setChecked({})
      return
    }
    const controller = new AbortController()
    const t = setTimeout(() => {
      setChecking(true)
      checkGuests(filled, controller.signal)
        .then((r) => setChecked(Object.fromEntries(r.rows.map((c) => [c.key, c]))))
        .catch(() => undefined)
        .finally(() => !controller.signal.aborted && setChecking(false))
    }, 450)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
    // A change to any row or sponsor checks them all again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(filled)])

  const problems = filled.reduce((n, r) => n + (checked[r.key]?.problems.length ?? 0), 0)
  const ready = filled.length > 0 && problems === 0 && !checking && why.trim().length >= 10 && filled.every((r) => checked[r.key])

  const update = (key: string, patch: Partial<GuestRow>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const add = (more: GuestRow[]) =>
    setRows((all) => {
      const kept = all.filter((r) => r.email.trim() || r.firstName.trim() || r.lastName.trim())
      return [...kept, ...more].slice(0, MAX_ROWS)
    })

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      setDone(await submitGuestRequest(filled, why.trim()))
      // My Tasks → My Requests and its counter show the request at once.
      forgetCounters()
    } catch (cause) {
      setError(errorText(cause, "Couldn't send the request."))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <GovernancePage title="Guest request sent" description="The sponsors other than you approve it; you are told when the guests are registered." testId="guest-request-done">
        <Alert>
          <MailPlus />
          <AlertTitle>
            {done.count} guest{done.count === 1 ? '' : 's'} · {done.status}
          </AlertTitle>
          <AlertDescription>
            Waiting on {done.stages.find((s) => s.current)?.approver ?? 'the approvers'}. You’ll find it under My Tasks → My Requests, and
            you’ll be told when it is decided. Nothing is sent to the guests until it is approved.
          </AlertDescription>
        </Alert>
        <div>
          <Button onClick={onDone}>Back to Guest Users</Button>
        </div>
      </GovernancePage>
    )
  }

  return (
    <GovernancePage
      title="Create Guest Users"
      description="Register one guest or many from outside your organisation. Each needs a Primary and a Secondary sponsor, two different people; you are the Primary sponsor unless you nominate someone else."
      actions={<Button variant="outline" onClick={onDone}>Cancel</Button>}
      testId="guest-request-page"
    >
      <section className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4" aria-label="Sponsors">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Sponsors</h2>
          <p className="text-xs text-muted-foreground">
            Both are required and must be different people. They answer for these guests and confirm their access at each renewal. You
            are the Primary sponsor unless you nominate someone else with Edit. {independentApprovalText('sponsors')} They
            apply to every guest below unless a guest names their own.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <PrimarySponsorField me={me} value={primary} onChange={setPrimary} testId="shared-primary" />
          <SponsorField label="Secondary sponsor" value={secondary} onChange={setSecondary} testId="shared-secondary" />
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4" aria-label="Guests">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Guests ({filled.length})</h2>
            <p className="text-xs text-muted-foreground">
              Each row is checked as you type. {checking ? 'Checking…' : problems > 0 ? `${problems} thing${problems === 1 ? '' : 's'} to fix.` : filled.length > 0 ? 'Every row is ready.' : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setPasting((p) => !p)} data-testid="guest-paste-open">
              <ClipboardPaste className="size-4" aria-hidden /> Paste addresses
            </Button>
            <Button size="sm" variant="outline" onClick={() => file.current?.click()}>
              <Upload className="size-4" aria-hidden /> From a CSV file
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={downloadGuestCsvTemplate}
              title={`A CSV file with the columns ${GUEST_CSV_HEADER.split(',').join(', ')}. Only Email is required.`}
              data-testid="guest-csv-template"
            >
              <Download className="size-4" aria-hidden /> Download CSV template
            </Button>
            <input
              ref={file}
              type="file"
              accept=".csv,text/csv,text/plain"
              className="hidden"
              aria-label="CSV file of guests"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (f) add(parseRows(await f.text()))
                e.target.value = ''
              }}
            />
            <Button size="sm" onClick={() => add([blankRow()])} disabled={rows.length >= MAX_ROWS} data-testid="guest-add-row">
              <Plus className="size-4" aria-hidden /> Add a guest
            </Button>
          </div>
        </div>

        {pasting && (
          <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-3">
            <Textarea
              rows={4}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              aria-label="Addresses to add"
              placeholder={'One guest per line: email, or email, first name, last name, organisation'}
              data-testid="guest-paste"
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setPasting(false)}>Cancel</Button>
              <Button
                size="sm"
                onClick={() => {
                  add(parseRows(pasted))
                  setPasted('')
                  setPasting(false)
                }}
                disabled={!pasted.trim()}
                data-testid="guest-paste-add"
              >
                Add these
              </Button>
            </div>
          </div>
        )}

        <ol className="flex flex-col gap-2" aria-label="Guests in this request">
          {rows.map((r, i) => {
            const c = checked[r.key]
            const separate = own.has(r.key)
            return (
              <li key={r.key} className="flex flex-col gap-2 rounded-md border border-border/70 px-3 py-2.5" data-testid="guest-request-row">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.6fr_1fr_auto]">
                  <Input value={r.firstName} onChange={(e) => update(r.key, { firstName: e.target.value })} placeholder="First name" aria-label={`First name, guest ${i + 1}`} maxLength={64} />
                  <Input value={r.lastName} onChange={(e) => update(r.key, { lastName: e.target.value })} placeholder="Last name" aria-label={`Last name, guest ${i + 1}`} maxLength={64} />
                  <Input value={r.email} onChange={(e) => update(r.key, { email: e.target.value.trim() })} placeholder="Email address" type="email" aria-label={`Email, guest ${i + 1}`} maxLength={254} data-testid="guest-email" />
                  <Input value={r.organisation} onChange={(e) => update(r.key, { organisation: e.target.value })} placeholder="Organisation" aria-label={`Organisation, guest ${i + 1}`} maxLength={128} />
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove guest ${i + 1}`}
                    onClick={() => setRows((all) => (all.length === 1 ? [blankRow()] : all.filter((x) => x.key !== r.key)))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <Checkbox
                    checked={separate}
                    onCheckedChange={(v) =>
                      setOwn((s) => {
                        const next = new Set(s)
                        if (v) {
                          next.add(r.key)
                          update(r.key, { primarySponsor: primary, secondarySponsor: secondary })
                        } else next.delete(r.key)
                        return next
                      })
                    }
                  />
                  Different sponsors for this guest
                </label>
                {separate && (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    <PrimarySponsorField me={me} value={r.primarySponsor} onChange={(v) => update(r.key, { primarySponsor: v })} />
                    <SponsorField label="Secondary sponsor" value={r.secondarySponsor} onChange={(v) => update(r.key, { secondarySponsor: v })} />
                  </div>
                )}
                {c && c.problems.length > 0 && (
                  <ul className="flex flex-col gap-0.5 text-xs text-destructive" data-testid="guest-row-problems">
                    {c.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
                {c && c.notes.length > 0 && (
                  <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                    {c.notes.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
                {c && c.problems.length === 0 && (r.email || r.firstName) && (
                  <span className="text-xs text-success-foreground" data-testid="guest-row-ok">Ready</span>
                )}
              </li>
            )
          })}
        </ol>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" aria-label="Business justification">
        <h2 className="text-sm font-semibold text-foreground">Why they need access</h2>
        <Textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={3} maxLength={2000} aria-label="Business justification" placeholder="The engagement or project, and what they will work on (at least 10 characters)" data-testid="guest-justification" />
      </section>

      <ActionError message={error} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="text-xs text-muted-foreground">Nothing is sent to the guests until the request is approved.</span>
        <Button onClick={submit} disabled={!ready || busy} data-testid="guest-request-submit">
          {busy ? 'Sending…' : `Send request for ${filled.length} guest${filled.length === 1 ? '' : 's'}`}
        </Button>
      </div>
    </GovernancePage>
  )
}

// --- administrators: existing directory guests --------------------------------------------------------------

function EnrolDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('')
  const [items, setItems] = useState<DirectoryGuest[] | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [primary, setPrimary] = useState('')
  const [secondary, setSecondary] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const t = setTimeout(() => {
      getDirectoryGuests(q.trim(), controller.signal)
        .then((r) => setItems(r.items))
        .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "Couldn't read the directory's guests.")))
    }, 250)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [open, q])
  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await enrolGuests([...chosen], primary, secondary, reason.trim())
      setChosen(new Set())
      setReason('')
      onDone()
      onClose()
    } catch (cause) {
      setError(errorText(cause, "Couldn't bring these guests in."))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="guest-enrol">
        <DialogHeader>
          <DialogTitle>Bring in existing guests</DialogTitle>
          <DialogDescription>
            Guests already in your organisation’s directory that RENORYS doesn’t govern yet. Name their sponsors; their first renewal is set by the guest policy. Their accounts aren’t changed.
          </DialogDescription>
        </DialogHeader>
        <ListSearch value={q} onChange={setQ} label="Find a guest in the directory" placeholder="Name or email" />
        {!items && !error && <LoadingRows rows={3} />}
        {items && items.length === 0 && <EmptyNote>No ungoverned guest matches.</EmptyNote>}
        {items && items.length > 0 && (
          <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto" aria-label="Directory guests">
            {items.map((g) => (
              <li key={g.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-muted/50">
                  <Checkbox
                    checked={chosen.has(g.id)}
                    onCheckedChange={(v) =>
                      setChosen((s) => {
                        const next = new Set(s)
                        if (v) next.add(g.id)
                        else next.delete(g.id)
                        return next
                      })
                    }
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{g.displayName}</span> · {g.email}
                  </span>
                  <span className="text-xs text-muted-foreground">{invitationText(g.invitation).text}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <SponsorField label="Primary sponsor" value={primary} onChange={setPrimary} />
          <SponsorField label="Secondary sponsor" value={secondary} onChange={setSecondary} />
        </div>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={1000} aria-label="Reason" placeholder="Why these guests are brought under sponsorship (at least 10 characters)" />
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || chosen.size === 0 || !primary || reason.trim().length < 10}>
            <RefreshCw className="size-4" aria-hidden /> Bring in {chosen.size || ''} guest{chosen.size === 1 ? '' : 's'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
