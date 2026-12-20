'use client'

/**
 * A change of a guest's sponsors (both themes): the nominated Primary and Secondary sponsors each
 * approve their nomination, the requester too when they are one of them, in either order; the
 * sponsors change once both have. Either nominee may reject (with a reason); the requester may
 * cancel while it waits; a Service Administrator may approve by override where the setting allows
 * it (justification required, audited). Nobody else is asked.
 */

import { useEffect, useState } from 'react'

import {
  approveSponsorChange,
  cancelSponsorChange,
  getSponsorChange,
  getSponsorChangeApprovals,
  overrideSponsorChange,
  rejectSponsorChange,
  type SponsorChange,
} from '@/lib/api/lifecycle'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { StatusIndicator } from '@/components/shared/status'
import { ActionError, LoadingRows, errorText, formatWhen, shortUpn, useLoad } from '@/components/shared/governance/kit-page'
import { OutstandingApprovals, OverrideApproval, stageDecisionText } from '@/components/shared/approvals/approval-rules'

const TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  'Awaiting Approval': 'warning',
  Completed: 'success',
  Rejected: 'danger',
  Failed: 'danger',
  Cancelled: 'neutral',
}

export function SponsorChangeCard({ id, initial, onDone }: { id: string; initial?: SponsorChange | null; onDone: () => void }) {
  const [change, setChange] = useState<SponsorChange | null>(initial ?? null)
  const [error, setError] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getSponsorChange(id, controller.signal)
      .then(setChange)
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "Couldn't read this sponsor change.")))
    return () => controller.abort()
  }, [id, version])

  const act = async (fn: () => Promise<SponsorChange>) => {
    setBusy(true)
    setError(null)
    try {
      setChange(await fn())
      setComment('')
      onDone()
    } catch (cause) {
      setError(errorText(cause, "That didn't work."))
    } finally {
      setBusy(false)
    }
  }

  if (!change) return error ? <ActionError message={error} /> : <LoadingRows rows={2} />
  const waiting = change.status === 'Awaiting Approval'
  return (
    <div className="flex flex-col gap-3" data-testid="sponsor-change">
      <div className="flex flex-wrap items-baseline gap-2 text-sm">
        <StatusIndicator tone={TONE[change.status] ?? 'neutral'}>{change.status}</StatusIndicator>
        <span className="text-foreground">
          Sponsors of {change.guestName} ({change.guestEmail}): {change.previous.map(shortUpn).join(', ') || '—'} →{' '}
          <strong>{shortUpn(change.primary)}</strong> (Primary), <strong>{shortUpn(change.secondary)}</strong> (Secondary)
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Asked by {shortUpn(change.requester)} on {formatWhen(change.createdAt)}: “{change.reason}”
      </p>
      <ol className="flex flex-col gap-0.5 text-[13px]" aria-label="Approval stages">
        {change.stages.map((s, i) => (
          <li key={`${s.key}-${i}`}>
            {s.label}:{' '}
            {s.decision
              ? `${stageDecisionText(s)} · ${formatWhen(s.decidedAt)}${s.override && s.comment ? ` · justification: ${s.comment}` : ''}`
              : waiting
                ? `waiting on ${shortUpn(s.approver)}`
                : 'not decided'}
          </li>
        ))}
      </ol>
      <OutstandingApprovals items={change.outstanding} testId="sponsor-change-outstanding" />
      {waiting && !change.canDecide && change.cannotDecideReason && (
        <p className="text-xs text-muted-foreground">{change.cannotDecideReason}</p>
      )}
      {change.canDecide && (
        <>
          <p className="text-xs text-muted-foreground">
            You are nominated as a sponsor of this guest. Approving accepts the responsibility; the change takes effect once both
            nominated sponsors have approved.
          </p>
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            maxLength={2000}
            aria-label="Comment"
            placeholder="Comment (needed to reject)"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              disabled={busy || comment.trim().length < 3}
              onClick={() => act(() => rejectSponsorChange(change.id, comment.trim()))}
              data-testid="sponsor-change-reject"
            >
              Reject
            </Button>
            <Button disabled={busy} onClick={() => act(() => approveSponsorChange(change.id, comment.trim()))} data-testid="sponsor-change-approve">
              Approve my nomination
            </Button>
          </div>
        </>
      )}
      {change.canOverride && (
        <div className="flex justify-end">
          <OverrideApproval
            name="this sponsor change"
            onOverride={(text) => overrideSponsorChange(change.id, text)}
            onDone={() => {
              setVersion((v) => v + 1)
              onDone()
            }}
          />
        </div>
      )}
      {change.canCancel && (
        <div className="flex justify-end">
          <Button variant="ghost" disabled={busy} onClick={() => act(() => cancelSponsorChange(change.id))} data-testid="sponsor-change-cancel">
            Cancel change
          </Button>
        </div>
      )}
      {change.events.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer text-primary">History ({change.events.length})</summary>
          <ol className="mt-1.5 flex flex-col gap-1">
            {change.events.map((e, i) => (
              <li key={i}>
                {formatWhen(e.at)} · {shortUpn(e.actor)} · {e.action}
                {e.detail ? ` — ${e.detail}` : ''}
              </li>
            ))}
          </ol>
        </details>
      )}
      <ActionError message={error} />
    </div>
  )
}

/** On My Tasks → Approvals: sponsor changes waiting on this person's nomination (shown only when there are some). */
export function SponsorChangeApprovals({ onChange }: { onChange?: () => void }) {
  const { data, error, reload } = useLoad(getSponsorChangeApprovals)
  const items = data?.items ?? []
  if (!error && items.length === 0) return null
  return (
    <section className="flex flex-col gap-3" aria-label="Guest sponsor changes" data-testid="sponsor-change-approvals">
      <h2 className="text-base font-semibold text-foreground">Guest sponsor changes</h2>
      <ActionError message={error} />
      {items.map((c) => (
        <article key={c.id} className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" data-testid="sponsor-change-approval">
          <SponsorChangeCard
            id={c.id}
            initial={c}
            onDone={() => {
              reload()
              onChange?.()
            }}
          />
        </article>
      ))}
    </section>
  )
}
