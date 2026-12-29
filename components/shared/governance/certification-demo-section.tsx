'use client'

/**
 * Certification Demo Controls (UAT only): under Administration → Settings, a Service Administrator
 * selects governed workspaces, moves their next certification dates to show an upcoming, due or
 * overdue renewal, runs the existing renewal pass for those workspaces only (after a confirmation
 * that says what will be sent and whether anything can be locked), and restores the original dates.
 * Rendered only when the service offers it (a designated testing environment, never production)
 * and the signed-in person is a Service Administrator. Every action is audited by the service.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'

import { isApiConfigured } from '@/lib/api/client'
import {
  adjustCertificationDates,
  getCertificationDemo,
  previewCertificationRun,
  restoreCertificationDates,
  runCertificationProcessing,
  type CertificationDemoView,
  type DemoPlan,
  type DemoScenario,
} from '@/lib/api/certification-demo'
import type { Sensitivity } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SensitivityBadge } from '@/components/shared/status-badge'
import { ToneBadge } from '@/components/shared/status'
import { errorText } from '@/components/shared/governance/kit-page'

const SCENARIOS: { value: DemoScenario; label: string; hint: string }[] = [
  { value: 'upcoming', label: 'Upcoming', hint: "Due in the classification's notice lead time: the first reminder falls due today." },
  { value: 'due', label: 'Due', hint: 'Due tomorrow: reminders have fallen due, not overdue yet.' },
  { value: 'overdue', label: 'Overdue', hint: "Past the due date and the classification's grace period: overdue reminder, escalation and, where the policy says so, a lock." },
  { value: 'date', label: 'Specific date', hint: 'A date you choose.' },
]

/** "SharePoint now: X NoAccess" for the rows whose live lock state was read. */
function sharePointText(items: { name: string; sharePointLock?: string | null }[]): string {
  const read = items.filter((i) => i.sharePointLock)
  return read.length ? ` SharePoint now: ${read.map((i) => `${i.name} ${i.sharePointLock}`).join('; ')}.` : ''
}

function daysText(days: number | null): string {
  if (days == null) return ''
  if (days === 0) return 'today'
  return days > 0 ? `in ${days} day${days === 1 ? '' : 's'}` : `${-days} day${days === -1 ? '' : 's'} overdue`
}

