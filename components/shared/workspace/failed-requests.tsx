'use client'

/**
 * Failed workspace requests (both themes): why each one failed, what its run
 * did step by step, and what can be done about it. Retry resumes from the step
 * that failed and reuses what Microsoft 365 already has. Close keeps
 * everything that was created, for someone to reconcile by hand. Discard
 * deletes what the run created. Each is a deliberate, audited act; nothing is
 * deleted automatically.
 */

import { useState } from 'react'
import { RotateCcw, Trash2, X } from 'lucide-react'

import { ApiError, closeRequest, discardRequest, getRequests, retryRequest } from '@/lib/api/client'
import type { ProvisioningRequest } from '@/lib/api/types'
import { displayText } from '@/lib/branding'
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
import { ActionError, formatWhen, shortUpn, useLoad } from '@/components/shared/governance/kit-page'

type Action = 'close' | 'discard'

const stepTone = { Succeeded: 'success', Failed: 'danger', Skipped: 'warning', Pending: 'neutral', Running: 'info' } as const

export function FailedRequestCard({ request, onDone }: { request: ProvisioningRequest; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<Action | null>(null)
  const [reason, setReason] = useState('')
  const created = Object.entries(request.provisioned ?? {})

  async function act(run: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await run()
      setConfirm(null)
      onDone()
    } catch (cause: unknown) {
      setError(cause instanceof ApiError ? cause.message : 'The request could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article
      className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4"
      data-testid="failed-request"
      data-item={request.id}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="font-medium [overflow-wrap:anywhere]">{request.displayName}</span>
          <span className="text-xs text-muted-foreground">
            {request.workspaceType} · requested by {shortUpn(request.requestedBy)} · {formatWhen(request.updatedAt)}
          </span>
        </div>
        <StatusIndicator tone="danger">Failed</StatusIndicator>
      </div>
      {request.error && (
        <p className="text-sm text-destructive [overflow-wrap:anywhere]">{displayText(request.error)}</p>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Provisioning history</summary>
        <ol className="mt-2 flex flex-col gap-1.5">
          {request.steps.map((s) => (
            <li key={s.key} className="flex flex-wrap items-start gap-2">
              <StatusIndicator tone={stepTone[s.status as keyof typeof stepTone] ?? 'neutral'}>{s.status}</StatusIndicator>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {displayText(s.label)}
                {s.detail && s.status !== 'Pending' && (
                  <span className="block text-xs text-muted-foreground">{displayText(s.detail)}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          Created in Microsoft 365 so far:{' '}
          {created.length ? created.map(([k, v]) => `${k} ${v}`).join(', ') : 'nothing'}
        </p>
      </details>
      <ActionError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => act(() => retryRequest(request.id))} disabled={busy}>
          <RotateCcw className="size-4" /> Retry from the failed step
        </Button>
        <Button size="sm" variant="outline" onClick={() => setConfirm('close')} disabled={busy}>
          <X className="size-4" /> Close without deleting
        </Button>
        <Button size="sm" variant="outline" onClick={() => setConfirm('discard')} disabled={busy}>
          <Trash2 className="size-4" /> Discard
        </Button>
      </div>
      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm === 'discard' ? 'Discard this request?' : 'Close this request?'}</DialogTitle>
            <DialogDescription>
              {confirm === 'discard'
                ? 'This deletes what the request created in Microsoft 365. Microsoft 365 can restore it for 30 days, so the name stays taken until then.'
                : 'Nothing is deleted. What the request created stays in Microsoft 365 for someone to reconcile, and is listed in the audit history.'}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (recorded in the audit history)"
            aria-label="Reason"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirm(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant={confirm === 'discard' ? 'destructive' : 'default'}
              disabled={busy}
              onClick={() =>
                act(() => (confirm === 'discard' ? discardRequest(request.id, reason.trim()) : closeRequest(request.id, reason.trim())))
              }
            >
              {confirm === 'discard' ? 'Discard' : 'Close request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  )
}

/**
 * Failed workspace requests the person may act on; nothing is rendered when there are none.
 * `exceptBy`: leave out requests this person raised (on Approvals: their own are in My Requests).
 */
export function FailedWorkspaceRequests({ onChange, exceptBy }: { onChange?: () => void; exceptBy?: string | null }) {
  const { data: all, reload } = useLoad((signal) => getRequests('Failed', signal))
  const mine = (r: ProvisioningRequest) => !!exceptBy && (r.requestedBy ?? '').toLowerCase() === exceptBy.toLowerCase()
  const data = all?.filter((r) => !mine(r))
  if (!data || data.length === 0) return null
  const done = () => {
    reload()
    onChange?.()
  }
  return (
    <section className="flex flex-col gap-2" aria-label="Failed workspace requests" data-testid="failed-requests">
      <h2 className="text-base font-semibold text-foreground">Failed workspace requests ({data.length})</h2>
      <p className="text-sm text-muted-foreground">
        Approved, but the workspace couldn’t be created. Retry resumes from the step that failed and reuses what
        already exists; nothing is created twice.
      </p>
      {data.map((r) => (
        <FailedRequestCard key={r.id} request={r} onDone={done} />
      ))}
    </section>
  )
}
