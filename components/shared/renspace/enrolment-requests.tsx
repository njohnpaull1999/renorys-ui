'use client'

/**
 * Enrolment requests (both themes): a registered workspace's owner asked for it
 * to be governed, and an authorised approver decides. Shown under My Tasks:
 * the requests a person can decide or oversee on Approvals, their own on My
 * Requests.
 *
 * Who may decide is the service's answer, never worked out here: the card says
 * who can, why this person can or can't, and, when nobody is authorised, how
 * that is put right. Approving records the workspace as managed from what the
 * approver confirms; nothing on the workspace in Microsoft 365 is changed.
 */

import { useEffect, useState } from 'react'
import { Check, ExternalLink, MessageCircleQuestion, ShieldAlert, X } from 'lucide-react'

import { ApiError, getDivisions, getUsers } from '@/lib/api/client'
import type { Division, Principal } from '@/lib/api/types'
import {
  GOVERNANCE_LABELS,
  answerEnrolment,
  decideEnrolment,
  listEnrolments,
  listMyEnrolments,
  type EnrolmentItem,
} from '@/lib/api/my-workspaces'
import { forgetCounters } from '@/hooks/use-counters'
import { directorySearchNote, matchesPerson, mergePeople, useDirectorySearch } from '@/hooks/use-directory-search'
import { forgetRenSpace } from '@/hooks/use-renspace'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { StatusIndicator, type Tone } from '@/components/shared/status'
import { WorkspaceTypeChip } from '@/components/shared/product-marks'
import { Select } from '@/components/shared/governance/identity-parts'
import {
  ActionError,
  EmptyNote,
  LoadingRows,
  errorText,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'
import { workspacesChanged } from '@/components/shared/my-workspaces/inventory'

const wrap = 'break-words [overflow-wrap:anywhere]'

const SENSITIVITIES = ['Internal', 'Confidential', 'Strictly Confidential', 'External Limited']
const PERSONAL_DATA = ['Yes', 'No', 'Do not know']
const SHARING = ['Disabled', 'Approved Domains', 'Any Guest']

function stageTone(item: EnrolmentItem): Tone {
  if (item.status === 'Approved') return 'success'
  if (item.status === 'Rejected') return 'danger'
  return item.blockedReason ? 'danger' : 'warning'
}

/** What the service said is still missing, when it refused an approval for that reason. */
function missingFrom(cause: unknown): string[] {
  if (!(cause instanceof ApiError)) return []
  const detail = (cause.body as { detail?: { missing?: unknown } } | undefined)?.detail
  return Array.isArray(detail?.missing) ? (detail.missing as string[]) : []
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`text-sm text-foreground ${wrap}`}>{children}</dd>
    </div>
  )
}

