'use client'

/**
 * Approvals: everything waiting for this person's decision in one list at the top, each labelled
 * with its request category (workspace creation, access, enrolment, Business Owner changes, guest
 * access, guest users, guest sponsors), with each category's own card and actions; the counters
 * count the same list. Completed decisions follow in one table. Approving a workspace request
 * starts provisioning; Reject needs a reason, which the requester sees. Independent
 * approval is enforced by the service: a requester who is a nominated Business Owner
 * may record their own approval, but one of the other nominees must approve before
 * anything is created. A Service Administrator may approve by override where the
 * setting allows it (justification required). Mirrored here so buttons explain themselves.
 */

import { ChangeCard } from '@/components/shared/renspace/workspace-changes'
import { useCurrentUser } from '@/hooks/use-current-user'
import { useShowItem } from '@/hooks/use-show-item'
import { EnrolmentCard } from '@/components/shared/renspace/enrolment-requests'
import { GuestRequestCard } from '@/components/shared/lifecycle/guest-request-card'
import { TermsNotAccepted, useTermsGate } from '@/components/shared/terms/terms-acceptance'
import { SponsorChangeCard } from '@/components/shared/lifecycle/sponsor-change-card'
import { useCallback, useEffect, useState } from 'react'
import { Check, RotateCcw, ShieldAlert, X } from 'lucide-react'

import { useWorkChanged } from '@/lib/work-changed'
import { forgetCounters } from '@/hooks/use-counters'
import { listAccessApprovals, retryAccessRequest, type AccessRequest } from '@/lib/api/access-requests'
import { listEnrolments, type EnrolmentItem } from '@/lib/api/my-workspaces'
import { getWorkspaceChangeApprovals, type WorkspaceChange } from '@/lib/api/renspace'
import {
  getGuestRequestApprovals,
  getSponsorChangeApprovals,
  type GuestRequest,
  type SponsorChange,
} from '@/lib/api/lifecycle'

