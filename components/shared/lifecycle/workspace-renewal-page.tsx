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
 * stops completion, so the renewal stays outstanding and the due date isn't moved. Business Owners always
 * complete it themselves (no manual escalation); an overdue renewal is escalated and locked automatically,
 * and a Service Administrator may unlock it temporarily so they can renew.
 *
 * Unique permissions (controlled ownership, 27 Dec 2026): every list, library, folder, file or list item with its
 * own permissions is listed, from a scan no older than a day (an older one is refreshed in the background
 * while the last results are shown). The owner marks each one still appropriate or needing remediation;
 * remediation is a Service Desk request, using the organisation's instructions. Nothing is removed.
 *
 * No steps, nothing saved half-way: leaving the page and coming back reads it again.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlarmClock, ExternalLink, KeyRound, RefreshCw, ShieldAlert, User, UserX, Users } from 'lucide-react'

import {
  completeWorkspaceRenewal,
  getWorkspaceRenewal,
  nominateOwner,
  snoozeWorkspaceRenewal,
  type PermissionDecision,
  type RenewalPermissionItem,
  type RenewalPerson,
  type WorkspaceRenewal,
  type RenewalGroup,
} from '@/lib/api/lifecycle'
import { lifecycleTarget, origin as originOf, type DetailOrigin } from '@/lib/lifecycle-target'
import { useUnsavedChanges } from '@/lib/unsaved-guard'
import { DetailBackBar, LeaveDialog } from '@/components/shared/detail-nav'
import { ServiceDeskInstructions, WorkspaceLockNotice } from '@/components/shared/lifecycle/lock-notice'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  const [perm, setPerm] = useState<Record<string, PermissionDecision>>({})
  // Where the renewal was opened from (My Tasks unless the opener said otherwise): Back and the breadcrumb.
  const [from] = useState<DetailOrigin>(
    () => originOf('workspace-renewal') ?? { view: 'access-reviews', label: 'Access Reviews', section: 'My Tasks' },
  )
  const [forced, setForced] = useState<Set<string>>(() => new Set())

  const load = useCallback(
    (signal?: AbortSignal) => {
      if (!id) return
      getWorkspaceRenewal(id, signal)
        .then((r) => {
          setData(r)
          // Invalid people who can be removed are removed: chosen from the start, and fixed.
          const must = new Set(r.people.sections.flatMap((s) => s.people.filter((p) => p.valid === false && p.removable).map((p) => p.key)))
          setRemoved(must)
          setForced(must)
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

  // Unsaved renewal decisions: leaving asks first (Back, the breadcrumb, the sidebar, reloading the tab).
  const dirty =
    !finished &&
    !!data?.canRenew &&
    (klass.decision !== undefined || Object.keys(perm).length > 0 || [...removed].some((k) => !forced.has(k)))
  useUnsavedChanges('workspace-renewal', 'Your renewal decisions', dirty)
  const back = () => navigate(from.view)
  const viewOnly = 'View only: you aren’t a Primary or Secondary Business Owner of this workspace.'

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
    const undecided = (data.permissions?.items ?? []).filter((i) => !perm[i.key]).length
    if (undecided) out.push(`Say whether each unique permission is still appropriate or needs remediation (${undecided} left).`)
    return out
  }, [data, invalidOwners.length, tooFew, classDecided, perm])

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
          <Button onClick={back} data-testid="detail-back">Back to {from.label}</Button>
        </div>
      </GovernancePage>
    )
  }

  const toggleKey = (key: string, v: 'keep' | 'remove') =>
    setRemoved((prev) => {
      const next = new Set(prev)
      if (v === 'remove') next.add(key)
      else next.delete(key)
      return next
    })
  const toggle = (p: RenewalPerson, v: 'keep' | 'remove') => toggleKey(p.key, v)

  return (
    <GovernancePage
      title={data ? `Renew ${data.name}` : 'Workspace renewal'}
      description="Check who owns this workspace and who has access. Invalid people are removed as part of the renewal."
      error={!data ? error : null}
      testId="workspace-renewal-page"
      actions={
        data?.canRenew ? (
          <span className="inline-flex" title={data.status === 'Renewal Overdue' ? 'Reminders can’t be paused once the renewal is overdue.' : undefined}>
            <Button
              variant="outline"
              size="sm"
              disabled={busy || data.status === 'Renewal Overdue'}
              onClick={() => run(async () => setData(await snoozeWorkspaceRenewal(data.workspaceId)))}
              data-testid="workspace-remind-later"
            >
              <AlarmClock className="size-4" aria-hidden /> Remind me later
            </Button>
          </span>
        ) : undefined
      }
    >
      <DetailBackBar from={from} current={data ? `Renew ${data.name}` : 'Workspace renewal'} onBack={back} />
      <LeaveDialog what="Your renewal decisions" />
      {!data && !error && <LoadingRows rows={5} />}
      {data && (
        <div className="flex flex-col gap-4" data-testid="workspace-renewal">
          {!data.canRenew && (
            <Alert data-testid="renewal-view-only">
              <ShieldAlert />
              <AlertTitle>View only</AlertTitle>
              <AlertDescription>
                Only the workspace’s Primary or Secondary Business Owners (or its named reviewers) renew it. You can see
                it here, but not make decisions.
              </AlertDescription>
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
                        disabledReason={!data.canRenew ? viewOnly : 'Saving the renewal…'}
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
                    <GroupRow
                      key={g.key ?? `${g.name}-${i}`}
                      group={g}
                      removed={!!g.key && removed.has(g.key)}
                      onDecide={(v) => g.key && toggleKey(g.key, v)}
                      disabled={!data.canRenew || busy}
                      disabledReason={!data.canRenew ? viewOnly : 'Saving the renewal…'}
                    />
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  Keep or remove each group’s access to this workspace. Removing a group takes away only its access here: the
                  Entra group, its members and its access to other workspaces are not changed. Who is in a group is managed
                  by the group’s owners.
                </p>
                {data.people.groups.some((g) => !g.removable) && data.permissions?.serviceDesk && (
                  <details className="text-xs text-muted-foreground" data-testid="group-service-desk">
                    <summary className="cursor-pointer text-primary">How to ask the Service Desk to remove a group</summary>
                    <ServiceDeskInstructions html={data.permissions.serviceDesk} testId="group-service-desk-instructions" />
                  </details>
                )}
              </div>
            )}
            {data.people.truncated && (
              <p className="text-xs text-warning-foreground">Only the first 500 people are listed. Remove access in Manage Workspaces for the rest.</p>
            )}
          </section>

          {data.permissions && (
            <PermissionsSection
              permissions={data.permissions}
              decisions={perm}
              onDecide={(key, d) => setPerm((prev) => ({ ...prev, [key]: d }))}
              onAll={() =>
                setPerm((prev) => {
                  const next = { ...prev }
                  for (const i of data.permissions.items) if (!next[i.key]) next[i.key] = { decision: 'appropriate' }
                  return next
                })
              }
              onReload={() => load()}
              disabled={!data.canRenew || busy}
              disabledReason={!data.canRenew ? viewOnly : 'Saving the renewal…'}
            />
          )}

          <section className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" data-testid="renewal-classification">
            <h2 className="text-sm font-semibold text-foreground">Classification</h2>
            <div className="flex flex-wrap items-center gap-3 text-sm" title={!data.canRenew ? viewOnly : undefined}>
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

          {data.canRenew && (
            <footer className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4">
              {blockers.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-muted-foreground" data-testid="renewal-blockers">
                  {blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              <ActionError message={error} />
              <div className="flex flex-wrap items-center gap-2">
                {/* A disabled button says why (on hover and to screen readers); the list above says it in full. */}
                <span title={blockers.length ? `Complete renewal needs: ${blockers.join(' ')}` : busy ? 'Saving the renewal…' : undefined}>
                <Button
                  aria-description={blockers.length ? `Complete renewal needs: ${blockers.join(' ')}` : undefined}
                  disabled={busy || blockers.length > 0}
                  onClick={() =>
                    run(async () => {
                      const out = await completeWorkspaceRenewal(data.workspaceId, {
                        remove: [...removed],
                        classification: klass as { decision: string },
                        permissions: perm,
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
                </span>
                <span className="text-xs text-muted-foreground">
                  {removed.size ? `${removed.size} to be removed.` : 'Nobody to be removed.'}
                </span>
              </div>
            </footer>
          )}
        </div>
      )}
    </GovernancePage>
  )
}

const KIND_LABEL: Record<RenewalPermissionItem['kind'], string> = {
  library: 'Library',
  list: 'List',
  folder: 'Folder',
  file: 'File',
  'list item': 'List item',
}

function PermissionsSection({
  permissions: p,
  decisions,
  onDecide,
  onAll,
  onReload,
  disabled,
  disabledReason,
}: {
  permissions: WorkspaceRenewal['permissions']
  decisions: Record<string, PermissionDecision>
  onDecide: (key: string, d: PermissionDecision) => void
  onAll: () => void
  onReload: () => void
  disabled: boolean
  disabledReason?: string
}) {
  const remediation = p.items.some((i) => decisions[i.key]?.decision === 'remediation')
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4" data-testid="renewal-permissions">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">
          Unique permissions{' '}
          <span className="font-normal text-muted-foreground">
            (lists, libraries, folders, files and list items with their own permissions)
          </span>
        </h2>
        {p.items.length > 0 && !disabled && (
          <Button size="xs" variant="outline" onClick={onAll} data-testid="permissions-all-appropriate">
            Mark the rest as still appropriate
          </Button>
        )}
      </header>
      <p className="text-xs text-muted-foreground" data-testid="renewal-permissions-scan">
        {p.scannedAt
          ? `From the permission scan of ${formatWhen(p.scannedAt)}${p.fresh ? '.' : ` (older than ${p.freshForHours} hours).`}`
          : 'No completed permission scan is held for this workspace yet.'}{' '}
        {p.refreshing && (
          <span className="text-foreground">
            A fresh scan is running in the background.{' '}
            <button type="button" className="inline-flex items-center gap-1 text-primary underline" onClick={onReload}>
              <RefreshCw className="size-3" aria-hidden /> Check again
            </button>
          </span>
        )}
        {p.failed && !p.refreshing && <span className="text-warning-foreground"> The last scan didn’t finish; these are the last complete results.</span>}
      </p>
      {p.items.length === 0 ? (
        <p className="px-3 py-1.5 text-xs text-muted-foreground" data-testid="renewal-permissions-none">
          {p.uniqueCount === 0 ? 'Everything inherits the site’s permissions.' : p.scannedAt ? 'None listed.' : 'Not known until a scan completes.'}
        </p>
      ) : (
        <ul className="flex flex-col rounded-md border border-border">
          {p.items.map((i) => (
            <PermissionRow key={i.key} item={i} value={decisions[i.key]} onDecide={(d) => onDecide(i.key, d)} disabled={disabled} disabledReason={disabledReason} />
          ))}
        </ul>
      )}
      {p.notListed > 0 && (
        <p className="text-xs text-warning-foreground">
          {p.notListed} more {p.notListed === 1 ? 'item has' : 'items have'} unique permissions and {p.notListed === 1 ? 'isn’t' : 'aren’t'} listed
          here. See Manage Workspace, Unique permissions; completing the renewal acknowledges them.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Unique permissions are kept: they may be approved exceptions made by authorised support. RENORYS never removes them or restores
        inheritance. Where one needs remediation, raise a Service Desk request for authorised support.
      </p>
      {remediation && (
        <div className="rounded-md border border-border bg-muted/20 p-3" data-testid="renewal-permissions-service-desk">
          <p className="mb-1 text-xs font-medium text-foreground">How to raise the Service Desk request</p>
          <ServiceDeskInstructions html={p.serviceDesk} testId="permissions-service-desk-instructions" />
        </div>
      )}
    </section>
  )
}

function PermissionRow({
  item: i,
  value,
  onDecide,
  disabled,
  disabledReason,
}: {
  item: RenewalPermissionItem
  value: PermissionDecision | undefined
  onDecide: (d: PermissionDecision) => void
  disabled: boolean
  disabledReason?: string
}) {
  const where = i.path ? `${i.library}/${i.path}` : i.library
  return (
    <li className="flex flex-col gap-1.5 border-b border-border px-3 py-2 text-sm last:border-b-0" data-testid="renewal-permission">
      <div className="flex flex-wrap items-center gap-2">
        <KeyRound className="size-3.5 text-muted-foreground" aria-hidden />
        <Badge variant="secondary">{KIND_LABEL[i.kind] ?? i.kind}</Badge>
        <a href={i.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-foreground hover:underline">
          {where} <ExternalLink className="size-3 text-muted-foreground" aria-hidden />
        </a>
        <span className="ml-auto">
          <div
            role="radiogroup"
            aria-label={`Decision on ${where}`}
            title={disabled ? disabledReason : undefined}
            className={cn('inline-flex overflow-hidden rounded-md border border-border', disabled && 'cursor-not-allowed')}
          >
            {(
              [
                ['appropriate', 'Still appropriate'],
                ['remediation', 'Needs remediation'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={value?.decision === v}
                disabled={disabled}
                onClick={() => onDecide({ ...value, decision: v })}
                className={cn(
                  'px-3 py-1 text-xs font-medium transition-colors disabled:opacity-55',
                  value?.decision === v
                    ? v === 'appropriate'
                      ? 'bg-success text-success-foreground'
                      : 'bg-warning/25 text-foreground ring-1 ring-inset ring-warning'
                    : 'bg-card text-foreground/80 enabled:hover:bg-muted',
                )}
                data-testid={`permission-${v}`}
              >
                {label}
              </button>
            ))}
          </div>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {i.whoCount ? `Who: ${i.who.join('; ')}${i.whoCount > i.who.length ? ` and ${i.whoCount - i.who.length} more` : ''}.` : 'Nobody.'}{' '}
        {i.differences.length ? `Compared with ${i.comparedWith}: ${i.differences.join('; ')}.` : `Same people as ${i.comparedWith}.`}
      </p>
      {value?.decision === 'remediation' && (
        <div className="flex flex-wrap gap-2">
          <Input
            className="min-w-[14rem] flex-1"
            placeholder="What needs to change (optional)"
            value={value.note ?? ''}
            onChange={(e) => onDecide({ ...value, note: e.target.value })}
            aria-label={`What needs to change on ${where}`}
            disabled={disabled}
          />
          <Input
            className="w-44"
            placeholder="Service Desk ticket (optional)"
            value={value.ticket ?? ''}
            onChange={(e) => onDecide({ ...value, ticket: e.target.value })}
            aria-label={`Service Desk ticket for ${where}`}
            disabled={disabled}
          />
        </div>
      )}
    </li>
  )
}

function GroupRow({
  group: g,
  removed,
  onDecide,
  disabled,
  disabledReason,
}: {
  group: RenewalGroup
  removed: boolean
  onDecide: (v: 'keep' | 'remove') => void
  disabled: boolean
  disabledReason: string
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 text-sm last:border-b-0" data-testid="renewal-group">
      <Users className="size-3.5 text-muted-foreground" aria-hidden />
      <span className="text-foreground">{g.name}</span>
      <Badge variant="secondary" data-testid="renewal-group-level">{g.level}</Badge>
      <span className="text-xs text-muted-foreground" data-testid="renewal-group-source">{g.source}</span>
      <span className="ml-auto">
        {g.removable ? (
          <KeepRemove
            value={removed ? 'remove' : 'keep'}
            onChange={onDecide}
            label={`Keep or remove the access of ${g.name}`}
            disabled={disabled}
            disabledReason={disabledReason}
          />
        ) : (
          <span className="text-xs text-muted-foreground" data-testid="renewal-group-not-removable">{g.notRemovable}</span>
        )}
      </span>
    </li>
  )
}

function PersonRow({
  person: p,
  removed,
  onDecide,
  disabled,
  disabledReason,
}: {
  person: RenewalPerson
  removed: boolean
  onDecide: (v: 'keep' | 'remove') => void
  disabled: boolean
  disabledReason?: string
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
            <KeepRemove value={removed ? 'remove' : 'keep'} onChange={onDecide} label={`Keep or remove ${p.name}`} disabled={disabled} disabledReason={disabledReason} />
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
                {o.replacement && (
                  <span className="ml-auto text-xs text-muted-foreground" data-testid="owner-replacement-pending">
                    {invalid ? 'Replacement asked' : 'Ownership change asked'}: {shortUpn(o.replacement.subject)} ({o.replacement.status})
                  </span>
                )}
                {!o.replacement && data.canManage && choosing !== o.upn && (
                  <Button size="xs" variant="outline" className="ml-auto" onClick={() => setChoosing(o.upn)}
                          data-testid={invalid ? 'owner-replace-open' : 'owner-change-open'}>
                    {invalid ? 'Nominate a replacement' : 'Change owner'}
                  </Button>
                )}
              </div>
              {choosing === o.upn && (
                <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/20 p-2">
                  <SponsorField label="New Business Owner" value={who} onChange={setWho} testId="owner-replace-person" />
                  <Input placeholder="Why (optional)" value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Why" />
                  <p className="text-xs text-muted-foreground">
                    {invalid
                      ? 'Recorded in RENORYS only: it doesn’t make them a SharePoint or Microsoft 365 group owner. Approved like any ownership change.'
                      : `An ownership change: the new Business Owner must accept it (their approval accepts the responsibility), and it is approved like any ownership change. Until then ${shortUpn(o.upn)} stays the owner and nothing changes; once accepted, the workspace moves to the new owner's tasks.`}
                  </p>
                  <div className="flex gap-2">
                    <span className="inline-flex" title={!who ? 'Choose the new Business Owner first.' : undefined}>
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
                      {invalid ? 'Ask for the replacement' : 'Ask for the ownership change'}
                    </Button>
                    </span>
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
