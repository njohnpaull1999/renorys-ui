'use client'

/**
 * Business and technical ownership of a workspace, in words (RenSpace V1,
 * sections 8 and 9), for both themes.
 *
 * Microsoft 365 uses "owner" for whoever holds native ownership. RenSpace
 * separates that from the Business Owner, who is accountable. This says which
 * is which for this workspace, and says plainly when the two are not yet
 * separated: it never presents native ownership as restricted unless the
 * service read Microsoft 365 and found it so.
 */

import { useCallback, useEffect, useState } from 'react'
import { Loader2, ShieldAlert } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { getWorkspaceOwnership, reconcileWorkspaceOwnership, type WorkspaceOwnership } from '@/lib/api/renspace'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { StatusIndicator } from '@/components/shared/status'
import { formatWhen } from '@/components/shared/governance/kit-page'
import { ChangeRequestDialog, WorkspaceChangeList } from '@/components/shared/renspace/workspace-changes'

const STATE: Record<WorkspaceOwnership['state'], { tone: 'success' | 'warning' | 'neutral'; label: string }> = {
  compliant: { tone: 'success', label: 'Separated: native ownership is held by the technical ownership identity' },
  'reconciliation-required': { tone: 'warning', label: 'Not yet separated: Business Owners still hold native ownership' },
  'not-enforced': { tone: 'neutral', label: 'Not separated in this deployment' },
  unknown: { tone: 'neutral', label: 'Couldn’t be checked: Microsoft 365 couldn’t be read' },
}

const short = (upn: string) => upn.split('@')[0]

