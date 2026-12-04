'use client'
// Polaris Classic: the origin/master version of components/operations/plan-review-sheet.tsx, kept for the Classic theme.

import { useCallback, useEffect, useState } from 'react'
import { Loader2, ShieldAlert, ShieldCheck } from 'lucide-react'

import { ApiError, decidePlan, getLossReport } from '@/lib/api/client'
import type { LossEntry, LossReport, LossSeverity, MigrationJob } from '@/lib/api/types'
import { ToneBadge, type Tone } from '@/components/classic/shared/status'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { displayText } from '@/lib/branding'
import { can, useEntitlements } from '@/hooks/use-entitlements'

/**
 * Plan review for a file-share migration (design doc §8.6, §9.1).
 *
 * The engine compiles a plan before moving anything. Blocking losses have
 * already failed the job; degraded ones wait here for someone other than the
 * requester. The decision names the plan hash, so it can't carry over to a
 * recompiled plan. After the transfer, verification findings appear here too.
 */

const severityView: Record<LossSeverity, { tone: Tone; label: string; hint: string }> = {
  blocking: {
    tone: 'danger',
    label: 'Blocking',
    hint: 'Would widen access or lose something that can’t be accepted. Nothing moves.',
  },
  degraded: {
    tone: 'warning',
    label: 'Degraded',
    hint: 'Someone loses access or information. Needs approval.',
  },
  info: { tone: 'neutral', label: 'Info', hint: 'Recorded; access is unchanged.' },
}

const ORDER: LossSeverity[] = ['blocking', 'degraded', 'info']

function Entry({ entry }: { entry: LossEntry }) {
  return (
    <li className="flex flex-col gap-1 px-3 py-2.5" data-testid="loss-entry" data-code={entry.code}>
      <div className="flex items-start justify-between gap-3">
        <span className="font-mono text-xs text-muted-foreground">{entry.code}</span>
        {entry.count != null && (
          <span className="text-xs text-muted-foreground">{entry.count} items</span>
        )}
      </div>
      {entry.path != null && (
        <span className="break-all text-sm font-medium text-foreground">{entry.path || '/'}</span>
      )}
      <p className="text-sm text-muted-foreground">{displayText(entry.detail)}</p>
      {entry.affectedPrincipals.length > 0 && (
        <p className="break-all text-xs text-muted-foreground">
          Affects {entry.affectedPrincipals.join(', ')}
        </p>
      )}
      {entry.remediation && <p className="text-xs text-foreground">{displayText(entry.remediation)}</p>}
    </li>
  )
}