export function CertificationDemoSection() {
  const [view, setView] = useState<CertificationDemoView | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [scenario, setScenario] = useState<DemoScenario>('overdue')
  const [date, setDate] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [plan, setPlan] = useState<DemoPlan | null>(null)
  const [lockConfirmed, setLockConfirmed] = useState(false)
  const [realLock, setRealLock] = useState(false)

  const load = useCallback((q: string, signal?: AbortSignal) => {
    if (!isApiConfigured) return
    getCertificationDemo(q, signal)
      .then(setView)
      .catch(() => undefined) // not offered here
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const t = setTimeout(() => load(query, controller.signal), 250)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [load, query])

  const ids = useMemo(() => [...selected], [selected])
  const max = view?.maxSelected ?? 25
  const reasonOk = reason.trim().length >= 10
  const heldSelected = (view?.items ?? []).filter((w) => w.held && selected.has(w.id)).length
  const chosen = (view?.items ?? []).filter((w) => selected.has(w.id))
  const realBlocked = chosen.filter((w) => w.realLockBlocked)
  const canReal = chosen.length > 0 && realBlocked.length === 0

  if (!view?.available || !view.canUse) return null

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else if (next.size < max) next.add(id)
      return next
    })

  const act = async (what: () => Promise<string>) => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setMessage(await what())
      load(query)
    } catch (e) {
      setError(errorText(e, "Couldn't complete that."))
    } finally {
      setBusy(false)
    }
  }

  const move = () =>
    act(async () => {
      const real = realLock && canReal
      const out = await adjustCertificationDates(ids, scenario, reason.trim(), scenario === 'date' ? date : undefined, real)
      return `Moved ${out.changed.length} date${out.changed.length === 1 ? '' : 's'}: ${out.changed
        .map((c) => `${c.name} → ${c.due}`)
        .join('; ')}.${real ? ' Real SharePoint lock (NoAccess) at the deadline: on.' : ''} Nothing is sent until you run certification processing.`
    })

  const openRun = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setPlan(await previewCertificationRun(ids))
      setLockConfirmed(false)
    } catch (e) {
      setError(errorText(e, "Couldn't work out what the run would do."))
    } finally {
      setBusy(false)
    }
  }

  const run = () =>
    act(async () => {
      const locking = plan?.confirmLockingRequired === true && lockConfirmed
      setPlan(null)
      const out = await runCertificationProcessing(ids, reason.trim(), locking)
      return `Certification processing ran for ${ids.length} workspace${ids.length === 1 ? '' : 's'}: ${out.notices} notice${
        out.notices === 1 ? '' : 's'
      } sent, ${out.escalated} escalated, ${out.locked} locked.${sharePointText(out.items)}${
        out.notices === 0 ? ' A notice goes once per date: move the date to send again.' : ''
      }`
    })

  const restore = () =>
    act(async () => {
      const out = await restoreCertificationDates(ids, reason.trim())
      const done = out.items.filter((i) => i.restored)
      const notes = out.items.filter((i) => i.note).map((i) => `${i.name}: ${i.note}`)
      return `Restored ${done.length} original date${done.length === 1 ? '' : 's'}.${notes.length ? ' ' + notes.join(' ') : ''}${sharePointText(
        out.items,
      )}`
    })

  return (
    <section
      className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs"
      aria-label="Certification Demo Controls"
      data-testid="certification-demo"
    >
      <header className="flex flex-col gap-1 px-4 pt-3 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold text-foreground">Certification Demo Controls</h2>
          <ToneBadge tone="warning">UAT only</ToneBadge>
        </div>
        <p className="text-xs text-muted-foreground">
          Move selected workspaces&apos; next certification dates to show an upcoming, due or overdue renewal, run the existing
          certification processing for them only, then restore the original dates. While a date is moved the scheduled passes
          leave that workspace alone, so nothing is sent until you run it. Emails are real, to each workspace&apos;s Business
          Owners, with the existing templates. Global policies and other workspaces are not changed. Everything is audited.
        </p>
        <p className="text-xs text-muted-foreground" data-testid="certification-demo-context">
          Email: <strong className="text-foreground">{view.emailOn ? 'on (real emails)' : 'off (in-app notices only)'}</strong>
          {' · '}Locks in Microsoft 365:{' '}
          <strong className="text-foreground">
            {view.lockEnforced ? 'carried out' : 'switch off (recorded in RENORYS only, except workspaces chosen for a real lock)'}
          </strong>
          {' · '}Deadline action:{' '}
          {Object.entries(view.schedules ?? {})
            .map(([k, s]) => `${k} ${s.action}`)
            .join(', ')}
          {' · '}Escalation to {view.escalation?.length ?? 0} {view.escalation?.length === 1 ? 'person' : 'people'}
        </p>
      </header>

      <div className="flex flex-col gap-3 border-t border-border/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="h-8 w-72 rounded-md border border-input bg-background px-2 text-xs text-foreground"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search workspaces by name, id or Business Owner"
            aria-label="Search workspaces"
            data-testid="certification-demo-search"
          />
          <span className="text-xs text-muted-foreground">
            {selected.size} selected (at most {max}) · {view.total ?? view.items.length} shown
          </span>
          {selected.size > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
          )}
        </div>

        <div className="max-h-80 overflow-auto rounded-md border border-border/70">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-muted text-muted-foreground">
              <tr>
                <th className="w-8 px-2 py-1.5" />
                <th className="px-2 py-1.5 font-medium">Workspace</th>
                <th className="px-2 py-1.5 font-medium">Classification</th>
                <th className="px-2 py-1.5 font-medium">Business Owners</th>
                <th className="px-2 py-1.5 font-medium">Next certification</th>
                <th className="px-2 py-1.5 font-medium">Stage</th>
                <th className="px-2 py-1.5 font-medium">Demonstration</th>
                <th className="px-2 py-1.5 font-medium">SharePoint lock</th>
              </tr>
            </thead>
            <tbody>
              {view.items.map((w) => (
                <tr key={w.id} className="border-t border-border/60" data-testid="certification-demo-row" data-id={w.id}>
                  <td className="px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={selected.has(w.id)}
                      disabled={!selected.has(w.id) && selected.size >= max}
                      onChange={() => toggle(w.id)}
                      aria-label={`Select ${w.name}`}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="font-medium text-foreground">{w.name}</div>
                    <div className="text-muted-foreground" data-testid="certification-demo-origin">
                      {w.createdHere ? 'Created in this UAT' : 'Registered, not created here'}
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    <SensitivityBadge sensitivity={w.classification as Sensitivity} compact />
                  </td>
                  <td className="max-w-56 truncate px-2 py-1.5 text-muted-foreground" title={w.businessOwners.join(', ')}>
                    {w.businessOwners.join(', ') || '—'}
                  </td>
                  <td className="px-2 py-1.5 whitespace-nowrap">
                    <div className="text-foreground">{w.due ?? 'Not scheduled'}</div>
                    <div className={(w.daysRemaining ?? 0) < 0 ? 'text-destructive' : 'text-muted-foreground'}>
                      {daysText(w.daysRemaining)}
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-muted-foreground">{w.phase}</td>
                  <td className="px-2 py-1.5" data-testid="certification-demo-held">
                    {w.held ? (
                      <span className="flex flex-col">
                        <ToneBadge tone="warning">Moved</ToneBadge>
                        <span className="text-muted-foreground">original {w.originalDue ?? 'none'}</span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                    {w.realLock && <div className="text-destructive">Real lock at the deadline</div>}
                    {w.lock !== 'Unlocked' && <div className="text-muted-foreground">{w.lock}</div>}
                  </td>
                  <td className="px-2 py-1.5" data-testid="certification-demo-sharepoint">
                    {w.sharePointLock == null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : w.sharePointLock === 'Unlock' ? (
                      <ToneBadge tone="success">Unlocked</ToneBadge>
                    ) : w.sharePointLock === 'NoAccess' || w.sharePointLock === 'ReadOnly' ? (
                      <ToneBadge tone="danger">{w.sharePointLock}</ToneBadge>
                    ) : (
                      <span className="text-muted-foreground">{w.sharePointLock}</span>
                    )}
                  </td>
                </tr>
              ))}
              {view.items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-2 py-3 text-center text-muted-foreground">
                    No governed workspace matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Scenario
            <select
              className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              value={scenario}
              onChange={(e) => setScenario(e.target.value as DemoScenario)}
              data-testid="certification-demo-scenario"
              title={SCENARIOS.find((s) => s.value === scenario)?.hint}
            >
              {SCENARIOS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {scenario === 'date' && (
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Next certification date
              <input
                type="date"
                className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                data-testid="certification-demo-date"
              />
            </label>
          )}
          <label className="flex grow flex-col gap-1 text-xs text-muted-foreground">
            Reason (recorded in the audit log)
            <input
              className="h-8 min-w-56 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="At least 10 characters"
              data-testid="certification-demo-reason"
            />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">{SCENARIOS.find((s) => s.value === scenario)?.hint}</p>
        <label className="flex items-start gap-2 text-xs text-foreground">
          <input
            type="checkbox"
            checked={realLock && canReal}
            disabled={!canReal}
            onChange={(e) => setRealLock(e.target.checked)}
            data-testid="certification-demo-real-lock"
          />
          <span>
            Lock in SharePoint (NoAccess) when the run passes the deadline. For workspaces created in this UAT only; the
            classification&apos;s action and the lock switch stay as they are. Certification by the Business Owners, or
            restoring the dates, unlocks the site; permissions are never changed.
            {realBlocked.length > 0 && (
              <span className="block text-muted-foreground">
                Not available for: {realBlocked.map((w) => `${w.name} (${w.realLockBlocked})`).join('; ')}
              </span>
            )}
          </span>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={move}
            disabled={busy || !ids.length || !reasonOk || (scenario === 'date' && !date)}
            data-testid="certification-demo-move"
          >
            Move dates
          </Button>
          <Button size="sm" variant="outline" onClick={openRun} disabled={busy || !ids.length || !reasonOk} data-testid="certification-demo-run">
            Run certification processing…
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={restore}
            disabled={busy || !heldSelected || !reasonOk}
            data-testid="certification-demo-restore"
          >
            Restore original dates
          </Button>
        </div>
        {message && (
          <p className="text-xs text-foreground" role="status" data-testid="certification-demo-message">
            {message}
          </p>
        )}
        {error && (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>

      <Dialog open={plan !== null} onOpenChange={(o) => !o && !busy && setPlan(null)}>
        <DialogContent className="max-w-2xl" data-testid="certification-demo-confirm">
          <DialogHeader>
            <DialogTitle>Run certification processing for {ids.length} workspace{ids.length === 1 ? '' : 's'}?</DialogTitle>
            <DialogDescription>
              The existing renewal pass runs for these workspaces only, sending the latest notice that has fallen due.{' '}
              {plan?.emailOn
                ? `About ${plan.emails} real email${plan.emails === 1 ? '' : 's'} will be sent.`
                : 'Email is off here: notices appear in the app only.'}{' '}
              A notice already sent for the same date isn&apos;t sent again.
            </DialogDescription>
          </DialogHeader>
          {plan && (
            <ul className="flex max-h-72 flex-col gap-2 overflow-auto text-xs">
              {plan.items.map((r) => (
                <li key={r.id} className="rounded-md border border-border/70 p-2" data-testid="certification-demo-plan-row">
                  <div className="font-medium text-foreground">
                    {r.name} · due {r.due ?? '—'} · {r.phase}
                  </div>
                  {r.skipped ? (
                    <div className="text-muted-foreground">Nothing to do: {r.skipped}</div>
                  ) : (
                    <>
                      {r.notice && (
                        <div>
                          {r.notice} to Business Owners: {r.businessOwners.join(', ')}
                        </div>
                      )}
                      {r.escalation.length > 0 && <div>Escalated to: {r.escalation.join(', ')}</div>}
                      {r.lock && <div className="font-medium text-destructive">{r.lock}</div>}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {plan?.confirmLockingRequired && (
            <label className="flex items-start gap-2 rounded-md border border-destructive/50 p-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={lockConfirmed}
                onChange={(e) => setLockConfirmed(e.target.checked)}
                data-testid="certification-demo-confirm-lock"
              />
              <span>
                I understand {plan.locksInForce + plan.locksRecorded} workspace
                {plan.locksInForce + plan.locksRecorded === 1 ? '' : 's'} will be locked
                {plan.locksInForce > 0
                  ? ` in SharePoint, NoAccess${plan.locksRecorded ? ` (${plan.locksRecorded} recorded in RENORYS only)` : ''}: people lose access to the site until it is certified or restored; permissions are kept.`
                  : ' in RENORYS only (nothing changes in Microsoft 365 while the lock switch is off).'}{' '}
                Restoring the original date releases a lock this run places.
              </span>
            </label>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlan(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={run}
              disabled={busy || (plan?.confirmLockingRequired === true && !lockConfirmed)}
              data-testid="certification-demo-confirm-run"
            >
              Run now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
