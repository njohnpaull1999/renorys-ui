'use client'

/**
 * Administration → Workspace renewal and ownership (both themes; Service Administrators).
 *
 * Every governed workspace (created through RENORYS or registered by an administrator) with its
 * renewal and ownership state, read from RENORYS's own records (the workspace inventory, review
 * history, owner validity and lock records): nothing is read from Microsoft 365 when the page
 * loads. Counters double as filters: upcoming and overdue renewals, invalid owners, no valid
 * owners, locked. Opening a workspace offers the administrator's actions: check its owners now,
 * escalate what is outstanding, arrange a replacement for an invalid owner (recorded in RENORYS
 * only), and lock it, each with a reason and audited. Only a Service Administrator unlocks a
 * workspace, against a ticket from the customer's Service Desk with a justification: temporary while a
 * renewal or owner replacement is outstanding (it locks again automatically), and may override the
 * ownership approval to assign a replacement owner and unlock in one step.
 */

import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Lock, RefreshCw, ShieldAlert, Unlock, UserX } from 'lucide-react'

import {
  checkOwnersNow,
  escalateWorkspace,
  getOversight,
  getOversightRow,
  lockWorkspace,
  overrideOwner,
  remediateOwner,
  unlockWorkspace,
  type OwnerCheck,
  type Oversight,
  type OversightRow,
  type OversightView,
} from '@/lib/api/lifecycle'
import { cn } from '@/lib/utils'
import { lifecycleTarget, returnTo, setLifecycleTarget, setReturnTo } from '@/lib/lifecycle-target'
import { RETURN_LABELS } from '@/components/shared/workspace-navigation'
import { ReturnLink } from '@/components/shared/governance/workspace-violations'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { CountTabs, ListSearch } from '@/components/shared/list-page'
import { StatusIndicator } from '@/components/shared/status'
import { ActionError, Figure, GovernancePage, LoadingRows, RefreshButton, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { SponsorField, day, renewalTone } from '@/components/shared/lifecycle/common'

const TABS: { id: OversightView; label: string; tone?: 'warning' | 'danger' }[] = [
  { id: 'all', label: 'All' },
  { id: 'upcoming', label: 'Upcoming renewals', tone: 'warning' },
  { id: 'overdue', label: 'Overdue', tone: 'danger' },
  { id: 'invalid-owners', label: 'Invalid owners', tone: 'warning' },
  { id: 'no-valid-owners', label: 'No valid owners', tone: 'danger' },
  { id: 'locked', label: 'Locked', tone: 'danger' },
]

function ownerTone(state: OversightRow['ownerState']) {
  return state === 'none-valid' ? 'danger' : state === 'one-invalid' ? 'warning' : state === 'valid' ? 'success' : 'neutral'
}

function OwnerCell({ owner }: { owner: OwnerCheck | null }) {
  if (!owner) return <span className="text-muted-foreground">—</span>
  return (
    <span className={cn('flex items-center gap-1', owner.valid === false && 'text-destructive')} title={owner.problem ?? owner.upn}>
      {owner.valid === false && <UserX className="size-3.5 shrink-0" aria-hidden />}
      <span className="truncate">{shortUpn(owner.upn)}</span>
      {owner.flag && (
        <span className="shrink-0 text-xs text-warning" title={owner.flag} data-testid="owner-flag">
          · review
        </span>
      )}
    </span>
  )
}

export function WorkspaceOversightPage() {
  const [view, setView] = useState<OversightView>('all')
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<Oversight | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // A corrective action (Policy Violations, a workspace) opens this page on one workspace, and goes back
  // there once the Business Owner is recorded.
  const [open, setOpen] = useState<string | null>(() => {
    const target = lifecycleTarget('workspace-oversight')
    setLifecycleTarget('workspace-oversight', '')
    return target || null
  })
  // Back is offered only when another page opened this one on a workspace (a stale origin is ignored).
  const [back] = useState(() => (open ? returnTo('workspace-oversight') : null))
  const navigate = useShellNavigation()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      getOversight(view, query, offset, controller.signal)
        .then((d) => {
          setData(d)
          setError(null)
        })
        .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "The workspaces couldn't be read.")))
        .finally(() => !controller.signal.aborted && setLoading(false))
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [view, query, offset, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const c = data?.counts

  return (
    <GovernancePage
      title="Workspace renewal and ownership"
      description="Every governed workspace: its renewal, its Business Owners and whether they are still valid, and whether it is locked. For Service Administrators."
      error={error}
      testId="workspace-oversight-page"
      actions={<RefreshButton onClick={reload} loading={loading} />}
    >
      {back && <ReturnLink to={back} label={RETURN_LABELS[back] ?? 'where you were'} />}
      {data && (!data.enforcement.workspaceLock || !data.enforcement.guestDisable) && (
        <Alert data-testid="oversight-enforcement">
          <ShieldAlert />
          <AlertTitle>Locks are held in RENORYS only</AlertTitle>
          <AlertDescription>
            {data.enforcement.workspaceLock
              ? 'Locks are carried out in SharePoint.'
              : 'Carrying out locks in SharePoint is switched off in the lifecycle policy: a locked workspace is reported and escalated, and nothing changes in Microsoft 365 (“Lock pending”).'}{' '}
            Owners were last checked {data.ownersCheckedAt ? formatWhen(data.ownersCheckedAt) : 'not yet'}.
          </AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="oversight-figures">
        <Figure label="Upcoming renewals" value={c?.upcoming ?? null} tone={c?.upcoming ? 'warning' : undefined} />
        <Figure label="Overdue renewals" value={c?.overdue ?? null} tone={c?.overdue ? 'danger' : undefined} />
        <Figure label="Invalid owners" value={c?.['invalid-owners'] ?? null} tone={c?.['invalid-owners'] ? 'warning' : undefined} />
        <Figure label="No valid owners" value={c?.['no-valid-owners'] ?? null} tone={c?.['no-valid-owners'] ? 'danger' : undefined} />
        <Figure label="Locked" value={c?.locked ?? null} tone={c?.locked ? 'danger' : undefined} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CountTabs
          label="Filter"
          value={view}
          onChange={(v) => {
            setView(v)
            setOffset(0)
          }}
          tabs={TABS.map((t) => ({ id: t.id, label: t.label, count: c?.[t.id] ?? 0, tone: t.tone }))}
        />
        <ListSearch
          value={query}
          onChange={(v) => {
            setQuery(v)
            setOffset(0)
          }}
          label="Search workspaces"
          placeholder="Name, URL or division…"
        />
      </div>
      {!data && !error && <LoadingRows rows={6} />}
      {data && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table data-testid="oversight-table">
            <TableHeader>
              <TableRow>
                <TableHead>Workspace</TableHead>
                <TableHead className="hidden 2xl:table-cell">Type · division</TableHead>
                <TableHead>Classification · sharing</TableHead>
                <TableHead>Business Owners</TableHead>
                <TableHead>Renewal</TableHead>
                <TableHead className="hidden lg:table-cell">Invalid</TableHead>
                <TableHead>Lock</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">
                    No workspace matches.
                  </TableCell>
                </TableRow>
              )}
              {data.items.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r.id)} data-testid="oversight-row" data-owner-state={r.ownerState}>
                  <TableCell>
                    <div className="w-52 min-w-0">
                      <button type="button" className="block max-w-full truncate text-left font-medium text-primary hover:underline" title={r.name} onClick={() => setOpen(r.id)}>
                        {r.name}
                      </button>
                      <span className="block truncate text-xs text-muted-foreground" title={r.url ?? undefined}>{r.url ?? '—'}</span>
                      <span className="block truncate text-xs text-muted-foreground 2xl:hidden">{r.type} · {r.division}</span>
                    </div>
                  </TableCell>
                  <TableCell className="hidden 2xl:table-cell">
                    <div className="w-36 min-w-0">
                      <span className="block truncate">{r.type}</span>
                      <span className="block truncate text-xs text-muted-foreground">{r.division}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5">
                      <Badge variant="secondary">{r.classification ?? '—'}</Badge>
                      <span className="text-xs text-muted-foreground">{r.label}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground">Sharing: {r.externalSharing}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex w-40 min-w-0 flex-col gap-0.5">
                      <OwnerCell owner={r.primaryOwner} />
                      <OwnerCell owner={r.secondaryOwner} />
                      <StatusIndicator tone={ownerTone(r.ownerState)}>{r.ownerStateLabel}</StatusIndicator>
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusIndicator tone={renewalTone(r.renewalStatus)}>{r.renewalStatus}</StatusIndicator>
                    <span className="block text-xs tabular-nums text-muted-foreground">Next {day(r.nextRenewal)}</span>
                    <span className="block text-xs tabular-nums text-muted-foreground">Last {day(r.lastRenewal)}</span>
                  </TableCell>
                  <TableCell className="hidden tabular-nums lg:table-cell" title={r.invalidUsersAt ? `Counted ${formatWhen(r.invalidUsersAt)}` : 'Counted when the workspace is next renewed'}>
                    {r.invalidUsers ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="max-w-[12rem]">
                    {r.locked ? (
                      <span className="flex flex-col">
                        <span className="flex items-center gap-1 text-destructive">
                          <Lock className="size-3.5" aria-hidden /> {r.lockStatus.startsWith('Lock pending') ? 'Lock pending' : 'Locked'}
                        </span>
                        <span className="truncate text-xs text-muted-foreground" title={r.lockReasons.join('; ')}>{r.lockReasons.join('; ')}</span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Unlocked</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {data && data.total > data.limit && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          {data.offset + 1}–{Math.min(data.offset + data.limit, data.total)} of {data.total}
          <Button size="sm" variant="outline" disabled={data.offset === 0} onClick={() => setOffset(Math.max(0, data.offset - data.limit))}>
            Previous
          </Button>
          <Button size="sm" variant="outline" disabled={data.offset + data.limit >= data.total} onClick={() => setOffset(data.offset + data.limit)}>
            Next
          </Button>
        </div>
      )}
      <WorkspaceActions
        id={open}
        onClose={() => setOpen(null)}
        onChanged={reload}
        onOwnerRecorded={back ? () => { setReturnTo('workspace-oversight', null); navigate(back) } : undefined}
      />
    </GovernancePage>
  )
}

type Asking = 'escalate' | 'lock' | 'unlock' | { replaces: string | null } | null

function WorkspaceActions({ id, onClose, onChanged, onOwnerRecorded }: {
  id: string | null
  onClose: () => void
  onChanged: () => void
  /** A Business Owner was recorded: back to where the corrective action was opened from. */
  onOwnerRecorded?: () => void
}) {
  const [row, setRow] = useState<OversightRow | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState<Asking>(null)
  const [text, setText] = useState('')
  const [who, setWho] = useState('')
  const [ticket, setTicket] = useState('')
  const [days, setDays] = useState<number | ''>('')
  const [alsoUnlock, setAlsoUnlock] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setRow(null)
    setError(null)
    setAsking(null)
    setNotice(null)
    if (!id) return
    const controller = new AbortController()
    getOversightRow(id, controller.signal)
      .then(setRow)
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "Couldn't open the workspace.")))
    return () => controller.abort()
  }, [id])

  /** Runs an action; true when it succeeded. */
  const act = async (fn: () => Promise<OversightRow>, done: string): Promise<boolean> => {
    setBusy(true)
    setError(null)
    try {
      setRow(await fn())
      setAsking(null)
      setText('')
      setWho('')
      setTicket('')
      setDays('')
      setAlsoUnlock(false)
      setNotice(done)
      onChanged()
      return true
    } catch (cause) {
      setError(errorText(cause, "That didn't work."))
      return false
    } finally {
      setBusy(false)
    }
  }

  const invalid = row ? [row.primaryOwner, row.secondaryOwner].filter((o): o is OwnerCheck => !!o && o.valid === false) : []
  const minText = asking === 'lock' || asking === 'unlock' || (asking && typeof asking === 'object') ? 20 : 10
  // An unlock is temporary while a renewal or an owner replacement is still outstanding.
  const temporary = !!row && row.lockReasons.some((r) => r === 'Renewal overdue' || r === 'No valid Business Owners')
  const maxDays = row?.unlockDays?.max ?? 14
  const chosenDays = days === '' ? (row?.unlockDays?.default ?? 3) : days
  const needsTicket = asking === 'unlock' || (typeof asking === 'object' && asking !== null && alsoUnlock)
  const ticketOk = !needsTicket || ticket.trim().length >= 3
  const daysOk = !(needsTicket && temporary) || (chosenDays >= 1 && chosenDays <= maxDays)

  return (
    <Dialog open={id !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="oversight-details">
        <DialogHeader>
          <DialogTitle>{row?.name ?? 'Workspace'}</DialogTitle>
          <DialogDescription>
            {row ? `${row.type} · ${row.division} · ${row.label} (${row.classification ?? 'unclassified'}) · external sharing ${row.externalSharing}` : ''}
          </DialogDescription>
        </DialogHeader>
        {!row && !error && <LoadingRows rows={3} />}
        {row && (
          <div className="flex flex-col gap-3 text-sm">
            {row.url && (
              <a href={row.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                {row.url} <ExternalLink className="size-3" aria-hidden />
              </a>
            )}
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              {[row.primaryOwner, row.secondaryOwner].map((o, i) => (
                <div key={i} className="flex flex-col">
                  <dt className="text-xs text-muted-foreground">{i === 0 ? 'Primary' : 'Secondary'} Business Owner</dt>
                  <dd className={cn(o?.valid === false && 'text-destructive')}>
                    {o ? `${o.upn}${o.valid === false ? ` · ${o.problem}` : ''}` : '—'}
                  </dd>
                </div>
              ))}
              <div className="flex flex-col">
                <dt className="text-xs text-muted-foreground">Renewal</dt>
                <dd>
                  <StatusIndicator tone={renewalTone(row.renewalStatus)}>{row.renewalStatus}</StatusIndicator> · next {day(row.nextRenewal)} · last{' '}
                  {day(row.lastRenewal)}
                </dd>
              </div>
              <div className="flex flex-col">
                <dt className="text-xs text-muted-foreground">Lock</dt>
                <dd className={cn(row.locked && 'text-destructive')}>
                  {row.lockStatus}
                  {row.lockReasons.length ? ` · ${row.lockReasons.join('; ')}` : ''}
                </dd>
              </div>
              {row.temporaryUnlock && (
                <div className="flex flex-col sm:col-span-2" data-testid="oversight-temporary">
                  <dt className="text-xs text-muted-foreground">Temporary unlock</dt>
                  <dd>
                    Until {formatWhen(row.temporaryUnlock.until)} ·{' '}
                    {row.temporaryUnlock.source === 'external'
                      ? 'unlocked in SharePoint outside RENORYS (detected)'
                      : `ticket ${row.temporaryUnlock.ticket} · ${shortUpn(row.temporaryUnlock.by)}`}
                  </dd>
                </div>
              )}
              {row.ownerRemediation && (
                <div className="flex flex-col sm:col-span-2" data-testid="oversight-remediation">
                  <dt className="text-xs text-muted-foreground">Business Owner replacement</dt>
                  <dd className={cn(row.ownerRemediation.expired && 'text-destructive')}>
                    {row.ownerRemediation.expired
                      ? `Deadline passed (${day(row.ownerRemediation.until)}): the locking policy applies`
                      : `To be in place by ${day(row.ownerRemediation.until)}; the workspace stays active meanwhile`}
                  </dd>
                </div>
              )}
            </dl>
            {row.lockNote && <p className="text-xs text-muted-foreground">{row.lockNote}</p>}
            {(row.lockHistory ?? []).length > 0 && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer text-primary">Lock history ({row.lockHistory?.length})</summary>
                <ol className="mt-1 flex flex-col gap-1">
                  {row.lockHistory?.map((h, i) => (
                    <li key={i}>
                      {formatWhen(h.at)} · {shortUpn(h.by)} · {h.what}
                      {h.detail ? ` — ${h.detail}` : ''}
                    </li>
                  ))}
                </ol>
              </details>
            )}
            {asking && (
              <section className="flex flex-col gap-2 rounded-md border border-border p-3" data-testid="oversight-form">
                {typeof asking === 'object' && (
                  <>
                    <SponsorField label="New Business Owner" value={who} onChange={setWho} testId="oversight-owner-person" />
                    <p className="text-xs text-muted-foreground">
                      {asking.replaces ? `In place of ${asking.replaces}. ` : ''}Recorded in RENORYS only: it doesn’t make them a SharePoint or
                      Microsoft 365 group owner.
                    </p>
                    {row.canUnlock && row.locked && (
                      <label className="flex items-center gap-2 text-xs" data-testid="oversight-also-unlock">
                        <input type="checkbox" checked={alsoUnlock} onChange={(e) => setAlsoUnlock(e.target.checked)} />
                        Service Administrator override: also unlock the workspace (ticket required)
                      </label>
                    )}
                  </>
                )}
                {asking === 'unlock' && (
                  <p className="text-xs text-muted-foreground">
                    {temporary
                      ? `A temporary unlock: ${row.lockReasons.join('; ')} is outstanding. The workspace locks again automatically when it ends unless that is completed. Its certification is not changed.`
                      : 'Nothing is outstanding: the workspace is unlocked.'}
                  </p>
                )}
                {needsTicket && (
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs">
                      Service Desk ticket reference
                      <Input
                        value={ticket}
                        onChange={(e) => setTicket(e.target.value)}
                        maxLength={100}
                        placeholder="As your Service Desk gives it"
                        data-testid="oversight-ticket"
                      />
                    </label>
                    {temporary && (
                      <label className="flex w-36 flex-col gap-1 text-xs">
                        Days (1–{maxDays})
                        <Input
                          type="number"
                          min={1}
                          max={maxDays}
                          value={days === '' ? chosenDays : days}
                          onChange={(e) => setDays(e.target.value === '' ? '' : Number(e.target.value))}
                          data-testid="oversight-days"
                        />
                      </label>
                    )}
                  </div>
                )}
                <Textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  aria-label={asking === 'unlock' ? 'Justification' : 'Reason'}
                  placeholder={
                    asking === 'escalate'
                      ? 'What is outstanding (at least 10 characters)'
                      : asking === 'unlock'
                        ? `Justification (at least ${minText} characters)`
                        : `Why (at least ${minText} characters)`
                  }
                />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setAsking(null)} disabled={busy}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy || text.trim().length < minText || (typeof asking === 'object' && !who) || !ticketOk || !daysOk}
                    onClick={() => {
                      const t = text.trim()
                      if (asking === 'escalate') void act(() => escalateWorkspace(row.id, t), 'Sent to the Business Owners.')
                      else if (asking === 'lock') void act(() => lockWorkspace(row.id, t), 'Locked.')
                      else if (asking === 'unlock')
                        void act(
                          () => unlockWorkspace(row.id, ticket.trim(), t, temporary ? chosenDays : undefined),
                          temporary ? `Temporarily unlocked for ${chosenDays} day${chosenDays === 1 ? '' : 's'}.` : 'Unlocked.',
                        )
                      else if (alsoUnlock)
                        void act(
                          () =>
                            overrideOwner(row.id, {
                              subject: who,
                              replaces: asking.replaces,
                              justification: t,
                              unlock: true,
                              ticket: ticket.trim(),
                              days: temporary ? chosenDays : undefined,
                            }),
                          'Business Owner assigned and the workspace unlocked.',
                        ).then((ok) => ok && onOwnerRecorded?.())
                      else void act(() => remediateOwner(row.id, who, asking.replaces, t), 'Business Owner recorded.').then((ok) => ok && onOwnerRecorded?.())
                    }}
                    data-testid="oversight-submit"
                  >
                    Confirm
                  </Button>
                </div>
              </section>
            )}
            {notice && (
              <p className="text-xs text-success" role="status">
                {notice}
              </p>
            )}
          </div>
        )}
        <ActionError message={error} />
        {row && !asking && (
          <DialogFooter className="flex-wrap">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void act(() => checkOwnersNow(row.id), 'Owners checked.')} data-testid="oversight-check">
              <RefreshCw className="size-4" aria-hidden /> Check owners now
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setAsking('escalate')} data-testid="oversight-escalate">
              Escalate
            </Button>
            {invalid.map((o) => (
              <Button key={o.upn} variant="outline" size="sm" disabled={busy} onClick={() => setAsking({ replaces: o.upn })} data-testid="oversight-replace">
                Replace {shortUpn(o.upn)}
              </Button>
            ))}
            {/* Two Business Owners are mandatory (POL-003): add one whenever fewer than two are recorded. */}
            {invalid.length === 0 && (row.ownerState === 'none-valid' || !row.primaryOwner || !row.secondaryOwner) && (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => setAsking({ replaces: null })} data-testid="oversight-replace">
                Add a Business Owner
              </Button>
            )}
            {row.locked ? (
              row.canUnlock ? (
                <Button size="sm" disabled={busy} onClick={() => setAsking('unlock')} data-testid="oversight-unlock">
                  <Unlock className="size-4" aria-hidden /> {temporary ? 'Unlock temporarily' : 'Unlock'}
                </Button>
              ) : (
                <span className="self-center text-xs text-muted-foreground" data-testid="oversight-unlock-note">
                  Only a Service Administrator can unlock it.
                </span>
              )
            ) : (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => setAsking('lock')} data-testid="oversight-lock">
                <Lock className="size-4" aria-hidden /> Lock
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
