'use client'

/**
 * Lifecycle policies (Settings, both themes): how often workspaces of each classification and
 * guests are renewed, when and how often their owners and sponsors are told, and how guests are
 * asked for. A governance administrator changes it with a reason; every version is kept with what
 * changed. Each schedule's timeline is previewed before saving.
 *
 * The workspace periods are the same values as "Certify … workspaces every" above (either place
 * changes both). At the deadline a workspace can be locked (NoAccess or ReadOnly; permissions are
 * kept) and a guest disabled, then deleted if not renewed in the recovery period. Whether those are carried out in Microsoft 365 is a
 * separate switch, off by default: while it is off they are recorded as pending only.
 */

import { useEffect, useMemo, useState } from 'react'
import { History, Save } from 'lucide-react'

import {
  getLifecyclePolicy,
  previewLifecyclePolicy,
  saveLifecyclePolicy,
  type Duration,
  type LifecyclePolicy,
  type PolicyPage,
  type Schedule,
  type Unit,
} from '@/lib/api/lifecycle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ActionError, InfoTip, LoadingRows, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { cn } from '@/lib/utils'

const CODES: Record<string, string> = {
  Internal: 'INT',
  Confidential: 'CONF',
  'Strictly Confidential': 'SCONF',
  'External Limited': 'EXT',
}
const UNITS: Unit[] = ['hours', 'days', 'months']
const small = 'h-8 rounded-md border border-input bg-background px-2 text-xs'

function DurationField({ value, onChange, label, disabled }: { value: Duration; onChange: (d: Duration) => void; label: string; disabled: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Input
        type="number"
        min={0}
        className="h-8 w-16 text-xs"
        value={value.value}
        disabled={disabled}
        aria-label={`${label}: number`}
        onChange={(e) => onChange({ ...value, value: Math.max(0, Number(e.target.value)) })}
      />
      <select className={small} value={value.unit} disabled={disabled} aria-label={`${label}: unit`} onChange={(e) => onChange({ ...value, unit: e.target.value as Unit })}>
        {UNITS.map((u) => (
          <option key={u} value={u}>{u}</option>
        ))}
      </select>
    </span>
  )
}

const FIELDS: { key: keyof Schedule; label: string; tip: string }[] = [
  { key: 'period', label: 'Renew every', tip: 'How long a renewal lasts. 1 day to 36 months (guests: up to 365 days).' },
  { key: 'leadTime', label: 'First notice before due', tip: 'When the first notice goes, before the due date. Shorter than the period; at most 90 days.' },
  { key: 'interval', label: 'Then every', tip: 'Time between notices before the due date.' },
  { key: 'overdueInterval', label: 'Overdue reminder every', tip: 'Reminders to the owners or sponsors once it is overdue.' },
  { key: 'grace', label: 'Escalate after due', tip: 'How long after the due date it is escalated to the administrators. 0: on the due date.' },
]

const ACTION_TEXT: Record<string, string> = {
  record: 'Mark overdue and escalate',
  lock: 'Lock the workspace (permissions kept)',
  disable: 'Disable the guest account (recovery period, then deletion if switched on)',
}

