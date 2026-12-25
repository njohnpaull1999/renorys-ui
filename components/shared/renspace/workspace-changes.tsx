'use client'

/**
 * Governed workspace changes, for both themes (RenSpace V1 Part 2, sections 6
 * and 8): asking for a change to a workspace's Business Owners or guests,
 * seeing where each request stands, and deciding the ones that are yours.
 *
 * Nothing here changes Microsoft 365 by itself. A request is raised, routed by
 * the organisation's approval policy, and applied by the service only when
 * every stage is approved. The service decides who may ask and who may decide;
 * these components show what it says, including its reason when it refuses.
 */

import { useEffect, useMemo, useState } from 'react'
import { Check, Loader2, RotateCcw, X } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import type { DirectoryPrincipal } from '@/lib/api/types'
import {
  approveWorkspaceChange,
  cancelWorkspaceChange,
  getMyWorkspaceChanges,
  getWorkspaceChanges,
  rejectWorkspaceChange,
  requestWorkspaceChange,
  retryWorkspaceChange,
  type WorkspaceChange,
  type WorkspaceChangeKind,
} from '@/lib/api/renspace'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { StatusIndicator } from '@/components/shared/status'
import { PrincipalPicker } from '@/components/workspace/principal-picker'
import { ActionError, formatWhen, shortUpn, useLoad } from '@/components/shared/governance/kit-page'
import { ApprovalProgressPanel } from '@/components/shared/approvals/approval-rules'
import { TermsNotAccepted, useTermsGate } from '@/components/shared/terms/terms-acceptance'

const TONE: Record<WorkspaceChange['status'], 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  'Awaiting Approval': 'warning',
  Approved: 'info',
  Completed: 'success',
  Rejected: 'danger',
  Cancelled: 'neutral',
  Failed: 'danger',
}

const message = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message : fallback)

const wrap = 'break-words [overflow-wrap:anywhere]'

/** What the request is waiting for, in words. */
function waitingText(r: WorkspaceChange): string {
  if (r.status === 'Awaiting Approval') {
    const stage = r.stages.find((s) => !s.decision)
    const w = r.waitingOn
    if (r.nominated && r.approvalProgress) {
      // Both Business Owners the change results in approve it, the Primary first.
      const p = r.approvalProgress
      return `Both nominated Business Owners approve before the change is made, the Primary first. ${p.stage}${
        p.waitingFor.length ? `: waiting for ${p.waitingFor.map(shortUpn).join(', ')}` : ''}`
    }
    const head = stage ? `Waiting for: ${stage.label}` : 'Waiting for a decision'
    if (!w) return head
    if (w.none) return `${head}. No one who may decide it is assigned: ask a Service Administrator to assign a Workspace Approver.`
    const who = [...w.people.map(shortUpn), ...w.groups.map((g) => `members of ${g}`)]
    return `${head}. Can be approved by: ${who.join(', ')}`
  }
  if (r.status === 'Failed') return r.error ?? 'Approved, but the change could not be made.'
  if (r.status === 'Rejected') return r.error ? `Rejected: ${r.error}` : 'Rejected'
  if (r.status === 'Completed') return 'Applied'
  return r.status
}

/* ------------------------------------------------------------------ asking */

const OWNER_KINDS: { kind: WorkspaceChangeKind; label: string; hint: string }[] = [
  { kind: 'owner-add', label: 'Add a Business Owner', hint: 'Someone becomes an additional (secondary) Business Owner.' },
  { kind: 'owner-replace', label: 'Replace a Business Owner', hint: 'Someone takes an owner’s place; the former owner stays a member.' },
  { kind: 'owner-remove', label: 'Remove a Business Owner', hint: 'An owner stops being accountable and stays a member.' },
  { kind: 'owner-transfer', label: 'Transfer primary ownership', hint: 'Another current owner becomes the primary owner.' },
]

/**
 * The dialog a Business Owner uses to ask for a change. `mode` is which family
 * of change: ownership, or a guest's access.
 */