export function OwnershipSummary({
  workspaceId,
  /** Changes when the access list changes, so the summary is read again. */
  revision = 0,
  onChanged,
  canRequest = false,
  workspaceName,
  askKey = 0,
  onRequested,
}: {
  workspaceId: string
  revision?: number
  onChanged?: () => void
  /** The viewer is a Business Owner of this workspace: may ask for an ownership change. */
  canRequest?: boolean
  workspaceName?: string
  /** Changes when a corrective action asks to nominate a Business Owner: opens the ownership change. */
  askKey?: number
  /** An ownership change was asked for (e.g. to return to where the action was opened from). */
  onRequested?: () => void
}) {
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    if (askKey > 0 && canRequest) setAsking(true)
  }, [askKey, canRequest])
  const [requests, setRequests] = useState(0)
  const [data, setData] = useState<WorkspaceOwnership | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getWorkspaceOwnership(workspaceId, controller.signal)
      .then(setData)
      // Older API, or not theirs to see: the access list below still stands.
      .catch(() => !controller.signal.aborted && setData(null))
    return () => controller.abort()
  }, [workspaceId, revision, requests])

  const reconcile = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      setData(await reconcileWorkspaceOwnership(workspaceId))
      onChanged?.()
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'The reconciliation could not be completed.')
      // Whatever happened, show what Microsoft 365 says now.
      getWorkspaceOwnership(workspaceId).then(setData).catch(() => undefined)
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }, [workspaceId, onChanged])

  if (!data) return null
  const state = STATE[data.state]

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
      aria-labelledby="ownership-heading"
      data-testid="ownership-summary"
      data-state={data.state}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="ownership-heading" className="text-sm font-semibold text-foreground">Ownership</h4>
        <div className="flex flex-wrap items-center gap-2">
          <StatusIndicator tone={state.tone} pill className="whitespace-normal">{state.label}</StatusIndicator>
          {canRequest && (
            <Button size="sm" variant="outline" onClick={() => setAsking(true)} data-testid="request-ownership-change">
              Request ownership change
            </Button>
          )}
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1" data-testid="ownership-business">
          <dt className="text-xs font-medium text-muted-foreground">Business Owners</dt>
          {/* Named once, in the list below (UAT, 19 Dec): here only whether any is recorded. */}
          <dd className="text-sm text-foreground">
            {data.primaryOwner && data.secondaryOwners.length > 0
              ? 'Primary and Secondary, listed below.'
              : data.primaryOwner
                ? 'Only a Primary Business Owner is recorded: a Secondary Business Owner is required.'
                : 'No Business Owner is recorded: two are required.'}
          </dd>
          <dd className="text-[13px] text-muted-foreground">
            Accountable for the workspace: who has access, its reviews and its lifecycle, all through Workspaces.
            In Microsoft 365 they are a {data.businessOwnerAccess}.
          </dd>
        </div>
        <div className="flex flex-col gap-1" data-testid="ownership-technical">
          <dt className="text-xs font-medium text-muted-foreground">Technical ownership (native Microsoft 365)</dt>
          <dd className="text-sm text-foreground">
            {data.technicalOwners.length > 0
              ? data.technicalOwners.map((p) => p.name).join(', ')
              : data.enforced
                ? 'Not yet in place for this workspace.'
                : 'Held by the Business Owners.'}
          </dd>
          <dd className="text-[13px] text-muted-foreground">
            {data.enforced
              ? 'Native ownership (Group Owner, SharePoint Full Control) is held by a designated technical ownership identity, so membership and settings change through Workspaces and its controls.'
              : 'A Business Owner is not the same as a Microsoft 365 owner. Here they are still both: native ownership has not been moved to a technical ownership identity, so owners can also change membership and settings directly in Teams and SharePoint.'}
          </dd>
        </div>
      </dl>

      <p className="text-[13px] text-muted-foreground" data-testid="ownership-by-request">
        Business Owners are added, replaced, removed and transferred by request. The change is made when someone
        other than the requester and the person concerned has approved it.
      </p>
      <WorkspaceChangeList
        workspaceId={workspaceId}
        family="ownership"
        revision={requests + revision}
        onChanged={() => {
          setRequests((n) => n + 1)
          onChanged?.()
        }}
      />
      <ChangeRequestDialog
        workspaceId={workspaceId}
        workspaceName={workspaceName ?? 'This workspace'}
        mode="ownership"
        owners={[data.primaryOwner, ...data.secondaryOwners].filter((o): o is string => Boolean(o))}
        open={asking}
        onClose={() => setAsking(false)}
        onDone={() => {
          setRequests((n) => n + 1)
          onRequested?.()
        }}
      />

      {data.notes.map((note) => (
        <p key={note} className="text-[13px] text-muted-foreground">{note}</p>
      ))}

      {data.state === 'reconciliation-required' && data.actions.length > 0 && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3" data-testid="ownership-actions">
          <p className="text-[13px] font-medium text-foreground">What reconciling this workspace would do, in order</p>
          <ol className="list-decimal pl-5 text-[13px] text-foreground/90">
            {data.actions.map((a) => <li key={a}>{a}</li>)}
          </ol>
          {data.reconcileBlocked && (
            <p className="text-[13px] text-muted-foreground" data-testid="ownership-blocked">{data.reconcileBlocked}</p>
          )}
          {data.canReconcile && (
            <div className="flex flex-wrap items-center gap-2">
              {confirming ? (
                <>
                  <span className="text-[13px] text-foreground">This changes native owners in Microsoft 365 now.</span>
                  <Button size="sm" disabled={busy} onClick={reconcile}>
                    {busy && <Loader2 className="animate-spin" aria-hidden />}
                    Reconcile now
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>Reconcile ownership</Button>
              )}
            </div>
          )}
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <ShieldAlert aria-hidden />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {data.history.length > 0 && (
        <details className="text-[13px]" data-testid="ownership-history">
          <summary className="cursor-pointer text-muted-foreground">Ownership history · {data.history.length}</summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {data.history.map((e, i) => (
              <li key={`${e.at}-${i}`} className="text-foreground/90">
                <time className="tabular-nums text-muted-foreground">{formatWhen(e.at)}</time> · {short(e.actor)} · {e.action}
                {e.detail ? `: ${e.detail}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
