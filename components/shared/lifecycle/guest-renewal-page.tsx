'use client'

/**
 * Guest renewal (both themes): a sponsor confirms that an external person still needs access.
 *
 * Four steps, each saved as it is left so the sponsor can come back to it:
 * 1. Overview: who the guest is, their sponsors, invitation, account and sign-in, when it is due
 *    and what happens if it isn't renewed. Remind me later, I'm not responsible, or ask for removal.
 * 2. Sponsors: both sponsors must still be valid members of the organisation; change them here.
 * 3. Access: each registered workspace the guest can reach and how, keep or remove. Removal is applied
 *    where the sponsor owns the workspace and the access belongs to it alone; otherwise the people who
 *    can act are asked, and the request is followed until the access is gone.
 * 4. Confirm: what will happen, then renew. The next due date follows the guest policy.
 *
 * Nothing here disables or deletes an account: removal from the organisation is a request that
 * administrators decide.
 */

import { useEffect, useMemo, useState } from 'react'
import { AlarmClock, ShieldAlert, UserMinus, UserX } from 'lucide-react'

import {
  askGuestRemoval,
  changeGuestSponsors,
  completeGuestRenewal,
  getGuestRenewal,
  notResponsibleForGuest,
  saveGuestRenewal,
  snoozeGuestRenewal,
  type GuestRenewal,
} from '@/lib/api/lifecycle'
import { lifecycleTarget, origin as originOf, type DetailOrigin } from '@/lib/lifecycle-target'
import { useUnsavedChanges } from '@/lib/unsaved-guard'
import { DetailBackBar, LeaveDialog } from '@/components/shared/detail-nav'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { ActionError, EmptyNote, GovernancePage, LoadingRows, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { TermsNotAccepted, useTermsGate } from '@/components/shared/terms/terms-acceptance'
import { AccessFollowUps, AccessPaths, CoverageNote, KeepRemove, SignInValue, SponsorField, StepList, day, invitationText, renewalTone, type Step } from '@/components/shared/lifecycle/common'

const STEPS: Step[] = [
  { key: 'overview', label: 'Overview', hint: 'Who the guest is and what is asked of you.' },
  { key: 'sponsors', label: 'Sponsors', hint: 'Confirm the primary and secondary sponsors are still right.' },
  { key: 'access', label: 'Access', hint: 'Keep or remove each workspace the guest can reach.' },
  { key: 'confirm', label: 'Confirm', hint: 'Check what will happen, then renew.' },
]

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words text-foreground [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

export function GuestRenewalPage({ navigate }: { navigate: Navigate }) {
  const id = lifecycleTarget('guest-renewal')
  const [data, setData] = useState<GuestRenewal | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState('overview')
  const [decisions, setDecisions] = useState<Record<string, 'keep' | 'remove'>>({})
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState<string | null>(null)
  const [asking, setAsking] = useState<'not-responsible' | 'remove' | null>(null)
  const [primary, setPrimary] = useState('')
  const [secondary, setSecondary] = useState('')
  const [why, setWhy] = useState('')
  // Where this page was opened from, for Back and the breadcrumb (Guest Users by default).
  const [from] = useState<DetailOrigin>(
    () => originOf('guest-renewal') ?? { view: 'guest-users', label: 'Guest Users', section: 'Lifecycle' },
  )

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    getGuestRenewal(id, controller.signal)
      .then((r) => {
        setData(r)
        setDecisions((r.progress.decisions ?? {}) as Record<string, 'keep' | 'remove'>)
        if (r.progress.stage && STEPS.some((s) => s.key === r.progress.stage)) setStep(r.progress.stage)
        setPrimary(r.primarySponsor)
        setSecondary(r.secondarySponsor)
      })
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "Couldn't open this renewal.")))
    return () => controller.abort()
  }, [id])

  const sponsorProblems = (data?.sponsorChecks ?? []).filter((c) => c.problem)
  const undecided = (data?.workspaces ?? []).filter((w) => !decisions[w.workspaceId])
  const done = useMemo(() => {
    const s = new Set<string>()
    if (!data) return s
    const at = STEPS.findIndex((x) => x.key === step)
    if (at > 0) s.add('overview')
    if (at > 1 && sponsorProblems.length === 0) s.add('sponsors')
    if (at > 2 && undecided.length === 0) s.add('access')
    return s
  }, [data, step, sponsorProblems.length, undecided.length])

  // Decisions are saved at each step; anything chosen since the last save is unsaved.
  const saved = (data?.progress.decisions ?? {}) as Record<string, string>
  const dirty =
    !finished &&
    !!data &&
    Object.keys(decisions).some((k) => decisions[k] !== saved[k])
  useUnsavedChanges('guest-renewal', 'Your guest renewal decisions', dirty)
  const back = () => navigate(from.view)

  const { withTerms, termsDialog } = useTermsGate()
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (cause) {
      if (cause instanceof TermsNotAccepted) return // closed the terms: nothing was renewed
      setError(errorText(cause, "That didn't work."))
    } finally {
      setBusy(false)
    }
  }
  const go = (next: string) =>
    run(async () => {
      if (data) setData(await saveGuestRenewal(data.id, next, decisions))
      setStep(next)
    })

  if (!id) {
    return (
      <GovernancePage title="Guest renewal" description="Open a guest renewal from My Tasks or Guest Users." testId="guest-renewal-page">
        <EmptyNote>No guest is selected. <button className="text-primary underline" onClick={() => navigate('guest-users')}>Open Guest Users</button></EmptyNote>
      </GovernancePage>
    )
  }

  if (finished) {
    return (
      <GovernancePage title="Guest renewed" description={data?.email ?? ''} testId="guest-renewal-page">
        <Alert>
          <AlertTitle>{finished}</AlertTitle>
          <AlertDescription>The renewal is recorded under your name in the audit log.</AlertDescription>
        </Alert>
        <div className="flex gap-2">
          <Button onClick={() => navigate('access-reviews')}>Back to My Tasks</Button>
          <Button variant="outline" onClick={() => navigate('guest-users')}>Guest Users</Button>
        </div>
      </GovernancePage>
    )
  }

  const inv = invitationText(data?.invitation)
  return (
    <GovernancePage
      title={data ? `Renew ${data.displayName}` : 'Guest renewal'}
      description="You sponsor this external person. Confirm they still need access to your organisation, and to which workspaces."
      error={!data ? error : null}
      testId="guest-renewal-page"
    >
      <DetailBackBar from={from} current={data ? `Renew ${data.displayName}` : 'Guest renewal'} onBack={back} />
      <LeaveDialog what="Your guest renewal decisions" />
      {!data && !error && <LoadingRows rows={4} />}
      {data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_1fr]">
          <aside className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-3">
            <div className="flex flex-col gap-1">
              <StatusIndicator tone={renewalTone(data.renewalStatus)}>{data.renewalStatus}</StatusIndicator>
              <span className="truncate text-sm font-medium" title={data.email}>{data.email}</span>
              <span className="text-xs text-muted-foreground">Due {day(data.nextRenewalDue)}</span>
            </div>
            <StepList steps={STEPS} current={step} done={done} onSelect={(k) => go(k)} />
            {step === 'overview' && (
              <span className="flex" title={data.renewalStatus === 'Renewal Overdue' ? 'Reminders can’t be paused once the renewal is overdue.' : undefined}>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || data.renewalStatus === 'Renewal Overdue'}
                onClick={() => run(async () => setData(await snoozeGuestRenewal(data.id)))}
                className="w-full"
                data-testid="guest-remind-later"
              >
                <AlarmClock className="size-4" aria-hidden /> Remind me later
              </Button>
              </span>
            )}
            {data.snoozedUntil && <p className="text-xs text-muted-foreground">Reminders paused until {formatWhen(data.snoozedUntil)}.</p>}
          </aside>

          <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-border/70 bg-card p-4" data-testid={`guest-renewal-${step}`}>
            {step === 'overview' && (
              <>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                  <Fact label="Name">{data.displayName}</Fact>
                  <Fact label="Organisation">{data.organisation || '—'}</Fact>
                  <Fact label="Primary sponsor">{data.primarySponsor || 'None'}</Fact>
                  <Fact label="Secondary sponsor">{data.secondarySponsor || 'None'}</Fact>
                  <Fact label="Invitation accepted"><StatusIndicator tone={inv.tone}>{inv.text}</StatusIndicator></Fact>
                  <Fact label="Account">{data.enabled === true ? 'Enabled' : data.enabled === false ? 'Disabled' : data.userId ? 'Created in Entra ID; state not read yet' : 'Not created yet'}</Fact>
                  <Fact label="Last successful sign-in"><SignInValue guest={data} /></Fact>
                  <Fact label="Workspaces they can reach">{data.workspaces.length}</Fact>
                  <Fact label="Renewal deadline">{day(data.nextRenewalDue)}</Fact>
                  <Fact label="Why they have access">{data.justification || '—'}</Fact>
                  <Fact label="Last renewed">{data.lastRenewedAt ? `${formatWhen(data.lastRenewedAt)}` : 'Not yet'}</Fact>
                </dl>
                <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[13px] text-foreground/90">
                  <p className="font-medium">As a sponsor you answer for this guest’s access.</p>
                  <p>
                    Renew if they still need it; it then runs for {data.periodText} (until {day(data.nextIfRenewedNow)}). If it isn’t renewed by{' '}
                    {day(data.nextRenewalDue)}, it is reported to the administrators as overdue
                    {data.deadlineAction === 'disable'
                      ? data.disableEnforced
                        ? ` and the account is disabled in Entra ID. You then have ${data.recoveryDays} days to renew it, which re-enables it; after that it is ${data.deleteEnforced ? 'deleted from Entra ID' : 'marked for deletion (deletion is switched off in the policy)'}.`
                        : ' and marked to be disabled (disabling in Entra ID is switched off in the policy, so the account stays enabled).'
                      : '. The account isn’t disabled automatically.'}
                    {' '}A guest who hasn’t signed in for {data.inactivityThresholdDays} days is treated the same way, when sign-in activity can be read.
                  </p>
                  {data.recovery && !data.deletedFromEntraAt && (
                    <p className="mt-1 font-medium text-destructive" data-testid="guest-recovery">
                      Recovery period: renew by {day(data.recovery.until)} to restore the account. {data.recovery.reason}
                    </p>
                  )}
                </div>
                <CoverageNote text={data.workspaceCoverage} />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setAsking('remove')} data-testid="guest-ask-removal">
                      <UserMinus className="size-4" aria-hidden /> Remove this guest from the organisation
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setAsking('not-responsible')} data-testid="guest-not-responsible">
                      <UserX className="size-4" aria-hidden /> I’m not responsible for this guest
                    </Button>
                  </div>
                  <Button onClick={() => go('sponsors')} disabled={busy} data-testid="guest-start-renewal">Start renewal</Button>
                </div>
              </>
            )}

            {step === 'sponsors' && (
              <>
                <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {data.sponsorChecks.map((c) => (
                    <li key={c.role} className="flex flex-col gap-1 rounded-md border border-border/70 px-3 py-2" data-testid="sponsor-check">
                      <span className="text-xs text-muted-foreground">{c.role}</span>
                      <span className="text-sm font-medium">{c.upn ? shortUpn(c.upn) : 'Not named'}</span>
                      {c.problem ? (
                        <StatusIndicator tone="danger">{c.problem}</StatusIndicator>
                      ) : c.flag ? (
                        <StatusIndicator tone="warning">
                          <span data-testid="sponsor-flag">{c.flag} Still a sponsor; consider nominating a replacement.</span>
                        </StatusIndicator>
                      ) : (
                        <StatusIndicator tone="success">Valid</StatusIndicator>
                      )}
                    </li>
                  ))}
                </ul>
                <details className="rounded-md border border-border px-3 py-2" open={sponsorProblems.length > 0}>
                  <summary className="cursor-pointer text-sm font-medium">Change sponsors</summary>
                  <div className="mt-2 flex flex-col gap-2">
                    <SponsorField label="Primary sponsor" value={primary} onChange={setPrimary} />
                    <SponsorField label="Secondary sponsor" value={secondary} onChange={setSecondary} optional={!data.secondSponsorRequired} />
                    <Textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={2} maxLength={1000} aria-label="Reason" placeholder="Why the sponsors change (at least 10 characters)" />
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        disabled={busy || !primary || why.trim().length < 10}
                        onClick={() =>
                          run(async () => {
                            await changeGuestSponsors(data.id, primary, secondary, why.trim())
                            setWhy('')
                            setData(await saveGuestRenewal(data.id, 'sponsors', decisions))
                          })
                        }
                      >
                        Save sponsors
                      </Button>
                    </div>
                  </div>
                </details>
                <div className="flex justify-between border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => go('overview')} disabled={busy}>Back</Button>
                  <Button onClick={() => go('access')} disabled={busy || sponsorProblems.length > 0}>Continue</Button>
                </div>
              </>
            )}

            {step === 'access' && (
              <>
                <CoverageNote text={data.workspaceCoverage} />
                <AccessFollowUps items={data.accessFollowUps ?? []} />
                {data.workspaces.length === 0 ? (
                  <EmptyNote>This guest reaches none of the workspaces registered in RENORYS. Confirm and renew.</EmptyNote>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {data.workspaces.map((w) => (
                      <li key={w.workspaceId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 px-3 py-2" data-testid="guest-workspace">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{w.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {w.type} · {w.classification} · Business Owners {w.owners.map(shortUpn).join(', ') || '—'}
                          </span>
                          <AccessPaths paths={w.paths} />
                        </span>
                        <KeepRemove
                          value={decisions[w.workspaceId]}
                          onChange={(v) => setDecisions((d) => ({ ...d, [w.workspaceId]: v }))}
                          label={`Decision on ${w.name}`}
                        />
                        {decisions[w.workspaceId] === 'remove' && w.cantRemove.length > 0 && (
                          <Alert className="basis-full" data-testid="guest-cant-remove">
                            <ShieldAlert />
                            <AlertTitle>RENORYS can’t remove all of this access itself</AlertTitle>
                            <AlertDescription>
                              {w.cantRemove.map((s) => <p key={s.detail}>{s.how}</p>)}
                              <p>When you renew, the people who can do this are asked, and the administrators are told if the guest still has access after 7 days.</p>
                            </AlertDescription>
                          </Alert>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex justify-between border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => go('sponsors')} disabled={busy}>Back</Button>
                  <Button onClick={() => go('confirm')} disabled={busy || undecided.length > 0}>Continue</Button>
                </div>
              </>
            )}

            {step === 'confirm' && (
              <>
                <ul className="flex flex-col gap-1 text-sm">
                  <li>Sponsors: {shortUpn(data.primarySponsor)}{data.secondarySponsor ? ` and ${shortUpn(data.secondarySponsor)}` : ''}.</li>
                  <li>Kept: {data.workspaces.filter((w) => decisions[w.workspaceId] === 'keep').map((w) => w.name).join(', ') || 'none'}.</li>
                  <li>
                    Removed: {data.workspaces.filter((w) => decisions[w.workspaceId] === 'remove').map((w) => w.name).join(', ') || 'none'}
                    {data.workspaces.some((w) => decisions[w.workspaceId] === 'remove') ? ' (where you don’t own the workspace, or RENORYS can’t remove the access itself, the people who can are asked).' : '.'}
                  </li>
                  <li>Next renewal: {day(data.nextIfRenewedNow)}.</li>
                </ul>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} aria-label="Note" placeholder="Note (optional)" />
                <div className="flex justify-between border-t border-border/70 pt-3">
                  <Button variant="outline" onClick={() => go('access')} disabled={busy}>Back</Button>
                  <Button
                    disabled={busy || undecided.length > 0 || sponsorProblems.length > 0}
                    onClick={() =>
                      run(async () => {
                        const r = await withTerms((terms) => completeGuestRenewal(data.id, decisions, note.trim(), terms), {
                          acceptLabel: 'Acknowledge & Renew',
                          context: { guestName: data.displayName, role: 'Guest Sponsor', meta: `Renewal of ${data.displayName}` },
                        })
                        const last = r.renewals.at(-1)
                        const outcome = [
                          last?.removed.length ? ` Removed from ${last.removed.join(', ')}.` : '',
                          last?.removalAsked.length ? ` Still has access until someone acts: ${last.removalAsked.join(', ')}. See the guest’s details.` : '',
                        ].join('')
                        setFinished(`${data.displayName} is renewed until ${day(r.nextRenewalDue)}.${outcome}`)
                      })
                    }
                    data-testid="guest-renew-submit"
                  >
                    Renew guest
                  </Button>
                </div>
              </>
            )}
            <ActionError message={data ? error : null} />
          </section>
        </div>
      )}

      {termsDialog}
      <ReasonDialog
        kind={asking}
        onClose={() => setAsking(null)}
        onSubmit={async (text) => {
          if (!data || !asking) return
          if (asking === 'remove') {
            await askGuestRemoval(data.id, text)
            setFinished('Your request to remove this guest was sent to the administrators. Nothing changes until they decide.')
          } else {
            await notResponsibleForGuest(data.id, text)
            setFinished('Recorded: you are no longer a sponsor of this guest. The other sponsor, or the administrators, were told.')
          }
        }}
      />
    </GovernancePage>
  )
}

function ReasonDialog({
  kind,
  onClose,
  onSubmit,
}: {
  kind: 'not-responsible' | 'remove' | null
  onClose: () => void
  onSubmit: (text: string) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const remove = kind === 'remove'
  return (
    <Dialog open={kind !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent data-testid="guest-reason-dialog">
        <DialogHeader>
          <DialogTitle>{remove ? 'Ask for this guest to be removed?' : 'You’re not responsible for this guest?'}</DialogTitle>
          <DialogDescription>
            {remove
              ? 'The administrators decide. RENORYS doesn’t disable or delete the account itself.'
              : 'You stop being a sponsor. The other sponsor is asked to take over, or the administrators if there is nobody else.'}
          </DialogDescription>
        </DialogHeader>
        {remove && (
          <Alert>
            <ShieldAlert />
            <AlertTitle>Removing access to one workspace?</AlertTitle>
            <AlertDescription>Start the renewal instead and choose Remove for that workspace.</AlertDescription>
          </Alert>
        )}
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} aria-label="Reason" placeholder="Reason (at least 10 characters)" />
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button
            variant={remove ? 'destructive' : 'default'}
            disabled={busy || text.trim().length < 10}
            onClick={async () => {
              setBusy(true)
              setError(null)
              try {
                await onSubmit(text.trim())
                setText('')
                onClose()
              } catch (cause) {
                setError(errorText(cause, "That didn't work."))
              } finally {
                setBusy(false)
              }
            }}
          >
            {remove ? 'Ask for removal' : 'Confirm'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
