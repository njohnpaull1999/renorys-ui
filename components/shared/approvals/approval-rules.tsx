'use client'

/**
 * The approval rules shared by Guest Creation and Workspace Creation, in one place:
 *
 * - Nominee approvals are sequential: the Primary approves first, then the Secondary
 *   (`ApprovalProgressPanel` shows the stage, each nominee's status and time, and who it waits for).
 * - What is still outstanding, and from whom.
 * - The requester's own approval, recorded when they are a nominated sponsor or Business Owner;
 *   it is shown in the history but never completes the approval.
 * - "Approved by Override": a Service Administrator, where the setting allows it, approves with a
 *   justification. Only the approval is bypassed; every other check still runs. The people involved see
 *   the normal result; who overrode it, when, why and at which stage is in the administrators' audit
 *   log and the Service Administrators' All Requests view.
 */

import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'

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
import { ActionError, errorText, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { AUTO_APPROVED, type ApprovalProgress, type OutstandingApproval } from '@/lib/api/governance'

export const OVERRIDE_LABEL = 'Approved by Override'
export const MIN_OVERRIDE_JUSTIFICATION = 20

/** One stage's decision in words, override and the requester's own approval included. */
export function stageDecisionText(s: {
  decision?: string | null
  decidedBy?: string | null
  override?: boolean
  requesterApproval?: { by: string } | null
}): string | null {
  if (s.decision && s.decidedBy === AUTO_APPROVED) return AUTO_APPROVED
  if (s.decision === 'approved' && s.override) return `${OVERRIDE_LABEL} (${shortUpn(s.decidedBy)})`
  // No name where the people involved aren't shown who recorded it (an override, outside All Requests).
  if (s.decision) return s.decidedBy ? `${s.decision} by ${shortUpn(s.decidedBy)}` : s.decision
  if (s.requesterApproval) return `approved by the requester (${shortUpn(s.requesterApproval.by)}); another approval needed`
  return null
}

const STATUS_TONE: Record<string, string> = {
  Approved: 'text-success',
  'Approved by Override': 'text-success',
  [AUTO_APPROVED]: 'text-warning',
  Rejected: 'text-destructive',
  'Awaiting approval': 'text-warning',
}

/** The approval stage, each nominee (Primary, then Secondary) with their own status and time, and who
 *  it is waiting for. The same in My Requests, Approvals, All Requests and the request details. */
export function ApprovalProgressPanel({
  progress,
  testId = 'approval-progress',
  compact = false,
}: {
  progress?: ApprovalProgress | null
  testId?: string
  /** The stage and who it waits for on one line (lists); otherwise every nominee too. */
  compact?: boolean
}) {
  if (!progress) return null
  const waiting = progress.waitingFor.length ? progress.waitingFor.map(shortUpn).join(', ') : null
  const head = (
    <span className="text-sm">
      <span className="font-medium text-foreground" data-testid="approval-stage">{progress.stage}</span>
      {waiting && (
        <span className="text-muted-foreground" data-testid="approval-waiting-for">
          {' '}· waiting for {waiting}
        </span>
      )}
    </span>
  )
  if (compact) return <div data-testid={testId} data-stage={progress.stage}>{head}</div>
  return (
    <div className="rounded-md border border-border px-3 py-2" data-testid={testId} data-stage={progress.stage}>
      {head}
      <ol className="mt-1 flex flex-col gap-0.5 text-sm">
        {progress.approvers.map((a, i) => (
          <li
            key={`${a.label}-${i}`}
            data-testid="approval-approver"
            data-role={a.role ?? ''}
            data-status={a.status}
            className={a.current ? 'font-medium' : undefined}
          >
            <span className="text-muted-foreground">{a.role ? `${a.role}` : `Approval ${i + 1}`}: </span>
            <span className="text-foreground">{shortUpn(a.name)}</span>
            <span className={STATUS_TONE[a.status] ?? 'text-muted-foreground'}> · {a.status}</span>
            {a.at && <span className="text-muted-foreground"> · {formatWhen(a.at)}</span>}
            {a.by && a.name && a.by.toLowerCase() !== a.name.toLowerCase() && (
              <span className="text-muted-foreground"> · by {shortUpn(a.by)}</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** "Still needed": each outstanding approval and who may give it. Nothing when nothing is outstanding. */
export function OutstandingApprovals({ items, testId = 'outstanding-approvals' }: { items?: OutstandingApproval[]; testId?: string }) {
  if (!items?.length) return null
  return (
    <div className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm" data-testid={testId}>
      <span className="text-xs font-medium text-foreground">Approval still needed</span>
      <ul className="mt-1 flex flex-col gap-0.5">
        {items.map((o, i) => (
          <li key={`${o.label}-${i}`} className="text-foreground">
            {o.label}: {o.who.length > 1 ? 'one of ' : ''}{o.who.map((w) => (w.includes('@') ? shortUpn(w) : w)).join(' or ')}
            {o.requesterApproved && (
              <span className="text-muted-foreground"> · the requester’s own approval is recorded and isn’t enough on its own</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The rule in one sentence, for explanatory text on both request types. */
export function independentApprovalText(nominees: 'sponsors' | 'Business Owners'): string {
  const one = nominees === 'sponsors' ? 'sponsor' : 'Business Owner'
  return (
    `Both nominated ${nominees} (the Primary and the Secondary, two different people) approve their nomination before it takes effect, ` +
    `in order: the Primary first, then the Secondary, whose approval opens once the Primary has approved. A requester who is a nominated ${one} ` +
    `approves as that ${one}. Nobody else is asked; a Service Administrator may approve by override with a justification, which is audited.`
  )
}

/** "Approve by override" for a Service Administrator: a mandatory justification, then the caller's action. */
export function OverrideApproval({
  name,
  onOverride,
  onDone,
}: {
  name: string
  onOverride: (justification: string) => Promise<unknown>
  onDone: () => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const short = text.trim().length < MIN_OVERRIDE_JUSTIFICATION

  const go = async () => {
    setBusy(true)
    setError(null)
    try {
      await onOverride(text.trim())
      setOpen(false)
      setText('')
      onDone()
    } catch (cause) {
      setError(errorText(cause, "Couldn't approve by override."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} data-testid="override-open">
        <ShieldCheck data-icon="inline-start" />
        Approve by override
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent data-testid="override-dialog">
          <DialogHeader>
            <DialogTitle>Approve {name} by override?</DialogTitle>
            <DialogDescription>
              For demonstrations and exceptional administrative cases. Every outstanding approval, from the stage it is waiting at,
              is recorded as “{OVERRIDE_LABEL}” with your name, your justification and the time in the administrators’ audit log; it is
              never recorded as the nominee’s own approval. The people involved see the request approved. Only the approval is
              bypassed: sponsorship, ownership, policy and provisioning checks still apply.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Why is this approved by override? (at least ${MIN_OVERRIDE_JUSTIFICATION} characters)`}
            aria-label="Justification for the override"
            rows={4}
            maxLength={2000}
            data-testid="override-justification"
          />
          <ActionError message={error} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={go} disabled={short || busy} data-testid="override-confirm">
              {busy ? 'Approving…' : 'Approve by override'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
