'use client'

/**
 * Workspace renewal (both themes): one page, read fresh each time.
 *
 * A Business Owner sees the workspace's Business Owners, then its Owners, Members and Visitors (the
 * people in its SharePoint groups, its Microsoft 365 group and direct library permissions), each
 * checked against the directory. Invalid people (left the organisation, or disabled) are
 * highlighted: invalid Members and Visitors are removed as part of the renewal and can't be kept;
 * an invalid Business Owner must be replaced first (a replacement is nominated here, recorded in
 * RENORYS only and approved as any ownership change). Valid people are kept unless the owner
 * chooses to remove them. Then the classification is confirmed (or a change asked for) and the
 * renewal completed: that is the workspace's access review sign-off, which sets the next due date.
 *
 * One Workspace Renewal & Recertification process (26 Dec 2026): this page is the only place a workspace
 * is certified; Certifications and My Tasks → Access Reviews open it (Review & Renew). Anything outstanding
 * stops completion, so the renewal stays outstanding and the due date isn't moved. A Business Owner who
 * can't resolve something escalates it here to a governance administrator, who then completes it here.
 *
 * No steps, nothing saved half-way: leaving the page and coming back reads it again.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlarmClock, ShieldAlert, User, UserX, Users } from 'lucide-react'

import {
  completeWorkspaceRenewal,
  escalateWorkspaceRenewal,
  getWorkspaceRenewal,
  nominateOwner,
  snoozeWorkspaceRenewal,
  type RenewalPerson,
  type WorkspaceRenewal,
} from '@/lib/api/lifecycle'
import { lifecycleTarget } from '@/lib/lifecycle-target'
import { WorkspaceLockNotice } from '@/components/shared/lifecycle/lock-notice'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { ActionError, EmptyNote, GovernancePage, LoadingRows, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { KeepRemove, SponsorField, day, renewalTone, selectClass } from '@/components/shared/lifecycle/common'

const CLASSES = ['Internal', 'Confidential', 'Strictly Confidential', 'External Limited']

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="truncate text-sm text-foreground">{children}</span>
    </div>
  )
}

export function WorkspaceRenewalPage({ navigate }: { navigate: Navigate }) {
  const id = lifecycleTarget('workspace-renewal')
  const openWorkspace = useOpenWorkspace()
  const [data, setData] = useState<WorkspaceRenewal | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [removed, setRemoved] = useState<Set<string>>(() => new Set())
  const [klass, setKlass] = useState<{ decision?: 'confirmed' | 'change'; to?: string; reason?: string }>({})
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState<string | null>(null)
  // Escalation to a governance administrator: the reason, while it is being written.
  const [escalating, setEscalating] = useState(false)
  const [why, setWhy] = useState('')

  const load = useCallback(
    (signal?: AbortSignal) => {
      if (!id) return
      getWorkspaceRenewal(id, signal)
        .then((r) => {
          setData(r)
          // Invalid people who can be removed are removed: chosen from the start, and fixed.
          setRemoved(
            new Set(r.people.sections.flatMap((s) => s.people.filter((p) => p.valid === false && p.removable).map((p) => p.key))),
          )
        })
        .catch((cause) => !signal?.aborted && setError(errorText(cause, "Couldn't open this renewal.")))
    },
    [id],
  )
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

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

  const invalidOwners = (data?.owners ?? []).filter((o) => o.valid === false)
  const tooFew = data ? data.owners.length < data.minimumOwners : false
  const classDecided =
    klass.decision === 'confirmed' || (klass.decision === 'change' && !!klass.to && (klass.reason ?? '').trim().length >= 10)
  const blockers = useMemo(() => {
    if (!data) return []
    const out: string[] = []
    if (data.lock.inForce) out.push('The workspace is locked: raise a service ticket to ask for a temporary unlock, then renew it.')
    if (invalidOwners.length) out.push(`Replace the invalid Business Owner${invalidOwners.length > 1 ? 's' : ''} first.`)
    if (tooFew) out.push(`${data.classification} workspaces need ${data.minimumOwners} Business Owners.`)
    if (data.people.error) out.push(data.people.error)
    if (!classDecided) out.push('Confirm the classification, or ask for a change.')
    return out
  }, [data, invalidOwners.length, tooFew, classDecided])

  if (!id) {
    return (
      <GovernancePage title="Workspace renewal" description="Open a workspace renewal from My Tasks." testId="workspace-renewal-page">
        <EmptyNote>
          No workspace is selected.{' '}
          <button className="text-primary underline" onClick={() => navigate('access-reviews')}>
            Open My Tasks
          </button>
        </EmptyNote>
      </GovernancePage>
    )
  }
  if (finished) {
    return (
      <GovernancePage title="Workspace renewed" description={data?.name ?? ''} testId="workspace-renewal-page">
        <Alert data-testid="workspace-renewal-done">
          <AlertTitle>{finished}</AlertTitle>
          <AlertDescription>The renewal is the workspace’s access review sign-off, recorded under your name in the audit log.</AlertDescription>
        </Alert>
        <div className="flex gap-2">
          <Button onClick={() => navigate('access-reviews')}>Back to My Tasks</Button>
        </div>
      </GovernancePage>
    )
  }

  const toggle = (p: RenewalPerson, v: 'keep' | 'remove') =>
    setRemoved((prev) => {
      const next = new Set(prev)
      if (v === 'remove') next.add(p.key)
      else next.delete(p.key)
      return next
    })

  return (
    <GovernancePage
      title={data ? `Renew ${data.name}` : 'Workspace renewal'}
      description="Check who owns this workspace and who has access. Invalid people are removed as part of the renewal."
      error={!data ? error : null}
      testId="workspace-renewal-page"
      actions={
        data?.canRenew && !data.resolvesEscalation ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy || data.status === 'Renewal Overdue'}
            onClick={() => run(async () => setData(await snoozeWorkspaceRenewal(data.workspaceId)))}
            data-testid="workspace-remind-later"
          >
            <AlarmClock className="size-4" aria-hidden /> Remind me later
          </Button>
        ) : undefined
      }
    >
      {!data && !error && <LoadingRows rows={5} />}
      {data && (
        <div className="flex flex-col gap-4" data-testid="workspace-renewal">
          {data.escalation && (
            <Alert data-testid="renewal-escalated">
              <ShieldAlert />
              <AlertTitle>Escalated to a governance administrator</AlertTitle>
              <AlertDescription>
                <span className="block">
                  {shortUpn(data.escalation.by)}
                  {data.escalation.at ? `, ${formatWhen(data.escalation.at)}` : ''}: {data.escalation.notes}
                </span>
                <span className="block">
                  The renewal stays outstanding and the workspace isn’t certified until it is completed
                  {data.resolvesEscalation ? '. Complete it below: the same checks apply.' : ' by a governance administrator.'}
                </span>
              </AlertDescription>
            </Alert>
          )}
          {!data.canRenew && !data.escalation && (
            <Alert>
              <ShieldAlert />
              <AlertTitle>Read only</AlertTitle>
              <AlertDescription>Only the workspace’s Business Owners or reviewers renew it.</AlertDescription>
            </Alert>
          )}
          <WorkspaceLockNotice lock={data.lock} />

          <section className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-card p-4 sm:grid-cols-3 lg:grid-cols-6">
            <Fact label="Status">
              <StatusIndicator tone={renewalTone(data.status)}>{data.status}</StatusIndicator>
            </Fact>
            <Fact label="Due">{day(data.due)}</Fact>
            <Fact label="Classification">
              {data.classification} ({data.classificationCode})
            </Fact>
            <Fact label="Type">{data.type}</Fact>
            <Fact label="Last renewed">{data.lastRenewal ? `${day(data.lastRenewal)} · ${shortUpn(data.lastRenewedBy)}` : 'Not yet'}</Fact>
            <Fact label="Renewal period">{data.policy.period}</Fact>
            <p className="col-span-full text-xs text-muted-foreground">
              {data.consequence}
              {data.snoozedUntil ? ` Reminders paused until ${formatWhen(data.snoozedUntil)}.` : ''}
              {data.url && (
                <>
                  {' '}
                  <button type="button" className="text-primary underline" onClick={() => openWorkspace(data.workspaceId)}>
                    Open the workspace
                  </button>
                </>
              )}
            </p>
          </section>

          <OwnersSection data={data} busy={busy} run={run} onChanged={setData} />

          <section className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4" data-testid="renewal-people">
            <header className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">Owners, Members and Visitors</h2>
              {data.people.invalid > 0 && (
                <span className="text-xs font-medium text-destructive" data-testid="renewal-invalid-count">
                  {data.people.invalid} invalid {data.people.invalid === 1 ? 'person' : 'people'}: removed as part of the renewal
                </span>
              )}
            </header>
            {data.people.error && <ActionError message={data.people.error} />}
            {data.people.sections.map((section) => (
              <div key={section.key} className="flex flex-col gap-1" data-testid={`renewal-section-${section.key}`}>
                <h3 className="text-xs font-medium text-foreground">
                  {section.title} · {section.people.length}{' '}
                  <span className="font-normal text-muted-foreground">({section.level})</span>
                </h3>
                {section.people.length === 0 ? (
                  <p className="px-3 py-1.5 text-xs text-muted-foreground">Nobody.</p>
                ) : (
                  <ul className="flex flex-col rounded-md border border-border">
                    {section.people.map((p) => (
                      <PersonRow
                        key={p.key}
                        person={p}
                        removed={removed.has(p.key)}
                        onDecide={(v) => toggle(p, v)}
                        disabled={!data.canRenew || busy}
                      />
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {data.people.groups.length > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="text-xs font-medium text-foreground">Groups with access</h3>
                <ul className="flex flex-col rounded-md border border-border">
                  {data.people.groups.map((g, i) => (
                    <li key={`${g.name}-${i}`} className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 text-sm last:border-b-0">
                      <Users className="size-3.5 text-muted-foreground" aria-hidden />
                      <span className="text-foreground">{g.name}</span>
                      <span className="text-xs text-muted-foreground">{g.note}</span>
                      <Badge variant="secondary" className="ml-auto">{g.level}</Badge>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">Membership of groups is managed by their owners, not reviewed here.</p>
              </div>
            )}
            {data.people.truncated && (
              <p className="text-xs text-warning-foreground">Only the first 500 people are listed. Remove access in Manage Workspaces for the rest.</p>
            )}
          </section>

          <section className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" data-testid="renewal-classification">
            <h2 className="text-sm font-semibold text-foreground">Classification</h2>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="classification"
                  checked={klass.decision === 'confirmed'}
                  onChange={() => setKlass({ decision: 'confirmed' })}
                  disabled={!data.canRenew}
                  data-testid="classification-confirm"
                />
                {data.classification} is still right
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="classification"
                  checked={klass.decision === 'change'}
                  onChange={() => setKlass({ decision: 'change', to: '', reason: '' })}
                  disabled={!data.canRenew}
                  data-testid="classification-change"
                />
                Ask for a change
              </label>
            </div>
            {klass.decision === 'change' && (
              <div className="flex flex-wrap gap-2">
                <select
                  className={selectClass}
                  value={klass.to ?? ''}
                  onChange={(e) => setKlass({ ...klass, to: e.target.value })}
                  aria-label="New classification"
                >
                  <option value="">Choose…</option>
                  {CLASSES.filter((c) => c !== data.classification).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <Input
                  className="min-w-[16rem] flex-1"
                  placeholder="Why (at least 10 characters)"
                  value={klass.reason ?? ''}
                  onChange={(e) => setKlass({ ...klass, reason: e.target.value })}
                  aria-label="Why the classification should change"
                />
                <p className="w-full text-xs text-muted-foreground">RENORYS doesn’t change labels here: the administrators are asked.</p>
              </div>
            )}
          </section>

          {data.reviewExceptions.length > 0 && (
            <p className="text-xs text-muted-foreground" data-testid="renewal-exceptions">
              Completing the renewal also acknowledges what RENORYS can’t show:{' '}
              {data.reviewExceptions.map((x) => `${x.label} (${x.reason})`).join('; ')}
            </p>
          )}

          {(data.canRenew || data.canEscalate) && (
            <footer className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4">
              {data.canRenew && blockers.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-muted-foreground" data-testid="renewal-blockers">
                  {blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              <ActionError message={error} />
              <div className="flex flex-wrap items-center gap-2">
                {data.canRenew && (
                <Button
                  disabled={busy || blockers.length > 0}
                  onClick={() =>
                    run(async () => {
                      const out = await completeWorkspaceRenewal(data.workspaceId, {
                        remove: [...removed],
                        classification: klass as { decision: string },
                      })
                      setFinished(
                        `Renewed${out.renewal.removed.length ? `; removed ${out.renewal.removed.length}` : ''}. Next renewal ${day(out.renewal.nextDue)}.`,
                      )
                    })
                  }
                  data-testid="workspace-renew-submit"
                >
                  Complete renewal
                </Button>
                )}
                {data.canEscalate && !escalating && (
                  <Button variant="outline" disabled={busy} onClick={() => setEscalating(true)} data-testid="workspace-escalate">
                    Escalate
                  </Button>
                )}
                {data.canRenew && (
                  <span className="text-xs text-muted-foreground">
                    {removed.size ? `${removed.size} to be removed.` : 'Nobody to be removed.'}
                  </span>
                )}
              </div>
              {escalating && (
                <div className="flex flex-col gap-2" data-testid="workspace-escalate-form">
                  <p className="text-xs text-muted-foreground">
                    Something you can’t resolve here? A governance administrator takes the renewal over. It stays outstanding,
                    and the workspace isn’t certified, until they complete it.
                  </p>
                  <Textarea
                    value={why}
                    onChange={(e) => setWhy(e.target.value)}
                    placeholder="Why it needs a governance administrator (at least 10 characters)"
                    aria-label="Why the renewal is escalated"
                    rows={3}
                    maxLength={2000}
                    data-testid="workspace-escalate-notes"
                  />
                  <div className="flex gap-2">
                    <Button
                      disabled={busy || why.trim().length < 10}
                      onClick={() =>
                        run(async () => {
                          setData(await escalateWorkspaceRenewal(data.workspaceId, why.trim()))
                          setEscalating(false)
                          setWhy('')
                        })
                      }
                      data-testid="workspace-escalate-submit"
                    >
                      Escalate to a governance administrator
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setEscalating(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </footer>
          )}
        </div>
      )}
    </GovernancePage>
  )
}

function PersonRow({
  person: p,
  removed,
  onDecide,
  disabled,
}: {
  person: RenewalPerson
  removed: boolean
  onDecide: (v: 'keep' | 'remove') => void
  disabled: boolean
}) {
  const invalid = p.valid === false
  return (
    <li
      className={cn('flex flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 text-sm last:border-b-0', invalid && 'bg-destructive/5')}
      data-testid="renewal-person"
      data-invalid={invalid ? 'true' : undefined}
    >
      {invalid ? <UserX className="size-3.5 text-destructive" aria-hidden /> : <User className="size-3.5 text-muted-foreground" aria-hidden />}
      <span className="text-foreground">{p.name}</span>
      <span className="truncate text-xs text-muted-foreground">{p.email ?? ''}</span>
      {p.guest && <Badge variant="outline">Guest</Badge>}
      {invalid && (
        <Badge variant="destructive" data-testid="renewal-person-invalid">
          {p.problem}
        </Badge>
      )}
      <span className="hidden text-xs text-muted-foreground md:inline">{p.source}</span>
      <span className="ml-auto">
        {p.removable ? (
          invalid ? (
            <span className="text-xs font-medium text-destructive">Removed at renewal</span>
          ) : (
            <KeepRemove value={removed ? 'remove' : 'keep'} onChange={onDecide} label={`Keep or remove ${p.name}`} disabled={disabled} />
          )
        ) : (
          <span className="text-xs text-muted-foreground">{p.notRemovable}</span>
        )}
      </span>
    </li>
  )
}

function OwnersSection({
  data,
  busy,
  run,
  onChanged,
}: {
  data: WorkspaceRenewal
  busy: boolean
  run: (fn: () => Promise<void>) => Promise<void>
  onChanged: (d: WorkspaceRenewal) => void
}) {
  const [choosing, setChoosing] = useState<string | null>(null)
  const [who, setWho] = useState('')
  const [why, setWhy] = useState('')
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" data-testid="renewal-owners">
      <h2 className="text-sm font-semibold text-foreground">
        Business Owners{' '}
        <span className="font-normal text-muted-foreground">({data.minimumOwners} needed; accountable in RENORYS)</span>
      </h2>
      <ul className="flex flex-col rounded-md border border-border">
        {data.owners.map((o) => {
          const invalid = o.valid === false
          return (
            <li
              key={o.upn}
              className={cn('flex flex-col gap-2 border-b border-border px-3 py-2 text-sm last:border-b-0', invalid && 'bg-destructive/5')}
              data-testid="owner-check"
              data-invalid={invalid ? 'true' : undefined}
            >
              <div className="flex flex-wrap items-center gap-2">
                {invalid ? <UserX className="size-3.5 text-destructive" aria-hidden /> : <User className="size-3.5 text-muted-foreground" aria-hidden />}
                <span className="text-foreground">{o.upn}</span>
                <Badge variant="secondary">{o.position}</Badge>
                {invalid && <Badge variant="destructive">{o.problem}</Badge>}
                {o.flag && (
                  <span className="text-xs text-warning" data-testid="owner-flag">
                    {o.flag} Still a Business Owner; consider nominating a replacement.
                  </span>
                )}
                {o.valid === null && <span className="text-xs text-muted-foreground">Couldn’t be checked just now</span>}
                {invalid && o.replacement && (
                  <span className="ml-auto text-xs text-muted-foreground" data-testid="owner-replacement-pending">
                    Replacement asked: {shortUpn(o.replacement.subject)} ({o.replacement.status})
                  </span>
                )}
                {invalid && !o.replacement && data.canManage && choosing !== o.upn && (
                  <Button size="xs" variant="outline" className="ml-auto" onClick={() => setChoosing(o.upn)} data-testid="owner-replace-open">
                    Nominate a replacement
                  </Button>
                )}
              </div>
              {choosing === o.upn && (
                <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/20 p-2">
                  <SponsorField label="New Business Owner" value={who} onChange={setWho} testId="owner-replace-person" />
                  <Input placeholder="Why (optional)" value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Why" />
                  <p className="text-xs text-muted-foreground">
                    Recorded in RENORYS only: it doesn’t make them a SharePoint or Microsoft 365 group owner. Approved like any
                    ownership change.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={busy || !who}
                      onClick={() =>
                        run(async () => {
                          onChanged(await nominateOwner(data.workspaceId, o.upn, who, why))
                          setChoosing(null)
                          setWho('')
                          setWhy('')
                        })
                      }
                      data-testid="owner-replace-submit"
                    >
                      Ask for the replacement
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setChoosing(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