function ApproveDialog({
  item,
  open,
  onOpenChange,
  onDone,
}: {
  item: EnrolmentItem
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const plan = item.onboarding
  const [divisions, setDivisions] = useState<Division[]>([])
  const [people, setPeople] = useState<Principal[]>([])
  // Both Business Owners are named here (Part 6, addendum D, R4): nobody is pre-selected, not the
  // requester and not whoever administers the site in Microsoft 365.
  const [primaryOwner, setPrimaryOwner] = useState('')
  const [secondaryOwner, setSecondaryOwner] = useState('')
  // The owner lists start from the directory's first page; typing searches all of it on the server.
  const [ownerQuery, setOwnerQuery] = useState('')
  const ownerSearch = useDirectorySearch(ownerQuery)
  const [division, setDivision] = useState(plan?.divisionCode ?? '')
  const [sensitivity, setSensitivity] = useState(plan?.sensitivity ?? '')
  const [personalData, setPersonalData] = useState(plan?.personalData ?? '')
  const [externalSharing, setExternalSharing] = useState(plan?.externalSharing ?? '')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [missing, setMissing] = useState<string[]>([])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    getDivisions(controller.signal)
      .then(setDivisions)
      .catch(() => undefined)
    getUsers(undefined, controller.signal)
      .then(setPeople)
      .catch(() => undefined)
    return () => controller.abort()
  }, [open])

  // Whoever a search finds joins the people loaded, so a chosen owner stays listed and named.
  const found = ownerSearch.found
  useEffect(() => {
    if (found.length) setPeople((have) => mergePeople(have, found))
  }, [found])

  const suggested = plan?.suggestedOwners ?? []
  const sameOwner = Boolean(primaryOwner && secondaryOwner && primaryOwner.toLowerCase() === secondaryOwner.toLowerCase())
  const complete = Boolean(
    division && sensitivity && personalData && externalSharing && primaryOwner && secondaryOwner && !sameOwner,
  )
  const isChosen = (upn: string) => [primaryOwner, secondaryOwner].some((o) => o && o.toLowerCase() === upn.toLowerCase())
  const everyone = people
    .filter((p) => !p.guest && !p.nominationBlocked && !suggested.some((u) => u.toLowerCase() === p.upn.toLowerCase()))
    .filter(
      (p) =>
        !ownerSearch.term ||
        isChosen(p.upn) ||
        matchesPerson(p, ownerSearch.term) ||
        found.some((f) => f.upn.toLowerCase() === p.upn.toLowerCase()),
    )
  const searchNote = directorySearchNote(ownerSearch, everyone.filter((p) => !isChosen(p.upn)).length)
  const nameOf = (upn: string) => people.find((p) => p.upn.toLowerCase() === upn.toLowerCase())?.displayName ?? shortUpn(upn)
  const ownerOptions = (
    <>
      {suggested.length > 0 && (
        <optgroup label="Owners in Microsoft 365 (suggestions)">
          {suggested.map((u) => (
            <option key={`s-${u}`} value={u}>
              {nameOf(u)} ({u})
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="Everyone">
        {everyone.map((p) => (
          <option key={p.upn} value={p.upn}>
            {p.displayName} ({p.upn})
          </option>
        ))}
      </optgroup>
    </>
  )

  async function submit() {
    setBusy(true)
    setError(null)
    setMissing([])
    try {
      await decideEnrolment(item.id, 'approve', comment, {
        division,
        sensitivity,
        personalData,
        externalSharing,
        primaryOwner,
        secondaryOwner,
      })
      onOpenChange(false)
      onDone()
    } catch (cause) {
      const still = missingFrom(cause)
      setMissing(still)
      setError(still.length > 0 ? 'The workspace can’t be enrolled yet.' : errorText(cause, 'The request could not be approved.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" data-testid="enrolment-approve-dialog">
        <DialogHeader>
          <DialogTitle>Approve enrolment of {item.siteName}</DialogTitle>
          <DialogDescription>
            Confirm how the workspace will be governed. It becomes Managed only once every detail below is given.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Fact label="Owners in Microsoft 365 (suggestions only)">
              {suggested.length > 0 ? suggested.map((o) => shortUpn(o)).join(', ') : 'None found'}
            </Fact>
            <Fact label="First certification due">{plan?.certificationDue ?? 'Set by the classification'}</Fact>
          </dl>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="enrolment-owners">
            <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
              Find a person
              <Input
                type="search"
                value={ownerQuery}
                onChange={(e) => setOwnerQuery(e.target.value)}
                placeholder="Search the directory by name or email"
                className="h-9 font-normal"
                data-testid="enrolment-owner-search"
              />
              {searchNote && (
                <span className="text-xs font-normal text-muted-foreground" aria-live="polite">
                  {searchNote}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Primary Business Owner
              <Select value={primaryOwner} onChange={setPrimaryOwner} label="Primary Business Owner" className="h-9 font-normal">
                <option value="">Choose a person…</option>
                {ownerOptions}
              </Select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Secondary Business Owner
              <Select value={secondaryOwner} onChange={setSecondaryOwner} label="Secondary Business Owner" className="h-9 font-normal">
                <option value="">Choose a person…</option>
                {ownerOptions}
              </Select>
            </label>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              Business Owners are accountable for the workspace in RENORYS (reviews, certification). Holding owner or
              administrator rights in Microsoft 365 doesn’t make someone one, and enrolment changes nobody’s access.
              {sameOwner && <span className="block text-destructive">Choose two different people.</span>}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Division
              <Select value={division} onChange={setDivision} label="Division" className="h-9 font-normal">
                <option value="">Choose a division…</option>
                {divisions.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.label || `${d.name} (${d.code})`}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Sensitivity
              <Select value={sensitivity} onChange={setSensitivity} label="Sensitivity" className="h-9 font-normal">
                <option value="">Choose a classification…</option>
                {SENSITIVITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Personal data (PII/GDPR)
              <Select value={personalData} onChange={setPersonalData} label="Personal data" className="h-9 font-normal">
                <option value="">Does it hold personal data?</option>
                {PERSONAL_DATA.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              External sharing today
              <Select value={externalSharing} onChange={setExternalSharing} label="External sharing" className="h-9 font-normal">
                <option value="">As configured on the workspace…</option>
                {SHARING.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            {plan?.unchanged ??
              'Nothing on the workspace in Microsoft 365 is changed by enrolment: permissions, external sharing, retention and sensitivity label stay as they are.'}{' '}
            {plan?.policies}
          </p>
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="A note for the requester (optional)"
            aria-label="Approval note"
            rows={2}
          />
          {missing.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-destructive" data-testid="enrolment-missing">
              {missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          <ActionError message={error} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !complete} data-testid="enrolment-approve-confirm">
            <Check className="size-4" /> Approve and enrol
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Reject, ask for information, or answer: each is one message. */
function MessageDialog({
  title,
  description,
  placeholder,
  action,
  open,
  onOpenChange,
  onSubmit,
}: {
  title: string
  description: string
  placeholder: string
  action: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (text: string) => Promise<unknown>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await onSubmit(text.trim())
      setText('')
      onOpenChange(false)
    } catch (cause) {
      setError(errorText(cause, 'That could not be done.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="enrolment-message-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={title} rows={4} />
        <ActionError message={error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || text.trim().length < 3} data-testid="enrolment-message-confirm">
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function EnrolmentCard({ item, onDone }: { item: EnrolmentItem; onDone: () => void }) {
  const [dialog, setDialog] = useState<'approve' | 'reject' | 'info' | 'answer' | null>(null)
  const pending = item.status === 'Pending'
  const done = () => {
    forgetCounters()
    forgetRenSpace()
    workspacesChanged()
    onDone()
  }
  return (
    <article
      className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4"
      data-testid="enrolment-card"
      data-status={item.status}
      data-site={item.siteName}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className={`flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground ${wrap}`}>
            Enrolment · {item.siteName}
            {item.product && <WorkspaceTypeChip type={item.product === 'teams' ? 'Microsoft Team' : 'SharePoint Site'} size="sm" />}
          </h3>
          <a
            href={item.siteUrl}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex items-center gap-1 text-xs text-primary hover:underline ${wrap}`}
          >
            {item.siteUrl}
            <ExternalLink className="size-3.5 shrink-0" aria-hidden />
          </a>
        </div>
        <StatusIndicator tone={stageTone(item)}>{item.stage}</StatusIndicator>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Requested by">{shortUpn(item.requestedBy)}</Fact>
        <Fact label="Requested">{formatWhen(item.createdAt)}</Fact>
        <Fact label="Governance now">{GOVERNANCE_LABELS[item.governanceStatus] ?? item.governanceStatus}</Fact>
        <Fact label="Requested governance">{GOVERNANCE_LABELS[item.requestedGovernance] ?? item.requestedGovernance}</Fact>
        {item.division && <Fact label="Division">{item.division}</Fact>}
        {pending && (
          <Fact label="Who can decide">
            {item.approvers.length > 0 ? item.approvers.map((a) => shortUpn(a)).join(', ') : item.requiredRole}
          </Fact>
        )}
        {!pending && item.decidedBy && (
          <Fact label={item.status === 'Approved' ? 'Approved by' : 'Rejected by'}>
            {shortUpn(item.decidedBy)} · {formatWhen(item.decidedAt)}
          </Fact>
        )}
        <Fact label="Next">{item.nextAction}</Fact>
      </dl>

      <blockquote className={`border-l-2 border-border pl-3 text-[13px] text-foreground/90 ${wrap}`}>{item.justification}</blockquote>

      {item.infoRequest && (
        <p className={`rounded-lg bg-muted/60 px-3 py-2 text-sm text-foreground ${wrap}`} data-testid="enrolment-info">
          {shortUpn(item.infoRequest.by)} asked: {item.infoRequest.comment}
          {item.infoRequest.answer ? ` — Answer: ${item.infoRequest.answer}` : ''}
        </p>
      )}
      {item.comment && !pending && <p className={`text-sm text-muted-foreground ${wrap}`}>{item.comment}</p>}

      {item.blockedReason && (
        <p className={`flex gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive ${wrap}`} data-testid="enrolment-blocked">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{item.blockedReason}</span>
        </p>
      )}

      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer text-primary">History ({item.history.length})</summary>
        <ol className="mt-1.5 flex flex-col gap-1" aria-label="Request history">
          {item.history.map((h, i) => (
            <li key={i} className={wrap}>
              {formatWhen(h.at)} · {shortUpn(h.actor)} · {h.action}
              {h.comment ? ` — ${h.comment}` : ''}
            </li>
          ))}
        </ol>
      </details>

      {pending && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`text-xs text-muted-foreground ${wrap}`} data-testid="enrolment-cannot-decide">
            {item.canDecide ? 'You can decide this request.' : item.cannotDecideReason}
          </p>
          <div className="flex flex-wrap gap-2">
            {item.canAnswer && (
              <Button size="sm" onClick={() => setDialog('answer')} data-testid="enrolment-answer">
                Answer
              </Button>
            )}
            {item.canDecide && (
              <>
                <Button size="sm" variant="outline" onClick={() => setDialog('info')} data-testid="enrolment-request-info">
                  <MessageCircleQuestion className="size-4" /> Request information
                </Button>
                <Button size="sm" variant="outline" onClick={() => setDialog('reject')} data-testid="enrolment-reject">
                  <X className="size-4" /> Reject
                </Button>
                <Button size="sm" onClick={() => setDialog('approve')} data-testid="enrolment-approve">
                  <Check className="size-4" /> Approve
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {item.canDecide && (
        <ApproveDialog item={item} open={dialog === 'approve'} onOpenChange={(o) => setDialog(o ? 'approve' : null)} onDone={done} />
      )}
      <MessageDialog
        title={`Reject enrolment of ${item.siteName}`}
        description="The requester sees your reason. The workspace stays registered only."
        placeholder="Why is this request rejected?"
        action="Reject"
        open={dialog === 'reject'}
        onOpenChange={(o) => setDialog(o ? 'reject' : null)}
        onSubmit={(text) => decideEnrolment(item.id, 'reject', text).then(done)}
      />
      <MessageDialog
        title="Request further information"
        description="The request stays open; the requester is asked to answer."
        placeholder="What do you need to know before deciding?"
        action="Send"
        open={dialog === 'info'}
        onOpenChange={(o) => setDialog(o ? 'info' : null)}
        onSubmit={(text) => decideEnrolment(item.id, 'request-info', text).then(done)}
      />
      <MessageDialog
        title="Answer the approver"
        description={item.infoRequest?.comment ?? 'The approver asked for more information.'}
        placeholder="Your answer"
        action="Send answer"
        open={dialog === 'answer'}
        onOpenChange={(o) => setDialog(o ? 'answer' : null)}
        onSubmit={(text) => answerEnrolment(item.id, text).then(done)}
      />
    </article>
  )
}

const RECENT_MS = 30 * 86_400_000

/**
 * `approvals`: every request in the scope of this person's approver or reviewer roles that someone
 * else raised, waiting ones and those decided in the last 30 days. Their own (which they can never
 * decide) are on My Requests, where the card says who can.
 * `mine`: this person's own requests, with where each stands and anything they must answer.
 */
export function EnrolmentRequests({ scope, onChange }: { scope: 'approvals' | 'mine'; onChange?: () => void }) {
  const { data, error, loading, reload } = useLoad(scope === 'mine' ? listMyEnrolments : listEnrolments)
  // Each request is in one list: the person's own are on My Requests, never also on Approvals.
  const rows = (data ?? []).filter((r) => (scope === 'approvals' ? !r.isOwnRequest : r.isOwnRequest))
  const shown = rows.filter(
    (r) => r.status === 'Pending' || Date.now() - Date.parse(r.decidedAt ?? r.createdAt) < RECENT_MS,
  )
  const done = () => {
    reload()
    onChange?.()
  }
  // On My Requests the section appears only when the person has asked for an enrolment.
  if (scope === 'mine' && shown.length === 0) return null
  return (
    <section className="flex flex-col gap-3" aria-label="Enrolment requests" data-testid={`enrolment-${scope}`}>
      <h2 className="text-base font-semibold text-foreground">Enrolment requests</h2>
      <ActionError message={error} />
      {loading && !data && <LoadingRows rows={1} />}
      {data && shown.length === 0 && <EmptyNote>No enrolment request is waiting in your scope.</EmptyNote>}
      {shown.map((item) => (
        <EnrolmentCard key={item.id} item={item} onDone={done} />
      ))}
    </section>
  )
}