function ScheduleRow({
  name,
  schedule,
  onChange,
  disabled,
  timeline,
  actions,
}: {
  name: string
  schedule: Schedule
  onChange: (s: Schedule) => void
  disabled: boolean
  timeline?: string[]
  actions: string[]
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-border/70 px-4 py-3 first:border-t-0" data-testid={`policy-${(CODES[name] ?? name).toLowerCase()}`}>
      <span className="text-sm font-medium text-foreground">
        {name} {CODES[name] && <span className="text-muted-foreground">({CODES[name]})</span>}
      </span>
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
        {FIELDS.map((f) => (
          <label key={f.key} className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              {f.label}
              <InfoTip label={`About ${f.label.toLowerCase()}`}>{f.tip}</InfoTip>
            </span>
            <DurationField value={schedule[f.key] as Duration} onChange={(d) => onChange({ ...schedule, [f.key]: d })} label={`${name} ${f.label}`} disabled={disabled} />
          </label>
        ))}
        <label className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            Notices before due
            <InfoTip label="About notices">How many notices go before the due date (1 to 10), the interval apart, all within the lead time.</InfoTip>
          </span>
          <Input
            type="number"
            min={1}
            max={10}
            className="h-8 w-16 text-xs"
            value={schedule.notices}
            disabled={disabled}
            aria-label={`${name} notices`}
            onChange={(e) => onChange({ ...schedule, notices: Math.max(1, Math.min(10, Number(e.target.value))) })}
          />
        </label>
        <label className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          At the deadline
          <select
            className={small}
            value={schedule.action}
            disabled={disabled}
            aria-label={`${name} action at the deadline`}
            onChange={(e) => onChange({ ...schedule, action: e.target.value })}
            data-testid="policy-action"
          >
            {actions.map((a) => (
              <option key={a} value={a}>{ACTION_TEXT[a]}</option>
            ))}
          </select>
        </label>
        {schedule.action === 'lock' && (
          <label className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              Lock as
              <InfoTip label="About the lock">
                NoAccess: nobody can open the site. ReadOnly: it can be read, not changed. Either way groups, members, sharing links and content are untouched, and unlocking restores access as it was.
              </InfoTip>
            </span>
            <select
              className={small}
              value={schedule.lockMode ?? 'NoAccess'}
              disabled={disabled}
              aria-label={`${name} lock as`}
              onChange={(e) => onChange({ ...schedule, lockMode: e.target.value as 'NoAccess' | 'ReadOnly' })}
            >
              <option value="NoAccess">NoAccess</option>
              <option value="ReadOnly">ReadOnly</option>
            </select>
          </label>
        )}
      </div>
      {timeline && (
        <p className="text-xs text-muted-foreground" data-testid="policy-timeline">
          {timeline.join(' · ')}
        </p>
      )}
    </div>
  )
}

const list = (v: string) => v.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)