import { approveRequest, overrideRequest, rejectRequest } from '@/lib/api/client'
import {
  OutstandingApprovals,
  OverrideApproval,
  independentApprovalText,
  stageDecisionText,
  ApprovalProgressPanel,
} from '@/components/shared/approvals/approval-rules'
import { getApprovals, type Approval, type ApprovalProgress } from '@/lib/api/governance'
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
import { AccessApprovalCard, accessTone } from '@/components/shared/access/find-access'
import { StandInCard } from '@/components/shared/access/stand-in-card'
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
  const { withTerms, termsDialog } = useTermsGate()

  const approve = async () => {
    setBusy('approve')
    setError(null)
    const stage = item.approvalStages.find((s) => s.current && !s.decision)
    try {
      await withTerms((terms) => approveRequest(item.id, terms), {
        context: {
          workspaceName: item.workspaceName || item.displayName,
          classification: item.sensitivity,
          role: stage?.label || 'Business Owner',
          meta: `Workspace: ${item.workspaceName || item.displayName}`,
        },
        onReject: () => setRejecting(true),
      })
      onDone()
    } catch (cause) {
      if (cause instanceof TermsNotAccepted) return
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
      {termsDialog}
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

      {item.approvalProgress ? (
        <ApprovalProgressPanel progress={item.approvalProgress} />
      ) : item.approvalStages.length > 0 && (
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

/** The request categories shown on Approvals, in words the requester and approver both use. */
const CATEGORY = {
  workspace: 'Workspace Creation',
  access: 'Workspace Access',
  enrolment: 'Workspace Enrolment',
  owner: 'Business Owner Change',
  guestAccess: 'Workspace Guest Access',
  permission: 'Workspace Permission Change',
  guestRequest: 'Guest User Creation',
  sponsor: 'Guest Sponsor Change',
} as const

type Category = (typeof CATEGORY)[keyof typeof CATEGORY]

function changeCategory(c: WorkspaceChange): Category {
  if (c.kind.startsWith('owner-')) return CATEGORY.owner
  if (c.kind.startsWith('guest-')) return CATEGORY.guestAccess
  return CATEGORY.permission
}

/** Every source Approvals reads, read together; one failing never empties the others. */
interface ApprovalSources {
  workspace: { pending: Approval[]; recent: Approval[] } | null
  access: { pending: AccessRequest[]; recent: AccessRequest[] } | null
  enrolments: EnrolmentItem[] | null
  changes: WorkspaceChange[] | null
  guestRequests: GuestRequest[] | null
  sponsorChanges: SponsorChange[] | null
  unread: string[]
}

async function loadApprovals(signal: AbortSignal): Promise<ApprovalSources> {
  const [workspace, access, enrolments, changes, guestRequests, sponsorChanges] = await Promise.allSettled([
    getApprovals(signal),
    listAccessApprovals(signal),
    listEnrolments(signal),
    getWorkspaceChangeApprovals(signal).then((r) => r.items),
    getGuestRequestApprovals(signal).then((r) => r.items),
    getSponsorChangeApprovals(signal).then((r) => r.items),
  ])
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  const unread: string[] = []
  const value = <T,>(r: PromiseSettledResult<T>, label: string): T | null => {
    if (r.status === 'fulfilled') return r.value
    unread.push(label)
    return null
  }
  return {
    workspace: value(workspace, 'workspace requests'),
    access: value(access, 'access requests'),
    enrolments: value(enrolments, 'enrolment requests'),
    changes: value(changes, 'ownership and guest access requests'),
    guestRequests: value(guestRequests, 'guest user requests'),
    sponsorChanges: value(sponsorChanges, 'guest sponsor changes'),
    unread,
  }
}

interface PendingEntry {
  key: string
  category: Category
  createdAt: string
  canDecide: boolean
  blocking: boolean
  /** Nominee approvals: the stage and who it is waiting for. */
  progress?: ApprovalProgress | null
  node: React.ReactNode
}

interface CompletedEntry {
  key: string
  category: Category
  name: string
  detail?: string
  status: string
  tone: Tone
  decidedBy: string | null
  requestedBy: string | null
  at: string
  comment?: string | null
  action?: React.ReactNode
}

/** The record's own id, from an entry's `<category>:<id>` key. */
const itemOf = (key: string) => key.slice(key.indexOf(':') + 1)

const ENROLMENT_RECENT_MS = 30 * 86_400_000

export function ApprovalsPage({ item: linked = null, onMissing }: {
  navigate: Navigate
  /** Opened from a notification: this request is brought into view. */
  item?: string | null
  /** The linked request isn't among those waiting for, or decided by, this person. */
  onMissing?: () => void
}) {
  const { data, error, loading, reload } = useLoad(loadApprovals)
  // Another approver decided, or a request arrived (the bell's poll): the list reads itself again, so a
  // decided item leaves it without a manual refresh. Cards still open keep what was typed in them.
  useWorkChanged(reload)
  // The badges (Approvals tab, My Tasks, sidebar) are read with the list whenever the list is read on
  // request: opening Approvals and its Refresh button. They used to be read once per page load and on a
  // change signal only, so a list read fresh could sit beside badges from before a request arrived
  // (UAT, 22 Dec 2026: Approvals list 1, Approvals tab 0, My Tasks 4). Same rule, one request, no timer.
  useEffect(() => forgetCounters(), [])
  const refresh = useCallback(() => {
    reload()
    forgetCounters()
  }, [reload])
  useShowItem(linked, data !== null, onMissing)
  const { user } = useCurrentUser()
  const [retryError, setRetryError] = useState<string | null>(null)

  const retryAccess = async (r: AccessRequest) => {
    setRetryError(null)
    try {
      const out = await retryAccessRequest(r.id)
      if (out.status === 'Failed') setRetryError(out.lastError ?? 'The retry failed.')
      reload()
    } catch (cause) {
      setRetryError(errorText(cause, 'That didn’t work. Try again.'))
    }
  }

  // One list of everything waiting, whatever its category. Requests this person raised are on My
  // Requests; here, what others asked for, and their own only while they can approve their nomination.
  const pending: PendingEntry[] = []
  const completed: CompletedEntry[] = []
  if (data) {
    for (const item of data.workspace?.pending ?? []) {
      if (item.isOwnRequest && !item.canDecide && !item.canSelfApprove) continue
      pending.push({ key: `workspace:${item.id}`, category: CATEGORY.workspace, createdAt: item.createdAt,
        canDecide: item.canDecide || !!item.canSelfApprove, blocking: item.blockingCount > 0,
        progress: item.approvalProgress, node: <ApprovalCard item={item} onDone={reload} /> })
    }
    for (const item of data.access?.pending ?? []) {
      pending.push({ key: `access:${item.id}`, category: CATEGORY.access, createdAt: item.createdAt,
        canDecide: item.canDecide, blocking: false, node: <AccessApprovalCard item={item} onDone={reload} /> })
    }
    for (const item of data.enrolments ?? []) {
      if (item.isOwnRequest) continue
      if (item.status === 'Pending') {
        pending.push({ key: `enrolment:${item.id}`, category: CATEGORY.enrolment, createdAt: item.createdAt,
          canDecide: item.canDecide, blocking: false, node: <EnrolmentCard item={item} onDone={reload} /> })
      } else if (Date.now() - Date.parse(item.decidedAt ?? item.createdAt) < ENROLMENT_RECENT_MS) {
        completed.push({ key: `enrolment:${item.id}`, category: CATEGORY.enrolment, name: item.siteName,
          status: item.status, tone: item.status === 'Approved' ? 'success' : 'danger', decidedBy: item.decidedBy,
          requestedBy: item.requestedBy, at: item.decidedAt ?? item.createdAt, comment: item.comment })
      }
    }
    for (const item of data.changes ?? []) {
      pending.push({ key: `change:${item.id}`, category: changeCategory(item), createdAt: item.createdAt,
        canDecide: item.canDecide, blocking: false, progress: item.approvalProgress, node: <ChangeCard item={item} onDone={reload} /> })
    }
    for (const item of data.guestRequests ?? []) {
      pending.push({ key: `guest-request:${item.id}`, category: CATEGORY.guestRequest, createdAt: item.createdAt,
        canDecide: item.canDecide || !!item.canSelfApprove, blocking: false, progress: item.approvalProgress,
        node: (
          <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" data-testid="guest-request-approval">
            <h3 className="text-sm font-semibold text-foreground">
              {item.count} new guest{item.count === 1 ? '' : 's'} · asked by {shortUpn(item.requester)}
            </h3>
            <GuestRequestCard id={item.id} onDone={reload} />
          </div>
        ) })
    }
    for (const item of data.sponsorChanges ?? []) {
      pending.push({ key: `sponsor-change:${item.id}`, category: CATEGORY.sponsor, createdAt: item.createdAt,
        canDecide: item.canDecide, blocking: false, progress: item.approvalProgress,
        node: (
          <div className="flex flex-col gap-2 rounded-lg border border-border/70 bg-card p-4" data-testid="sponsor-change-approval">
            <SponsorChangeCard id={item.id} initial={item} onDone={reload} />
          </div>
        ) })
    }
    pending.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))

    for (const r of data.workspace?.recent ?? []) {
      completed.push({ key: `workspace:${r.id}`, category: CATEGORY.workspace, name: r.workspaceName || r.displayName,
        detail: r.workspaceType, status: r.status, tone: statusTone[r.status] ?? 'neutral', decidedBy: r.approver,
        requestedBy: r.requestedBy, at: r.updatedAt, comment: r.comment })
    }
    for (const r of data.access?.recent ?? []) {
      completed.push({ key: `access:${r.id}`, category: CATEGORY.access, name: r.siteName,
        detail: (r.grantedOption ?? r.requestedOption).label, status: r.status, tone: accessTone[r.status] ?? 'neutral',
        decidedBy: null, requestedBy: r.requester, at: r.updatedAt, comment: r.lastError,
        action: r.canRetry ? (
          <Button size="sm" variant="outline" onClick={() => retryAccess(r)}>
            <RotateCcw className="size-4" /> Retry
          </Button>
        ) : undefined })
    }
    completed.sort((a, b) => (b.at || '').localeCompare(a.at || ''))
  }
  const mine = pending.filter((p) => p.canDecide).length

  return (
    <GovernancePage
      title="Approvals"
      description="Everything waiting for your decision, in one list: workspace creation, access, enrolment, Business Owner changes, guest users and guest sponsors. Rejecting needs a reason."
      actions={<RefreshButton onClick={refresh} loading={loading} />}
      error={error}
      testId="approvals-page"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Figure label="Awaiting approval" value={data ? pending.length : null} tone="governance" testId="approvals-awaiting" />
        <Figure
          label="You can decide"
          value={data ? mine : null}
          tip={independentApprovalText('Business Owners')}
          testId="approvals-can-decide"
        />
        <Figure
          label="With blocking findings"
          value={data ? pending.filter((p) => p.blocking).length : null}
          tone="danger"
          tip="Workspace requests where a policy rule failed. Read the findings before approving."
        />
      </div>

      {data && data.unread.length > 0 && (
        <ActionError message={`Couldn't read ${data.unread.join(', ')}. The rest is shown; refresh to try again.`} />
      )}
      <ActionError message={retryError} />

      <StandInCard onChange={refresh} />

      <section className="flex flex-col gap-3" aria-label="Pending approvals" data-testid="pending-approvals">
        <h2 className="text-base font-semibold text-foreground">Pending approvals{data ? ` (${pending.length})` : ''}</h2>
        {loading && !data && <LoadingRows rows={3} />}
        {data && pending.length === 0 && <EmptyNote>Nothing is waiting for your approval.</EmptyNote>}
        {pending.map((entry) => (
          <div key={entry.key} className="flex flex-col gap-1.5" data-item={itemOf(entry.key)} data-testid="pending-approval" data-category={entry.category}>
            <span className="flex items-center gap-2">
              <span data-testid="approval-category"><ToneBadge tone="info">{entry.category}</ToneBadge></span>
              <span className="text-xs text-muted-foreground">Submitted {formatWhen(entry.createdAt)}</span>
              <ApprovalProgressPanel progress={entry.progress} compact testId="pending-approval-stage" />
            </span>
            {entry.node}
          </div>
        ))}
      </section>

      <FailedWorkspaceRequests onChange={reload} exceptBy={user?.upn ?? null} />

      {completed.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Completed approvals" data-testid="completed-approvals">
          <h2 className="text-base font-semibold text-foreground">Completed approvals</h2>
          <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead className="hidden sm:table-cell">Category</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead className="hidden md:table-cell">Decided by</TableHead>
                  <TableHead className="hidden md:table-cell">Requested by</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {completed.map((r) => (
                  <TableRow key={r.key} data-item={itemOf(r.key)} data-testid="completed-approval">
                    <TableCell className="max-w-xs">
                      <span className="block truncate font-medium" title={r.name}>{r.name}</span>
                      {r.detail && <span className="block truncate text-xs text-muted-foreground" title={r.detail}>{r.detail}</span>}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-xs text-muted-foreground">{r.category}</TableCell>
                    <TableCell>
                      {r.comment ? (
                        <WithTip tip={r.comment}>
                          <StatusIndicator tone={r.tone}>{r.status}</StatusIndicator>
                        </WithTip>
                      ) : (
                        <StatusIndicator tone={r.tone}>{r.status}</StatusIndicator>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <WithTip tip={r.decidedBy ?? '—'}>{r.decidedBy ? shortUpn(r.decidedBy) : '—'}</WithTip>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <WithTip tip={r.requestedBy ?? '—'}>{shortUpn(r.requestedBy)}</WithTip>
                    </TableCell>
                    <TableCell className="tabular-nums">{formatWhen(r.at)}</TableCell>
                    <TableCell className="text-right">{r.action}</TableCell>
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