export function PlanReviewSheet({
  job,
  open,
  onOpenChange,
  onDecided,
}: {
  job: MigrationJob
  open: boolean
  onOpenChange: (open: boolean) => void
  onDecided: () => void
}) {
  const [report, setReport] = useState<LossReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  // Shown only to people whose roles may decide plans; the API checks the scope of the job too.
  const mayDecide = can(useEntitlements(), 'migration.approve')
  const [deciding, setDeciding] = useState<'approve' | 'reject' | null>(null)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setError(null)
    getLossReport(job.id, controller.signal)
      .then(setReport)
      .catch((cause) => {
        if (controller.signal.aborted) return
        setError(cause instanceof ApiError ? cause.message : 'Could not load the loss report.')
      })
    return () => controller.abort()
  }, [open, job.id, job.updatedAt])

  const decide = useCallback(
    async (approved: boolean) => {
      setDeciding(approved ? 'approve' : 'reject')
      setError(null)
      try {
        await decidePlan(job.id, approved, note.trim() || undefined)
        onDecided()
        onOpenChange(false)
      } catch (cause) {
        setError(cause instanceof ApiError ? cause.message : 'Could not record the decision.')
      } finally {
        setDeciding(null)
      }
    },
    [job.id, note, onDecided, onOpenChange],
  )

  const awaiting = job.status === 'AwaitingApproval'
  const alreadyDecided = report?.decision && report.decision.planHash === report.planHash
  const widening = report?.findings.filter((f) => f.widening) ?? []

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl" aria-label="Plan review">
        <SheetHeader className="border-b border-border">
          <SheetTitle>Migration plan</SheetTitle>
          <SheetDescription>
            {job.displayName} · what the plan can’t carry, checked before anything moved.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
          {error && (
            <Alert variant="destructive">
              <ShieldAlert aria-hidden />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {!report && !error && <Skeleton className="h-40 w-full" />}

          {report && (
            <>
              <dl className="grid grid-cols-3 divide-x divide-border rounded-lg border border-border">
                {ORDER.map((s) => (
                  <div key={s} className="flex flex-col gap-0.5 px-3 py-2.5">
                    <dt className="text-xs text-muted-foreground">{severityView[s].label}</dt>
                    <dd className="text-lg font-semibold text-foreground">{report.summary?.[s] ?? 0}</dd>
                  </div>
                ))}
              </dl>
              <p className="break-all font-mono text-xs text-muted-foreground">
                Plan {report.planHash ?? 'not compiled yet'}
              </p>

              {report.findingsTotal > 0 && (
                <section className="flex flex-col gap-2">
                  <h4 className="text-sm font-medium text-foreground">Verification</h4>
                  {widening.length > 0 && (
                    <Alert variant="destructive">
                      <ShieldAlert aria-hidden />
                      <AlertDescription>
                        {widening.length} item(s) at the destination grant more than the plan.
                      </AlertDescription>
                    </Alert>
                  )}
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {report.findings.map((f) => (
                      <li key={`${f.path}-${f.code}`} className="flex flex-col gap-1 px-3 py-2.5">
                        <span className="font-mono text-xs text-muted-foreground">{f.code}</span>
                        <span className="break-all text-sm font-medium text-foreground">{f.path || '/'}</span>
                        <p className="text-sm text-muted-foreground">{displayText(f.detail)}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {report.findingsTotal === 0 && job.status === 'Succeeded' && (
                <Alert>
                  <ShieldCheck aria-hidden />
                  <AlertDescription>
                    Verified: every item at the destination matches the plan.
                  </AlertDescription>
                </Alert>
              )}

              {report.exceptionGroups.length > 0 && (
                <section className="flex flex-col gap-2">
                  <h4 className="text-sm font-medium text-foreground">Exception groups</h4>
                  <p className="text-xs text-muted-foreground">
                    SharePoint has no Deny. These security groups give a group&apos;s access to everyone
                    in it except the people the source denies. Their membership is fixed at approval;
                    drift is reported for recertification.
                  </p>
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {report.exceptionGroups.map((g) => (
                      <li key={g.key} className="flex flex-col gap-0.5 px-3 py-2.5">
                        <span className="text-sm font-medium text-foreground">{g.displayName}</span>
                        <span className="text-xs text-muted-foreground">
                          {g.memberCount} members from {g.baseDisplay ?? g.baseGroup}, {g.excluded.length} left
                          out · used on {g.items} item(s)
                          {g.objectId ? ' · created' : ' · created when the plan runs'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {ORDER.map((severity) => {
                const entries = report.entries.filter((e) => e.severity === severity)
                if (entries.length === 0) return null
                return (
                  <section key={severity} className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <ToneBadge tone={severityView[severity].tone}>{severityView[severity].label}</ToneBadge>
                      <span className="text-xs text-muted-foreground">{severityView[severity].hint}</span>
                    </div>
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {entries.map((e) => (
                        <Entry key={e.id} entry={e} />
                      ))}
                    </ul>
                  </section>
                )
              })}
              {report.truncated && (
                <p className="text-xs text-muted-foreground">
                  Showing {report.entries.length} of {report.entriesTotal} entries. The full report is in
                  the migration’s job store.
                </p>
              )}
              {report.decision && (
                <p className="text-sm text-muted-foreground">
                  {report.decision.approved ? 'Approved' : 'Rejected'} by {report.decision.decidedBy}
                  {report.decision.note && ` · ${report.decision.note}`}
                </p>
              )}
            </>
          )}
        </div>

        {awaiting && !alreadyDecided && !mayDecide && (
          <SheetFooter className="border-t border-border">
            <p className="text-xs text-muted-foreground" data-testid="plan-decision-not-permitted">
              Waiting for a Migration Administrator to approve or reject this plan.
            </p>
          </SheetFooter>
        )}
        {awaiting && !alreadyDecided && mayDecide && (
          <SheetFooter className="flex flex-col gap-3 border-t border-border">
            <p className="text-xs text-muted-foreground">
              Someone other than the requester ({job.requestedBy}) must decide. The decision applies
              to this plan only.
            </p>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional)"
              aria-label="Decision note"
              maxLength={1000}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => decide(false)} disabled={deciding !== null || !report}>
                {deciding === 'reject' && <Loader2 className="animate-spin" aria-hidden />}
                Reject
              </Button>
              <Button onClick={() => decide(true)} disabled={deciding !== null || !report}>
                {deciding === 'approve' && <Loader2 className="animate-spin" aria-hidden />}
                Approve plan
              </Button>
            </div>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