export function ChangeRequestDialog({
  workspaceId,
  workspaceName,
  mode,
  owners,
  open,
  onClose,
  onDone,
  approvedDomains = [],
}: {
  workspaceId: string
  workspaceName: string
  mode: 'ownership' | 'guest'
  /** The current Business Owners, primary first. */
  owners: string[]
  open: boolean
  onClose: () => void
  onDone: (request: WorkspaceChange) => void
  approvedDomains?: string[]
}) {
  const [kind, setKind] = useState<WorkspaceChangeKind>(mode === 'guest' ? 'guest-add' : 'owner-add')
  const [person, setPerson] = useState<DirectoryPrincipal | null>(null)
  const [secondary, setSecondary] = useState<DirectoryPrincipal | null>(null)
  const [existing, setExisting] = useState('')
  const [replaces, setReplaces] = useState('')
  const [why, setWhy] = useState('')
  const [days, setDays] = useState('90')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setKind(mode === 'guest' ? 'guest-add' : 'owner-add')
    setPerson(null)
    setSecondary(null)
    setExisting('')
    setReplaces('')
    setWhy('')
    setDays('90')
    setError(null)
  }, [open, mode])

  const picksNewPerson = kind === 'owner-add' || kind === 'owner-replace' || kind === 'guest-add'
  const picksOwner = kind === 'owner-remove' || kind === 'owner-transfer'
  const transferable = owners.slice(1)
  const subject = picksNewPerson ? (person?.email ?? person?.id ?? '') : existing
  const ownerSet = useMemo(() => new Set(owners), [owners])
  // Replacing the sole Business Owner: a Secondary is nominated in the same request (two owners after).
  const soleReplace = kind === 'owner-replace' && owners.length === 1
  const secondaryId = secondary?.email ?? secondary?.id ?? ''
  const ready =
    subject !== '' && why.trim().length >= 10 && (kind !== 'owner-replace' || replaces !== '') &&
    (!soleReplace || (secondaryId !== '' && secondaryId.toLowerCase() !== subject.toLowerCase())) &&
    (kind !== 'guest-add' || (Number(days) >= 1 && Number(days) <= 365))

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      onDone(
        await requestWorkspaceChange(workspaceId, {
          kind,
          subject,
          replaces: kind === 'owner-replace' ? replaces : null,
          secondary: soleReplace ? secondaryId : null,
          justification: why.trim(),
          expiresDays: kind === 'guest-add' ? Number(days) : null,
        }),
      )
      onClose()
    } catch (cause) {
      setError(message(cause, mode === 'guest' ? 'The guest could not be added.' : 'The request could not be raised.'))
    } finally {
      setBusy(false)
    }
  }

  const select = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground'

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid="change-request-dialog">
        <DialogHeader>
          <DialogTitle>{mode === 'guest' ? 'Add guest' : 'Request ownership change'}</DialogTitle>
          <DialogDescription>
            {mode === 'guest'
              ? `${workspaceName}. As a Business Owner you add the guest straight away; no approval is needed. RENORYS still checks the guest and this workspace's guest rules.`
              : `${workspaceName}. Nothing changes until the request is approved by someone other than you and the person concerned.`}
          </DialogDescription>
        </DialogHeader>

        {mode === 'ownership' && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-foreground">Change</span>
            <select
              className={select}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as WorkspaceChangeKind)
                setPerson(null)
                setExisting('')
              }}
              aria-label="Kind of ownership change"
            >
              {OWNER_KINDS.map((k) => (
                <option key={k.kind} value={k.kind}>{k.label}</option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">{OWNER_KINDS.find((k) => k.kind === kind)?.hint}</span>
          </label>
        )}

        {kind === 'owner-replace' && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-foreground">Owner to replace</span>
            <select className={select} value={replaces} onChange={(e) => setReplaces(e.target.value)} aria-label="Owner to replace">
              <option value="">Choose…</option>
              {owners.map((o, i) => (
                <option key={o} value={o}>{shortUpn(o)} ({i === 0 ? 'primary' : 'secondary'})</option>
              ))}
            </select>
          </label>
        )}

        {picksNewPerson && (
          <div className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-foreground">
              {mode === 'guest' ? 'Guest' : kind === 'owner-replace' ? 'New Business Owner' : 'Person'}
            </span>
            <PrincipalPicker
              value={person}
              onChange={setPerson}
              kinds={['user']}
              members={mode !== 'guest'}
              guestsOnly={mode === 'guest'}
              existing={mode === 'guest' ? undefined : ownerSet}
              existingLabel="Already an owner"
              label={mode === 'guest' ? 'Guest to give access' : 'Person to make a Business Owner'}
              placeholder={mode === 'guest' ? 'Search existing guests…' : 'Search people…'}
            />
            <span className="text-xs text-muted-foreground">
              {mode === 'guest'
                ? `Only a guest who already exists in your organisation’s directory. To ask for someone new, use Guest Users. RENORYS doesn’t change sharing settings.${
                    approvedDomains.length ? ` Approved domains for this workspace: ${approvedDomains.join(', ')}.` : ''
                  }`
                : 'A member of your organisation with an active account. Guests can’t be Business Owners.'}
            </span>
            {mode === 'guest' && person && !person.guest && (
              <span className="text-xs text-destructive">{person.displayName} isn’t a guest. Add colleagues from the workspace’s access list.</span>
            )}
          </div>
        )}

        {soleReplace && (
          <div className="flex flex-col gap-1 text-sm" data-testid="sole-owner-secondary">
            <span className="font-medium text-foreground">Secondary Business Owner</span>
            <PrincipalPicker
              value={secondary}
              onChange={setSecondary}
              kinds={['user']}
              members
              existing={ownerSet}
              existingLabel="Already an owner"
              label="Secondary Business Owner"
              placeholder="Search people…"
            />
            <span className="text-xs text-muted-foreground">
              {workspaceName} has one Business Owner. Replacing them needs a Secondary Business Owner in the same request, so
              the workspace has two afterwards. The new Primary approves first, then the Secondary.
            </span>
          </div>
        )}

        {picksOwner && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-foreground">{kind === 'owner-transfer' ? 'New primary owner' : 'Owner to remove'}</span>
            <select className={select} value={existing} onChange={(e) => setExisting(e.target.value)} aria-label="Business Owner">
              <option value="">Choose…</option>
              {(kind === 'owner-transfer' ? transferable : owners).map((o) => (
                <option key={o} value={o}>{shortUpn(o)}</option>
              ))}
            </select>
            {kind === 'owner-transfer' && transferable.length === 0 && (
              <span className="text-xs text-muted-foreground">There is no secondary owner to transfer to. Add one first.</span>
            )}
          </label>
        )}

        {kind === 'guest-add' && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-foreground">Access ends after (days)</span>
            <input
              type="number"
              min={1}
              max={365}
              className={select}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              aria-label="Days of access"
            />
            <span className="text-xs text-muted-foreground">Between 1 and 365. The access is removed when it ends. You are recorded as the sponsor.</span>
          </label>
        )}

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-foreground">Justification</span>
          <Textarea
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            rows={3}
            maxLength={4000}
            placeholder="Why is this change needed? (at least 10 characters)"
            aria-label="Justification"
          />
        </label>

        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !ready || (mode === 'guest' && !!person && !person.guest)} data-testid="submit-change-request">
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            {mode === 'guest' ? 'Add guest' : 'Send for approval'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ deciding */

function RejectDialog({ item, onClose, onDone }: { item: WorkspaceChange | null; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setText('')
    setError(null)
  }, [item?.id])
  async function submit() {
    if (!item) return
    setBusy(true)
    setError(null)
    try {
      await rejectWorkspaceChange(item.id, text.trim())
      onDone()
      onClose()
    } catch (cause) {
      setError(message(cause, 'The request could not be rejected.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={item !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reject this request?</DialogTitle>
          <DialogDescription>Nothing changes on the workspace. The requester sees your reason.</DialogDescription>
        </DialogHeader>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} aria-label="Reason" placeholder="Reason (required)" />
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={submit} disabled={busy || text.trim().length < 3}>Reject request</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Approving an administrator exception: only with a business justification, which is recorded and audited. */
function ExceptionDialog({ item, onClose, onDone }: { item: WorkspaceChange | null; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setText('')
    setError(null)
  }, [item?.id])
  const min = item?.minExceptionJustification ?? 20
  async function submit() {
    if (!item) return
    setBusy(true)
    setError(null)
    try {
      await approveWorkspaceChange(item.id, text.trim())
      onDone()
      onClose()
    } catch (cause) {
      setError(message(cause, 'The request could not be approved.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={item !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent data-testid="exception-dialog">
        <DialogHeader>
          <DialogTitle>Approve as an administrator exception?</DialogTitle>
          <DialogDescription>
            No other Business Owner or delegated Workspace Approver can decide this request, so it has come to you.
            Your decision and justification are recorded against the workspace and in the audit log.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <label htmlFor="exception-justification" className="text-sm font-medium text-foreground">Business justification</label>
          <Textarea
            id="exception-justification"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="Why this change should be made without another owner’s approval"
          />
          <span className="text-xs text-muted-foreground">At least {min} characters.</span>
        </div>
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || text.trim().length < min} data-testid="confirm-exception">
            Approve as an exception
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** One request, with what it does, where it stands, and the actions this person may take. */
export function ChangeCard({ item, onDone, compact = false }: { item: WorkspaceChange; onDone: () => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [excepting, setExcepting] = useState(false)
  const { withTerms, termsDialog } = useTermsGate()

  async function act(call: () => Promise<WorkspaceChange>, fallback: string) {
    setBusy(true)
    setError(null)
    try {
      const out = await call()
      if (out.status === 'Failed') setError(out.error ?? fallback)
      onDone()
    } catch (cause) {
      if (cause instanceof TermsNotAccepted) return
      setError(message(cause, fallback))
    } finally {
      setBusy(false)
    }
  }

  return (
    <article
      className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4"
      data-testid="workspace-change-card"
      data-status={item.status}
      data-kind={item.kind}
    >
      {termsDialog}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className={`text-sm font-semibold text-foreground ${wrap}`}>
            {item.type}{compact ? '' : ` · ${item.workspaceName}`}
          </h3>
          <p className="text-xs text-muted-foreground">
            Asked by {shortUpn(item.requester)} · {formatWhen(item.createdAt)}
            {item.administrative ? ' · Exceptional administrative change' : ''}
            {item.exception ? ' · Approved as an administrator exception' : ''}
          </p>
        </div>
        <StatusIndicator tone={TONE[item.status]}>{item.status}</StatusIndicator>
      </div>
      <p className={`text-sm text-foreground ${wrap}`}>{item.summary}</p>
      <blockquote className={`border-l-2 border-border pl-3 text-[13px] text-foreground/90 ${wrap}`}>{item.justification}</blockquote>
      {item.kind === 'guest-add' && (
        <p className="text-xs text-muted-foreground">
          Sponsor: {shortUpn(item.sponsor ?? item.requester)}
          {item.expiresAt ? ` · access ends ${item.expiresAt.slice(0, 10)}` : ' · no end date'}
        </p>
      )}
      {item.approvalProgress ? (
        <ApprovalProgressPanel progress={item.approvalProgress} />
      ) : item.stages.length > 0 && (
        <ol className="flex flex-col gap-0.5 text-xs text-muted-foreground" aria-label="Approval stages">
          {item.stages.map((s, i) => (
            <li key={`${s.key}-${i}`}>
              {s.label}: {s.decision ? (s.decidedBy ? `${s.decision} by ${shortUpn(s.decidedBy)}` : s.decision) : s.key === 'nominee' && s.approver ? `waiting on ${shortUpn(s.approver)}` : 'waiting'}
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`text-xs text-muted-foreground ${wrap}`} data-testid="change-waiting">{waitingText(item)}</p>
        <div className="flex flex-wrap gap-2">
          {item.canDecide && (
            <>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setRejecting(true)}>
                <X className="size-4" /> Reject
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  item.exceptionPending
                    ? setExcepting(true)
                    : act(
                        () =>
                          withTerms((terms) => approveWorkspaceChange(item.id, undefined, terms), {
                            context: {
                              workspaceName: item.workspaceName,
                              role: item.stages.find((s) => s.key === 'nominee' && !s.decision)?.label || 'Business Owner',
                              meta: `${item.type} · Workspace: ${item.workspaceName}`,
                            },
                            onReject: () => setRejecting(true),
                          }),
                        'The request could not be approved.',
                      )
                }
                data-testid="approve-change"
              >
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" />}{' '}
                {item.exceptionPending ? 'Approve as an exception' : 'Approve'}
              </Button>
            </>
          )}
          {item.canCancel && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => cancelWorkspaceChange(item.id), 'The request could not be cancelled.')}>
              Cancel request
            </Button>
          )}
          {item.canRetry && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => retryWorkspaceChange(item.id), 'The change could not be made.')}>
              <RotateCcw className="size-4" /> Retry
            </Button>
          )}
          {!item.canDecide && item.status === 'Awaiting Approval' && !item.isOwnRequest && item.cannotDecideReason && (
            <span className={`text-xs text-muted-foreground ${wrap}`}>{item.cannotDecideReason}</span>
          )}
        </div>
      </div>
      <ActionError message={error} />
      <RejectDialog item={rejecting ? item : null} onClose={() => setRejecting(false)} onDone={onDone} />
      <ExceptionDialog item={excepting ? item : null} onClose={() => setExcepting(false)} onDone={onDone} />
    </article>
  )
}

/** On My Requests: the person's own ownership and guest requests, with cancel and retry. */
export function MyWorkspaceChanges({ onChange }: { onChange?: () => void }) {
  const { data, reload } = useLoad(getMyWorkspaceChanges)
  const items = (data?.items ?? []).filter((r) => r.open || Date.now() - Date.parse(r.updatedAt) < 30 * 86_400_000)
  if (items.length === 0) return null
  const done = () => {
    reload()
    onChange?.()
  }
  return (
    <section className="flex flex-col gap-3" aria-label="Ownership and guest requests" data-testid="my-workspace-changes">
      <h2 className="text-base font-semibold text-foreground">Ownership and guest requests</h2>
      {items.map((item) => (
        <ChangeCard key={item.id} item={item} onDone={done} />
      ))}
    </section>
  )
}

/** A workspace's requests of one family, for its owners, reviewers and administrators. */
export function WorkspaceChangeList({
  workspaceId,
  family,
  revision = 0,
  onChanged,
}: {
  workspaceId: string
  family: 'ownership' | 'guest'
  /** Changes when a request is raised, so the list is read again. */
  revision?: number
  onChanged?: () => void
}) {
  const [items, setItems] = useState<WorkspaceChange[] | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    getWorkspaceChanges(workspaceId, family, controller.signal)
      .then((r) => setItems(r.items))
      .catch(() => !controller.signal.aborted && setItems([]))
    return () => controller.abort()
  }, [workspaceId, family, revision, tick])
  if (!items || items.length === 0) return null
  const open = items.filter((r) => r.open)
  const closed = items.filter((r) => !r.open)
  const done = () => {
    setTick((t) => t + 1)
    onChanged?.()
  }
  return (
    <div className="flex flex-col gap-2" data-testid={`${family}-requests`}>
      {open.map((r) => <ChangeCard key={r.id} item={r} onDone={done} compact />)}
      {closed.length > 0 && (
        <details className="text-[13px]">
          <summary className="cursor-pointer text-muted-foreground">
            Earlier {family === 'guest' ? 'guest' : 'ownership'} requests · {closed.length}
          </summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {closed.map((r) => (
              <li key={r.id} className={`text-foreground/90 ${wrap}`}>
                <time className="tabular-nums text-muted-foreground">{formatWhen(r.updatedAt)}</time> · {r.status} · {r.summary}
                {r.error ? ` (${r.error})` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
