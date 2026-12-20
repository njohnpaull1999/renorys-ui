'use client'

/**
 * The approval rules shared by Guest Creation and Workspace Creation, in one place:
 *
 * - What is still outstanding, and from whom (any one of the nominees other than the requester).
 * - The requester's own approval, recorded when they are a nominated sponsor or Business Owner;
 *   it is shown in the history but never completes the approval.
 * - "Approved by Override": a Service Administrator, where the setting allows it, approves with a
 *   justification. Only the approval is bypassed; every other check still runs.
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
import { ActionError, errorText, shortUpn } from '@/components/shared/governance/kit-page'
import type { OutstandingApproval } from '@/lib/api/governance'

export const OVERRIDE_LABEL = 'Approved by Override'
export const MIN_OVERRIDE_JUSTIFICATION = 20

/** One stage's decision in words, override and the requester's own approval included. */
export function stageDecisionText(s: {
  decision?: string | null
  decidedBy?: string | null
  override?: boolean
  requesterApproval?: { by: string } | null
}): string | null {
  if (s.decision === 'approved' && s.override) return `${OVERRIDE_LABEL} (${shortUpn(s.decidedBy)})`
  if (s.decision) return `${s.decision} by ${shortUpn(s.decidedBy)}`
  if (s.requesterApproval) return `approved by the requester (${shortUpn(s.requesterApproval.by)}); another approval needed`
  return null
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
    `in either order. A requester who is a nominated ${one} approves as that ${one}. Nobody else is asked; a Service Administrator ` +
    'may approve by override with a justification, which is audited.'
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
              For demonstrations and exceptional administrative cases. Every outstanding approval is recorded as “{OVERRIDE_LABEL}”
              with your name, your justification and the time. Only the approval is bypassed: sponsorship, ownership, policy and
              provisioning checks still apply.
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
