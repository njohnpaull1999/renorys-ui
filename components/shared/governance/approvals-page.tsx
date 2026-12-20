'use client'

/**
 * Approvals: requests waiting for a decision (new workspaces, access,
 * enrolment, ownership changes, guest access). Approving a workspace request
 * starts provisioning; Reject needs a reason, which the requester sees. Independent
 * approval is enforced by the service: a requester who is a nominated Business Owner
 * may record their own approval, but one of the other nominees must approve before
 * anything is created. A Service Administrator may approve by override where the
 * setting allows it (justification required). Mirrored here so buttons explain themselves.
 */

import { WorkspaceChangeApprovals } from '@/components/shared/renspace/workspace-changes'
import { useCurrentUser } from '@/hooks/use-current-user'
import { EnrolmentRequests } from '@/components/shared/renspace/enrolment-requests'
import { GuestRequestApprovals } from '@/components/shared/lifecycle/guest-request-card'
import { SponsorChangeApprovals } from '@/components/shared/lifecycle/sponsor-change-card'
import { useState } from 'react'
import { Check, ShieldAlert, X } from 'lucide-react'

import { approveRequest, overrideRequest, rejectRequest } from '@/lib/api/client'
import {
  OutstandingApprovals,
  OverrideApproval,
  independentApprovalText,
  stageDecisionText,
} from '@/components/shared/approvals/approval-rules'
import { getApprovals, type Approval } from '@/lib/api/governance'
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { StatusIndicator, ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { AccessApprovals } from '@/components/shared/access/find-access'
import { FailedWorkspaceRequests } from '@/components/shared/workspace/failed-requests'
import {
  ActionError,
  EmptyNote,
  Figure,
  GovernancePage,
  InfoTip,
  LoadingRows,
  RefreshButton,
  WithTip,
  errorText,
  formatWhen,
  severityTone,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

const statusTone: Record<string, Tone> = {
  Provisioning: 'info',
  Completed: 'success',
  Rejected: 'danger',
  Failed: 'danger',
  Discarded: 'neutral',
}

function yesNo(value: boolean | null): string {
  return value == null ? 'Not answered' : value ? 'Yes' : 'No'
}

function Fact({ label, value, tip }: { label: string; value: React.ReactNode; tip?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {label}
        {tip && <InfoTip label={`About ${label.toLowerCase()}`}>{tip}</InfoTip>}
      </dt>
      <dd className="truncate text-sm text-foreground">{value || '—'}</dd>
    </div>
  )
}

function ApprovalCard({ item, onDone }: { item: Approval; onDone: () => void }) {
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')

  const approve = async () => {
    setBusy('approve')
    setError(null)
    try {
      await approveRequest(item.id)
      onDone()
    } catch (cause) {
      setError(errorText(cause, "Couldn't approve the request."))
    } finally {
      setBusy(null)
    }
  }

  const reject = async () => {
    setBusy('reject')
    setError(null)
    try {
      await rejectRequest(item.id, reason.trim())
      setRejecting(false)
      setReason('')
      onDone()
    } catch (cause) {
      setError(errorText(cause, "Couldn't reject the request."))
    } finally {
      setBusy(null)
    }
  }

  const sharing = item.externalSharing
    ? item.externalSharing + (item.guestDomains.length ? ` (${item.guestDomains.join(', ')})` : '')
    : null

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border/70 bg-card p-4 shadow-xs" data-testid="approval-card">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="truncate text-base font-semibold text-foreground">{item.workspaceName || item.displayName}</h2>
          <p className="text-xs text-muted-foreground">
            {item.displayName} · {item.workspaceType} · requested by{' '}
            <WithTip tip={item.requestedBy ?? 'Unknown'}>{shortUpn(item.requestedBy)}</WithTip> on {formatWhen(item.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {item.sensitivity && <ToneBadge tone="governance">{item.sensitivity}</ToneBadge>}
          {item.blockingCount > 0 && <ToneBadge tone="danger">{item.blockingCount} blocking</ToneBadge>}
          {item.warningCount > 0 && <ToneBadge tone="warning">{item.warningCount} warning{item.warningCount === 1 ? '' : 's'}</ToneBadge>}
          {item.isOwnRequest && <ToneBadge tone="neutral">Your request</ToneBadge>}
        </div>
      </header>

      <div className="rounded-md bg-muted/50 px-3 py-2 text-sm">
        <span className="text-xs text-muted-foreground">Business justification</span>
        <p className="text-foreground">{item.justification || 'None given.'}</p>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
        <Fact label="Division" value={item.divisionCode} />
        <Fact label="Primary owner" value={item.primaryOwner} />
        <Fact label="Secondary owner" value={item.secondaryOwner} tip="Confidential and above need two owners (POL-003)." />
        <Fact label="External sharing" value={sharing} />
        <Fact label="Personal data (PII/GDPR)" value={item.personalData ?? 'Not answered'} />
        <Fact label="External guests" value={yesNo(item.externalGuestAccess)} />
        <Fact label="AI-ready" value={yesNo(item.aiReady)} tip="Approved AI, Copilot and agents may use its content; monthly ROT clean-up applies." />
        <Fact label="File archiving" value={yesNo(item.fileArchiving)} />
        {item.dealCode && <Fact label="Deal code" value={item.dealCode} />}
      </dl>

      {item.findings.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <ShieldAlert className="size-3.5 text-warning" aria-hidden />
            Policy findings
          </span>
          <ul className="flex flex-col gap-1">
            {item.findings.map((f) => (
              <li key={f.ruleId + f.title} className="flex flex-wrap items-baseline gap-2 text-sm">
                <StatusIndicator tone={severityTone[f.severity] ?? 'neutral'}>{f.severity}</StatusIndicator>
                <span className="font-medium text-foreground">{f.title}</span>
                <span className="text-xs text-muted-foreground">{f.ruleId} · {f.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {item.approvalStages.length > 0 && (
        <ol className="flex flex-wrap gap-2" aria-label="Required approvals">
          {item.approvalStages.map((s, i) => (
            <li key={`${s.key}-${i}`} title={s.override && s.comment ? `Justification: ${s.comment}` : s.basis ? `Decided as ${s.basis}` : undefined}>
              <ToneBadge tone={s.decision === 'approved' ? 'success' : s.decision === 'rejected' ? 'danger' : s.current ? 'warning' : 'neutral'}>
                {s.label}:{' '}
                {s.decision || s.requesterApproval
                  ? stageDecisionText(s)
                  : s.current
                    ? `waiting on ${s.approver.includes('@') ? shortUpn(s.approver) : s.approver}`
                    : 'next'}
              </ToneBadge>
            </li>
          ))}
        </ol>
      )}

      <OutstandingApprovals items={item.outstanding} />

      <ActionError message={error} />

      <footer className="flex flex-wrap items-center justify-end gap-2">
        {!item.canDecide && item.cannotDecideReason && (
          <span className="mr-auto text-xs text-muted-foreground">{item.cannotDecideReason}</span>
        )}
        {item.canOverride && (
          <OverrideApproval
            name={item.workspaceName || item.displayName}
            onOverride={(text) => overrideRequest(item.id, text)}
            onDone={onDone}
          />
        )}
        <Tooltip>
          <TooltipTrigger
            render={<Button variant="outline" onClick={() => setRejecting(true)} disabled={!item.canDecide || busy !== null} />}
          >
            <X data-icon="inline-start" />
            Reject
          </TooltipTrigger>
          <TooltipContent>Decline the request. You'll be asked for a reason the requester will see.</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={<Button onClick={approve} disabled={!(item.canDecide || item.canSelfApprove) || busy !== null} data-testid="approval-approve" />}
          >
            <Check data-icon="inline-start" />
            {busy === 'approve' ? 'Approving…' : item.canSelfApprove ? 'Record my approval' : 'Approve'}
          </TooltipTrigger>
          <TooltipContent>
            {item.canSelfApprove
              ? 'You are a nominated Business Owner: your approval is recorded, and another nominated Business Owner must still approve.'
              : 'Approve. Once both nominated Business Owners have approved, the workspace is provisioned in Microsoft 365.'}
          </TooltipContent>
        </Tooltip>
      </footer>

      <Dialog open={rejecting} onOpenChange={(open) => !busy && setRejecting(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject {item.workspaceName || item.displayName}?</DialogTitle>
            <DialogDescription>
              The request is closed and nothing is created. The requester sees your reason.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is this request being rejected?"
            aria-label="Reason for rejecting"
            rows={4}
            maxLength={2000}
          />
          <ActionError message={error} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(false)} disabled={busy !== null}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={reject} disabled={!reason.trim() || busy !== null}>
              {busy === 'reject' ? 'Rejecting…' : 'Reject request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  )
}

export function ApprovalsPage(_: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad(getApprovals)
  // Requests this person raised are on My Requests; here, what others asked for, and their own only
  // while they, as a nominated Business Owner, can still approve their nomination.
  const pending = (data?.pending ?? []).filter((p) => !p.isOwnRequest || p.canDecide || p.canSelfApprove)
  const { user } = useCurrentUser()
  const recent = data?.recent ?? []
  const mine = pending.filter((p) => p.canDecide).length

  return (
    <GovernancePage
      title="Approvals"
      description="Requests waiting for a decision: new workspaces, access, enrolment, ownership changes and guest access. Rejecting needs a reason."
      actions={<RefreshButton onClick={reload} loading={loading} />}
      error={error}
      testId="approvals-page"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Figure label="Awaiting approval" value={data ? pending.length : null} tone="governance" />
        <Figure
          label="You can decide"
          value={data ? mine : null}
          tip={independentApprovalText('Business Owners')}
        />
        <Figure
          label="With blocking findings"
          value={data ? pending.filter((p) => p.blockingCount > 0).length : null}
          tone="danger"
          tip="Requests where a policy rule failed. Read the findings before approving."
        />
      </div>

      {loading && !data && <LoadingRows rows={3} />}
      {data && pending.length === 0 && <EmptyNote>Nothing is waiting for approval.</EmptyNote>}
      {pending.map((item) => (
        <ApprovalCard key={item.id} item={item} onDone={reload} />
      ))}

      <AccessApprovals />

      <EnrolmentRequests scope="approvals" onChange={reload} />

      <WorkspaceChangeApprovals />

      <GuestRequestApprovals onChange={reload} />

      <SponsorChangeApprovals onChange={reload} />

      <FailedWorkspaceRequests onChange={reload} exceptBy={user?.upn ?? null} />

      {recent.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Recent decisions">
          <h2 className="text-base font-semibold text-foreground">Recent decisions</h2>
          <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead className="hidden md:table-cell">Decided by</TableHead>
                  <TableHead className="hidden md:table-cell">Requested by</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="max-w-xs">
                      <span className="block truncate font-medium">{r.workspaceName || r.displayName}</span>
                      <span className="block truncate text-xs text-muted-foreground">{r.workspaceType}</span>
                    </TableCell>
                    <TableCell>
                      {r.comment ? (
                        <WithTip tip={r.comment}>
                          <StatusIndicator tone={statusTone[r.status] ?? 'neutral'}>{r.status}</StatusIndicator>
                        </WithTip>
                      ) : (
                        <StatusIndicator tone={statusTone[r.status] ?? 'neutral'}>{r.status}</StatusIndicator>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <WithTip tip={r.approver ?? '—'}>{shortUpn(r.approver)}</WithTip>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <WithTip tip={r.requestedBy ?? '—'}>{shortUpn(r.requestedBy)}</WithTip>
                    </TableCell>
                    <TableCell className="tabular-nums">{formatWhen(r.updatedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}
    </GovernancePage>
  )
}
