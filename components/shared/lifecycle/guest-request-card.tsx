'use client'

/**
 * A guest creation request, opened from My Tasks (both themes): its guests with their sponsors and
 * outcome, the approval stages, and what this person may do. A sponsor or guest approver approves
 * all of it or leaves some guests out, or rejects it; an administrator exception needs a written
 * justification; the requester can cancel while it waits. A requester who is a nominated sponsor may
 * record their own approval, which never completes it: another nominated sponsor must approve. A
 * Service Administrator may approve by override where the setting allows it (justification required).
 */

import { useEffect, useState } from 'react'

import {
  approveGuestRequest,
  cancelGuestRequest,
  getGuestRequest,
  getGuestRequestApprovals,
  overrideGuestRequest,
  rejectGuestRequest,
  type GuestRequest,
} from '@/lib/api/lifecycle'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { StatusIndicator } from '@/components/shared/status'
import { ActionError, LoadingRows, errorText, formatWhen, shortUpn, useLoad } from '@/components/shared/governance/kit-page'
import { OutstandingApprovals, OverrideApproval, stageDecisionText } from '@/components/shared/approvals/approval-rules'

const RESULT_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  Invited: 'success',
  'Already a guest: added to the inventory': 'success',
  'Approved: invitation not sent': 'warning',
  Failed: 'danger',
  Rejected: 'danger',
  'Left out by the approver': 'neutral',
}

export function GuestRequestCard({ id, onDone }: { id: string; onDone: () => void }) {
  const [req, setReq] = useState<GuestRequest | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const [left, setLeft] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const [version, setVersion] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    getGuestRequest(id, controller.signal)
      .then(setReq)
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "Couldn't read this request.")))
    return () => controller.abort()
  }, [id, version])

  const act = async (fn: () => Promise<GuestRequest>) => {
    setBusy(true)
    setError(null)
    try {
      setReq(await fn())
      setComment('')
      setLeft(new Set())
      onDone()
    } catch (cause) {
      setError(errorText(cause, "That didn't work."))
    } finally {
      setBusy(false)
    }
  }

  if (!req) return error ? <ActionError message={error} /> : <LoadingRows rows={2} />
  const deciding = req.canDecide && req.status === 'Awaiting Approval'
  const needs = req.exceptionPending ? req.minExceptionJustification : 0
  return (
    <div className="flex flex-col gap-3" data-testid="guest-request-card">
      <p className="text-[13px] text-foreground">
        <span className="text-muted-foreground">Why:</span> {req.justification}
      </p>
      <ul className="flex flex-col gap-1.5" aria-label="Guests in this request">
        {req.guests.map((g) => (
          <li key={g.key} className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border/70 px-3 py-2 text-[13px]" data-testid="guest-request-guest">
            <span className="min-w-0">
              <span className="block font-medium">{g.displayName || g.email}</span>
              <span className="block text-xs text-muted-foreground">
                {g.email}
                {g.organisation ? ` · ${g.organisation}` : ''} · sponsors {shortUpn(g.primarySponsor)}
                {g.secondarySponsor ? `, ${shortUpn(g.secondarySponsor)}` : ''}
              </span>
              {g.result && <span className="block text-xs text-muted-foreground">{g.result}</span>}
            </span>
            {deciding ? (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Checkbox
                  checked={left.has(g.key)}
                  onCheckedChange={(v) =>
                    setLeft((s) => {
                      const next = new Set(s)
                      if (v) next.add(g.key)
                      else next.delete(g.key)
                      return next
                    })
                  }
                />
                Leave out
              </label>
            ) : (
              <StatusIndicator tone={RESULT_TONE[g.status] ?? 'neutral'}>{g.status}</StatusIndicator>
            )}
          </li>
        ))}
      </ul>
      <ol className="flex flex-col gap-0.5 text-[13px]" aria-label="Approval stages">
        {req.stages.map((s, i) => (
          <li key={`${s.key}-${i}`}>
            {s.label}:{' '}
            {s.decision
              ? `${stageDecisionText(s)} · ${formatWhen(s.decidedAt)}${s.override && s.comment ? ` · justification: ${s.comment}` : ''}`
              : s.requesterApproval
                ? stageDecisionText(s)
                : s.current
                  ? `waiting on ${s.approver}`
                  : 'not reached yet'}
          </li>
        ))}
      </ol>
      <OutstandingApprovals items={req.outstanding} />
      {!req.canDecide && !req.canSelfApprove && req.cannotDecideReason && req.status === 'Awaiting Approval' && (
        <p className="text-xs text-muted-foreground">{req.cannotDecideReason}</p>
      )}
      {deciding && (
        <>
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            maxLength={2000}
            aria-label="Comment"
            placeholder={needs ? `Why you approve as an administrator exception (at least ${needs} characters)` : 'Comment (needed to reject)'}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              disabled={busy || comment.trim().length < 3}
              onClick={() => act(() => rejectGuestRequest(req.id, comment.trim()))}
              data-testid="guest-request-reject"
            >
              Reject
            </Button>
            <Button
              disabled={busy || comment.trim().length < needs || left.size === req.guests.length}
              onClick={() => act(() => approveGuestRequest(req.id, comment.trim(), [...left]))}
              data-testid="guest-request-approve"
            >
              {left.size > 0 ? `Approve ${req.guests.length - left.size} of ${req.guests.length}` : 'Approve'}
            </Button>
          </div>
        </>
      )}
      {req.canSelfApprove && !deciding && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-muted-foreground">
            You are a nominated sponsor: your approval is recorded, and another nominated sponsor must still approve.
          </span>
          <Button disabled={busy} onClick={() => act(() => approveGuestRequest(req.id, '', []))} data-testid="guest-request-self-approve">
            Record my approval
          </Button>
        </div>
      )}
      {req.canOverride && (
        <div className="flex justify-end">
          <OverrideApproval
            name="this guest request"
            onOverride={(text) => overrideGuestRequest(req.id, text)}
            onDone={() => {
              setVersion((v) => v + 1)
              onDone()
            }}
          />
        </div>
      )}
      {req.canCancel && (
        <div className="flex justify-end">
          <Button variant="ghost" disabled={busy} onClick={() => act(() => cancelGuestRequest(req.id))}>Cancel request</Button>
        </div>
      )}
      <ActionError message={error} />
    </div>
  )
}

/** On My Tasks → Approvals: requests for new guests waiting on this person (shown only when there are some). */
export function GuestRequestApprovals({ onChange }: { onChange?: () => void }) {
  const { data, error, reload } = useLoad(getGuestRequestApprovals)
  const items = data?.items ?? []
  if (!error && items.length === 0) return null
  return (
    <section className="flex flex-col gap-3" aria-label="New guest requests" data-testid="guest-request-approvals">
      <h2 className="text-base font-semibold text-foreground">New guest requests</h2>
      <ActionError message={error} />
      {items.map((r) => (
        <article key={r.id} className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" data-testid="guest-request-approval">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {r.count} new guest{r.count === 1 ? '' : 's'} · asked by {shortUpn(r.requester)}
            </h3>
            <span className="text-xs text-muted-foreground">{formatWhen(r.createdAt)}</span>
          </div>
          <GuestRequestCard
            id={r.id}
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