export function LifecyclePolicySection() {
  const [page, setPage] = useState<PolicyPage | null>(null)
  const [draft, setDraft] = useState<LifecyclePolicy | null>(null)
  const [reason, setReason] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [timelines, setTimelines] = useState<Record<string, string[]> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    getLifecyclePolicy(controller.signal)
      .then((p) => {
        setPage(p)
        setDraft(p.policy)
        setTimelines(p.timelines)
      })
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "Couldn't read the lifecycle policies.")))
    return () => controller.abort()
  }, [])

  const changed = useMemo(() => Boolean(page && draft && JSON.stringify(page.policy) !== JSON.stringify(draft)), [page, draft])
  useEffect(() => {
    if (!draft || !changed) return
    const controller = new AbortController()
    const t = setTimeout(() => {
      previewLifecyclePolicy(draft, controller.signal)
        .then((r) => {
          setProblem(r.valid ? null : r.problem ?? 'Not valid.')
          if (r.timelines) setTimelines(r.timelines)
        })
        .catch(() => undefined)
    }, 400)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [draft, changed])

  const can = Boolean(page?.canChange)
  const save = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    try {
      const out = await saveLifecyclePolicy(draft, reason.trim())
      setPage((p) => (p ? { ...p, policy: out.policy, history: out.history } : p))
      setDraft(out.policy)
      setReason('')
      setSaved(`Saved as version ${out.policy.version ?? ''}. Dates already set stay; the new schedule applies from each item's next cycle.`)
    } catch (cause) {
      setError(errorText(cause, "Couldn't save the lifecycle policy."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs" aria-label="Lifecycle policies" data-testid="lifecycle-policies">
      <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3 pb-2">
        <div className="flex flex-col">
          <h2 className="text-base font-semibold text-foreground">Lifecycle policies</h2>
          <p className="text-xs text-muted-foreground">
            How often workspaces and guests are renewed, and when owners and sponsors are told.
            {draft?.version ? ` Version ${draft.version}${page?.policy.updatedBy ? `, by ${shortUpn(page.policy.updatedBy)} ${formatWhen(page.policy.updatedAt)}` : ''}.` : ''}
            {!can && page ? ' Read only: a Workspaces Administrator (Administration → Users & Access) changes it.' : ''}
          </p>
        </div>
      </header>
      {!draft && !error && <div className="px-4 pb-3"><LoadingRows rows={3} /></div>}
      {draft && (
        <>
          <div className="flex flex-col border-t border-border/70">
            <span className="px-4 pt-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Workspaces</span>
            {(Object.keys(CODES) as (keyof LifecyclePolicy['workspace'])[]).map((name) => (
              <ScheduleRow
                key={name}
                name={name}
                schedule={draft.workspace[name]}
                disabled={!can || busy}
                timeline={timelines?.[name]}
                actions={['record', 'lock']}
                onChange={(s) => setDraft({ ...draft, workspace: { ...draft.workspace, [name]: s } })}
              />
            ))}
          </div>
          <div className="flex flex-col border-t border-border/70">
            <span className="px-4 pt-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Guests</span>
            <ScheduleRow
              name="Guests"
              schedule={draft.guest}
              disabled={!can || busy}
              timeline={timelines?.Guests}
              actions={['record', 'disable']}
              onChange={(s) => setDraft({ ...draft, guest: { ...draft.guest, ...s } })}
            />
            <div className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border/70 px-4 py-3 text-xs text-muted-foreground md:grid-cols-2">
              <p className="md:col-span-2">
                Every guest has a Primary and a Secondary sponsor, and a request is approved by a sponsor who isn’t the requester.
              </p>
              <label className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">
                  Send invitations
                  <InfoTip label="About invitations">
                    On: an approved guest is invited by Microsoft 365 email (User.Invite.All permission). Off: approved guests are recorded and shown as not sent, and can be invited later.
                  </InfoTip>
                </span>
                <Switch checked={draft.guest.invitations} disabled={!can || busy} onCheckedChange={(v: boolean) => setDraft({ ...draft, guest: { ...draft.guest, invitations: v } })} aria-label="Send invitations" data-testid="policy-invitations" />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">
                  Inactivity threshold (days)
                  <InfoTip label="About inactivity">
                    A guest with no successful sign-in for this many days (counted from the later of their last sign-in and last renewal) is treated like an overdue one. When sign-in activity can’t be read (it needs AuditLog.Read.All and Entra ID P1/P2) this never applies.
                  </InfoTip>
                </span>
                <Input type="number" min={30} max={730} className="h-8 w-24 text-xs" value={draft.guest.inactivityDays ?? 120} disabled={!can || busy} onChange={(e) => setDraft({ ...draft, guest: { ...draft.guest, inactivityDays: Number(e.target.value) } })} aria-label="Inactivity threshold in days" data-testid="policy-inactivity-days" />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">
                  Recovery period (days)
                  <InfoTip label="About the recovery period">
                    After RENORYS disables a guest, either sponsor can renew them within this many days, which re-enables the account. If neither does, the account is deleted from Entra ID (when deleting is switched on below). RENORYS keeps the guest’s record and history either way.
                  </InfoTip>
                </span>
                <Input type="number" min={1} max={180} className="h-8 w-24 text-xs" value={draft.guest.recoveryDays ?? 30} disabled={!can || busy} onChange={(e) => setDraft({ ...draft, guest: { ...draft.guest, recoveryDays: Number(e.target.value) } })} aria-label="Recovery period in days" data-testid="policy-recovery-days" />
              </label>
              <label className="flex flex-col gap-1">
                Allowed domains (empty: any not blocked)
                <Input className="h-8 text-xs" defaultValue={draft.guest.allowedDomains.join(', ')} disabled={!can || busy} onBlur={(e) => setDraft({ ...draft, guest: { ...draft.guest, allowedDomains: list(e.target.value) } })} aria-label="Allowed domains" />
              </label>
              <label className="flex flex-col gap-1">
                Blocked domains
                <Input className="h-8 text-xs" defaultValue={draft.guest.blockedDomains.join(', ')} disabled={!can || busy} onBlur={(e) => setDraft({ ...draft, guest: { ...draft.guest, blockedDomains: list(e.target.value) } })} aria-label="Blocked domains" />
              </label>
              <label className="flex flex-col gap-1">
                Escalate overdue guest renewals to (empty: governance administrators)
                <Input className="h-8 text-xs" defaultValue={draft.guestEscalation.join(', ')} disabled={!can || busy} onBlur={(e) => setDraft({ ...draft, guestEscalation: list(e.target.value) })} aria-label="Guest escalation" />
              </label>
              <label className="flex flex-col gap-1">
                Escalate overdue workspace renewals to (empty: governance administrators)
                <Input className="h-8 text-xs" defaultValue={draft.workspaceEscalation.join(', ')} disabled={!can || busy} onBlur={(e) => setDraft({ ...draft, workspaceEscalation: list(e.target.value) })} aria-label="Workspace escalation" />
              </label>
            </div>
          </div>
          <div className="flex flex-col border-t border-border/70" data-testid="policy-enforcement">
            <span className="px-4 pt-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Carrying out in Microsoft 365</span>
            <div className="grid grid-cols-1 gap-x-6 gap-y-2 px-4 py-3 text-xs text-muted-foreground md:grid-cols-2">
              <label className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">
                  Lock workspaces in SharePoint
                  <InfoTip label="About locking in SharePoint">
                    Off: a lock is recorded in RENORYS and reported, and nothing changes in SharePoint (“Lock pending”). On: the site’s lock state is set. Not yet proven on this tenant: try it on a disposable site first.
                  </InfoTip>
                </span>
                <Switch
                  checked={draft.enforcement.workspaceLock}
                  disabled={!can || busy}
                  onCheckedChange={(v: boolean) => setDraft({ ...draft, enforcement: { ...draft.enforcement, workspaceLock: v } })}
                  aria-label="Lock workspaces in SharePoint"
                  data-testid="policy-enforce-lock"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">
                  Disable guest accounts in Entra ID
                  <InfoTip label="About disabling guests">
                    Off: a disablement is recorded and reported (“Disable pending”). On: the account is disabled; it needs the User.EnableDisableAccount.All permission, which isn’t granted yet.
                  </InfoTip>
                </span>
                <Switch
                  checked={draft.enforcement.guestDisable}
                  disabled={!can || busy}
                  onCheckedChange={(v: boolean) => setDraft({ ...draft, enforcement: { ...draft.enforcement, guestDisable: v } })}
                  aria-label="Disable guest accounts in Entra ID"
                  data-testid="policy-enforce-disable"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">
                  Delete guest accounts in Entra ID
                  <InfoTip label="About deleting guests">
                    Off: when a disabled guest’s recovery period ends without a renewal, the deletion is recorded and reported (“Deletion pending”). On: the guest account is deleted from Entra ID (kept 30 days in its recycle bin); it needs the User.ReadWrite.All permission, which isn’t granted. Protected guests and members of the organisation are never deleted.
                  </InfoTip>
                </span>
                <Switch
                  checked={!!draft.enforcement.guestDelete}
                  disabled={!can || busy}
                  onCheckedChange={(v: boolean) => setDraft({ ...draft, enforcement: { ...draft.enforcement, guestDelete: v } })}
                  aria-label="Delete guest accounts in Entra ID"
                  data-testid="policy-enforce-delete"
                />
              </label>
            </div>
          </div>
          {can && (
            <div className="flex flex-col gap-2 border-t border-border/70 px-4 py-3">
              {problem && changed && <p className="text-xs text-destructive" data-testid="policy-problem">{problem}</p>}
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={1000} aria-label="Reason for the change" placeholder="Why the policy changes (at least 10 characters)" disabled={!changed || busy} />
              <div className="flex flex-wrap items-center justify-end gap-2">
                {changed && (
                  <Button variant="outline" size="sm" onClick={() => page && setDraft(page.policy)} disabled={busy}>Undo changes</Button>
                )}
                <Button size="sm" onClick={save} disabled={!changed || busy || Boolean(problem) || reason.trim().length < 10} data-testid="policy-save">
                  <Save className="size-4" aria-hidden /> Save policy
                </Button>
              </div>
            </div>
          )}
          {saved && <p className="px-4 pb-2 text-xs text-success-foreground" role="status">{saved}</p>}
          {page && page.history.length > 0 && (
            <details className="border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
              <summary className="flex cursor-pointer items-center gap-1.5 text-primary">
                <History className="size-3.5" aria-hidden /> History ({page.history.length})
              </summary>
              <ol className="mt-1.5 flex flex-col gap-1.5">
                {page.history.map((h) => (
                  <li key={h.version} className={cn('break-words')}>
                    Version {h.version} · {formatWhen(h.at)} · {shortUpn(h.by)}: {h.reason}
                    {h.changes.length > 0 && <span className="block">{h.changes.slice(0, 6).join('; ')}{h.changes.length > 6 ? ' …' : ''}</span>}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}
      <div className="px-4 pb-2"><ActionError message={error} /></div>
    </section>
  )
}
