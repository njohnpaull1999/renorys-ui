'use client'

/**
 * Workspace renewal (both themes): a Business Owner recertifies a SharePoint site or Team.
 *
 * Guided steps, saved as they are left: an overview of the workspace and what is asked; its
 * Business Owners (each must still be valid, and the classification's minimum met; replacing one
 * is an ownership change in Manage Workspaces); who has access, with a decision on each kind of
 * access (the same review the Access Reviews sign-off asks for, read from the same scope); its
 * guests, keep or remove; its classification, confirm or ask for a change; then the sign-off.
 *
 * Completing it is the access review sign-off itself (one record, one audit entry), so the next
 * due date follows the lifecycle policy for its classification. Values RENORYS can't read are
 * shown as unavailable, never as zero. Nothing is locked: locking isn't switched on.
 */

import { useEffect, useMemo, useState } from 'react'
import { AlarmClock, ArrowRight, ShieldAlert } from 'lucide-react'

import {
  completeWorkspaceRenewal,
  getWorkspaceRenewal,
  saveWorkspaceRenewal,
  snoozeWorkspaceRenewal,
  type WorkspaceRenewal,
} from '@/lib/api/lifecycle'
import { lifecycleTarget } from '@/lib/lifecycle-target'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { ActionError, EmptyNote, Figure, GovernancePage, LoadingRows, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { REVIEW_OUTCOMES, ReviewScopeFields, useReviewScope } from '@/components/shared/governance/access-reviews-page'
import { AccessOverview } from '@/components/shared/workspace-access/access-overview'
import { KeepRemove, StepList, day, renewalTone, selectClass, type Step } from '@/components/shared/lifecycle/common'

const STEPS: Step[] = [
  { key: 'overview', label: 'Overview', hint: 'The workspace, its figures, and what is asked of you.' },
  { key: 'owners', label: 'Business Owners', hint: 'Confirm the owners are still right and still here.' },
  { key: 'access', label: 'Membership and permissions', hint: 'Who has access, and a decision on each kind of access.' },
  { key: 'guests', label: 'External users', hint: 'Keep or remove each guest.' },
  { key: 'classification', label: 'Classification', hint: 'Confirm the classification, or ask for a change.' },
  { key: 'submit', label: 'Confirm', hint: 'Sign off the renewal.' },
]

const CLASSES = ['Internal', 'Confidential', 'Strictly Confidential', 'External Limited']

const unknown = <span className="text-muted-foreground">Unavailable</span>

export function WorkspaceRenewalPage({ navigate }: { navigate: Navigate }) {
  const id = lifecycleTarget('workspace-renewal')
  const openWorkspace = useOpenWorkspace()
  const [data, setData] = useState<WorkspaceRenewal | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState('overview')
  const [guests, setGuests] = useState<Record<string, 'keep' | 'remove'>>({})
  const [klass, setKlass] = useState<{ decision?: string; to?: string; reason?: string }>({})
  const [outcome, setOutcome] = useState(REVIEW_OUTCOMES[0].id)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState<string | null>(null)
  const scope = useReviewScope(id, setError)

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    getWorkspaceRenewal(id, controller.signal)
      .then((r) => {
        setData(r)
        setGuests((r.progress.guests ?? {}) as Record<string, 'keep' | 'remove'>)
        setKlass(r.progress.classification ?? {})
        const saved = r.progress.stage === 'invalid-owners' ? 'owners' : r.progress.stage
        if (saved && STEPS.some((s) => s.key === saved)) setStep(saved)
      })
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "Couldn't open this renewal.")))
    return () => controller.abort()
  }, [id])

  const invalid = (data?.owners ?? []).filter((o) => !o.valid)
  const tooFew = data ? data.owners.length < data.minimumOwners : false
  const undecidedGuests = (data?.guests ?? []).filter((g) => !guests[g.key])
  const classDecided = klass.decision === 'confirmed' || (klass.decision === 'change' && !!klass.to && (klass.reason ?? '').trim().length >= 10)
  const clean = outcome === 'No changes needed' || outcome === 'Access removed'
  const needsNotes = outcome !== 'No changes needed'
  const blocked = {
    owners: invalid.length > 0 || tooFew,
    access: !scope.categories || scope.undecided.length > 0 || scope.unexplained.length > 0,
    guests: undecidedGuests.length > 0,
    classification: !classDecided,
  }
  const done = useMemo(() => {
    const s = new Set<string>()
    const at = STEPS.findIndex((x) => x.key === step)
    STEPS.forEach((x, i) => {
      if (i < at && !(blocked as Record<string, boolean>)[x.key]) s.add(x.key)
    })
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, blocked.owners, blocked.access, blocked.guests, blocked.classification])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (cause) {
      setError(errorText(cause, "That didn't work."))
    } finally {
      setBusy(false)
    }
  }
  const go = (next: string) =>
    run(async () => {
      if (data && data.canRenew) {
        setData(await saveWorkspaceRenewal(data.workspaceId, { stage: next, guests, classification: klass as Record<string, string> }))
      }
      setStep(next)
    })

  if (!id) {
    return (
      <GovernancePage title="Workspace renewal" description="Open a workspace renewal from My Tasks." testId="workspace-renewal-page">
        <EmptyNote>No workspace is selected. <button className="text-primary underline" onClick={() => navigate('my-tasks')}>Open My Tasks</button></EmptyNote>
      </GovernancePage>
    )
  }
  if (finished) {
    return (
      <GovernancePage title="Workspace renewed" description={data?.name ?? ''} testId="workspace-renewal-page">
        <Alert>
          <AlertTitle>{finished}</AlertTitle>
          <AlertDescription>The renewal is the workspace’s access review sign-off, recorded under your name in the audit log.</AlertDescription>
        </Alert>
        <div className="flex gap-2">
          <Button onClick={() => navigate('my-tasks')}>Back to My Tasks</Button>
        </div>
      </GovernancePage>
    )
  }

  return (
    <GovernancePage
      title={data ? `Renew ${data.name}` : 'Workspace renewal'}
      description="You are a Business Owner of this workspace. Confirm who owns it, who has access, its guests and its classification."
      error={!data ? error : null}
      testId="workspace-renewal-page"
    >
      {!data && !error && <LoadingRows rows={4} />}
      {data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_1fr]">
          <aside className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-3">
            <div className="flex flex-col gap-1">
              <StatusIndicator tone={renewalTone(data.status)}>{data.status}</StatusIndicator>
              <span className="truncate text-sm font-medium" title={data.name}>{data.name}</span>
              <span className="text-xs text-muted-foreground">
                {data.classificationCode} · due {day(data.due)}
              </span>
            </div>
            <StepList steps={STEPS} current={step} done={done} onSelect={(k) => go(k)} />
            {step === 'overview' && data.canRenew && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || data.status === 'Renewal Overdue'}
                onClick={() => run(async () => setData(await snoozeWorkspaceRenewal(data.workspaceId)))}
                data-testid="workspace-remind-later"
              >
                <AlarmClock className="size-4" aria-hidden /> Remind me later
              </Button>
            )}
            {data.progress.snoozedUntil && <p className="text-xs text-muted-foreground">Reminders paused until {formatWhen(data.progress.snoozedUntil)}.</p>}
          </aside>

          <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-border/70 bg-card p-4" data-testid={`workspace-renewal-${step}`}>
            {!data.canRenew && (
              <Alert>
                <ShieldAlert />
                <AlertTitle>You can look, not renew</AlertTitle>
                <AlertDescription>Only this workspace’s Business Owners and named reviewers renew it.</AlertDescription>
              </Alert>
            )}

            {step === 'overview' && (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Figure label="Business Owners" value={data.owners.length} tone={invalid.length > 0 || tooFew ? 'danger' : undefined} hint={`${data.minimumOwners} needed`} />
                  <Figure label="Members" value={data.members} />
                  <Figure label="External users" value={data.externalUsers} tone={data.externalUsers > 0 ? 'warning' : undefined} />
                  <Figure label="Visitors" value={data.visitors ?? '—'} tip="Not read yet: shown when the site's visitor group is read." />
                </div>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                  <Fact label="Type">{data.type}</Fact>
                  <Fact label="Classification">{data.classification} ({data.classificationCode})</Fact>
                  <Fact label="Division">{data.division || '—'}</Fact>
                  <Fact label="Data location">{data.geography ?? unknown}</Fact>
                  <Fact label="Last activity">{data.lastActivity ? formatWhen(data.lastActivity) : unknown}</Fact>
                  <Fact label="Storage used">{data.storageUsed ?? unknown}</Fact>
                  <Fact label="Last recertified">{data.lastRecertification ? `${formatWhen(data.lastRecertification)} by ${shortUpn(data.lastRecertifiedBy)}` : 'Not yet'}</Fact>
                  <Fact label="Renewal period">{data.policy.period} ({data.policy.classification} policy, version {data.policy.version})</Fact>
                  <Fact label="Technical ownership">{data.technicalOwnership}</Fact>
                  <Fact label="Permissions last scanned">{data.scanAt ? formatWhen(data.scanAt) : 'Not scanned yet'}</Fact>
                </dl>
                <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[13px] text-foreground/90">
                  Due {day(data.due)}. {data.consequence}
                </p>
                <div className="flex flex-wrap justify-between gap-2 border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => openWorkspace(data.workspaceId)}>
                    Open the workspace <ArrowRight className="size-4" aria-hidden />
                  </Button>
                  <Button onClick={() => go('owners')} disabled={busy} data-testid="workspace-start-renewal">Start renewal</Button>
                </div>
              </>
            )}

            {step === 'owners' && (
              <>
                <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {data.owners.map((o) => (
                    <li key={o.upn} className="flex flex-col gap-1 rounded-md border border-border/70 px-3 py-2" data-testid="owner-check">
                      <span className="text-xs text-muted-foreground">{o.role}</span>
                      <span className="truncate text-sm font-medium" title={o.upn}>{shortUpn(o.upn)}</span>
                      {o.valid ? <StatusIndicator tone="success">Valid</StatusIndicator> : <StatusIndicator tone="danger">{o.problem}</StatusIndicator>}
                    </li>
                  ))}
                </ul>
                {(invalid.length > 0 || tooFew) && (
                  <Alert variant="destructive" data-testid="owners-blocked">
                    <ShieldAlert />
                    <AlertTitle>{invalid.length > 0 ? 'A Business Owner needs replacing' : `${data.minimumOwners} Business Owners are needed`}</AlertTitle>
                    <AlertDescription>
                      Ask for the change in Manage Workspaces → Ownership; it is approved before anything changes. Come back to finish the renewal once it is done.
                    </AlertDescription>
                  </Alert>
                )}
                <div className="flex flex-wrap justify-between gap-2 border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => go('overview')} disabled={busy}>Back</Button>
                  <div className="flex gap-2">
                    {(invalid.length > 0 || tooFew) && data.canManage && (
                      <Button variant="outline" onClick={() => openWorkspace(data.workspaceId)}>Change ownership</Button>
                    )}
                    <Button onClick={() => go('access')} disabled={busy}>Continue</Button>
                  </div>
                </div>
              </>
            )}

            {step === 'access' && (
              <>
                <details className="rounded-md border border-border px-3 py-2" open>
                  <summary className="cursor-pointer text-xs font-medium text-foreground">
                    Who has access: Business Owners, members, visitors, groups and their members
                  </summary>
                  <div className="mt-2">
                    <AccessOverview workspaceId={data.workspaceId} />
                  </div>
                </details>
                <ReviewScopeFields scope={scope} loading={!scope.categories} />
                <div className="flex justify-between border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => go('owners')} disabled={busy}>Back</Button>
                  <Button onClick={() => go('guests')} disabled={busy || blocked.access}>Continue</Button>
                </div>
              </>
            )}

            {step === 'guests' && (
              <>
                {data.guests.length === 0 ? (
                  <EmptyNote>No external user was found in this workspace{data.scanAt ? '' : ' (its permissions haven’t been scanned yet)'}.</EmptyNote>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {data.guests.map((g) => (
                      <li key={g.key} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 px-3 py-2" data-testid="workspace-guest">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{g.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {g.source}
                            {!g.removable ? ' · removal is asked of a site administrator' : ''}
                          </span>
                        </span>
                        <KeepRemove value={guests[g.key]} onChange={(v) => setGuests((d) => ({ ...d, [g.key]: v }))} label={`Decision on ${g.name}`} />
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex justify-between border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => go('access')} disabled={busy}>Back</Button>
                  <Button onClick={() => go('classification')} disabled={busy || blocked.guests}>Continue</Button>
                </div>
              </>
            )}

            {step === 'classification' && (
              <>
                <RadioGroup value={klass.decision ?? ''} onValueChange={(v) => setKlass((k) => ({ ...k, decision: v as string }))} aria-label="Classification">
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-md px-1 py-1">
                    <RadioGroupItem value="confirmed" className="mt-0.5" />
                    <span className="text-sm">
                      <span className="font-medium">{data.classification} is still right</span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-md px-1 py-1">
                    <RadioGroupItem value="change" className="mt-0.5" />
                    <span className="text-sm">
                      <span className="font-medium">It should change</span>
                      <span className="block text-xs text-muted-foreground">The governance administrators are asked; the label isn’t changed during the renewal.</span>
                    </span>
                  </label>
                </RadioGroup>
                {klass.decision === 'change' && (
                  <div className="flex flex-col gap-2">
                    <select className={`${selectClass} max-w-xs`} value={klass.to ?? ''} onChange={(e) => setKlass((k) => ({ ...k, to: e.target.value }))} aria-label="New classification">
                      <option value="">Choose a classification</option>
                      {CLASSES.filter((c) => c !== data.classification).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <Textarea value={klass.reason ?? ''} onChange={(e) => setKlass((k) => ({ ...k, reason: e.target.value }))} rows={2} maxLength={1000} aria-label="Why" placeholder="Why it should change (at least 10 characters)" />
                  </div>
                )}
                <div className="flex justify-between border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => go('guests')} disabled={busy}>Back</Button>
                  <Button onClick={() => go('submit')} disabled={busy || blocked.classification}>Continue</Button>
                </div>
              </>
            )}

            {step === 'submit' && (
              <>
                <ul className="flex flex-col gap-1 text-sm">
                  <li>Business Owners: {data.owners.map((o) => shortUpn(o.upn)).join(', ')}.</li>
                  <li>Access: {scope.changesAsked ? 'changes are needed on some kinds of access.' : 'every kind of access confirmed.'}</li>
                  <li>
                    External users kept {data.guests.filter((g) => guests[g.key] === 'keep').length}, removed{' '}
                    {data.guests.filter((g) => guests[g.key] === 'remove').length}.
                  </li>
                  <li>Classification: {klass.decision === 'change' ? `change to ${klass.to} asked` : `${data.classification} confirmed`}.</li>
                </ul>
                <RadioGroup value={outcome} onValueChange={(v) => setOutcome(v as string)} aria-label="Outcome">
                  {REVIEW_OUTCOMES.map((o) => (
                    <label key={o.id} className="flex cursor-pointer items-start gap-2.5 rounded-md px-1 py-1">
                      <RadioGroupItem value={o.id} className="mt-0.5" />
                      <span className="flex flex-col">
                        <span className="text-sm font-medium text-foreground">{o.id}</span>
                        <span className="text-xs text-muted-foreground">{o.hint}</span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
                {scope.changesAsked && clean && (
                  <p className="text-xs text-destructive">Something needs changes, so this can’t be signed off as fine. Choose Changes requested or Escalated.</p>
                )}
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000} aria-label="Renewal notes" placeholder={needsNotes ? 'What changed, or why is it escalated? (required)' : 'Notes (optional)'} />
                <p className="text-xs text-muted-foreground">
                  A clean sign-off renews the workspace for {data.policy.period}. Changes requested or Escalated records the review without renewing it.
                </p>
                <div className="flex justify-between border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => go('classification')} disabled={busy}>Back</Button>
                  <Button
                    disabled={!data.canRenew || busy || blocked.owners || blocked.access || blocked.guests || blocked.classification || (scope.changesAsked && clean) || (needsNotes && !notes.trim())}
                    onClick={() =>
                      run(async () => {
                        const r = await completeWorkspaceRenewal(data.workspaceId, {
                          outcome,
                          notes: notes.trim() || null,
                          decisions: scope.payload(),
                          guests,
                          classification: klass as Record<string, string>,
                        })
                        const until = (r as { review?: { certifiedUntil?: string } }).review?.certifiedUntil
                        setFinished(until ? `${data.name} is renewed until ${until}.` : `${data.name}: the review is recorded (${outcome}); the renewal stays open.`)
                      })
                    }
                    data-testid="workspace-renew-submit"
                  >
                    Sign off renewal
                  </Button>
                </div>
              </>
            )}
            <ActionError message={data ? error : null} />
          </section>
        </div>
      )}
    </GovernancePage>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-foreground [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}
