'use client'

/**
 * One request, opened from My Tasks (both themes): everything about it in one place.
 *
 * The summary (type, workspace, requester, submitted, status, next action) is the row the list
 * already has. The rest is read when the request is opened, from that request's own record through
 * the endpoint its own page uses: who may decide it or the role required, the approval stage, the
 * history, and the actions this person may take. Enrolment and ownership or guest requests show the
 * same card, with the same buttons and checks, as before; nothing here decides anything itself.
 * Nothing is loaded for a request that is never opened.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'

import { getRequest } from '@/lib/api/client'
import type { ProvisioningRequest } from '@/lib/api/types'
import { getAccessRequest, type AccessRequest } from '@/lib/api/access-requests'
import { AUTO_APPROVED, getApprovals, type Approval } from '@/lib/api/governance'
import { listEnrolments, listMyEnrolments, type EnrolmentItem } from '@/lib/api/my-workspaces'
import { getMyWorkspaceChanges, getWorkspaceChangeApprovals, type WorkspaceChange } from '@/lib/api/renspace'
import type { WorkItem } from '@/lib/api/my-work'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StatusIndicator, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { ActionError, LoadingRows, formatWhen, shortUpn } from '@/components/shared/governance/kit-page'
import { EnrolmentCard } from '@/components/shared/renspace/enrolment-requests'
import { ChangeCard } from '@/components/shared/renspace/workspace-changes'
import { FailedRequestCard } from '@/components/shared/workspace/failed-requests'
import { RequestHistory, approverText } from '@/components/shared/access/find-access'
import { GuestRequestCard } from '@/components/shared/lifecycle/guest-request-card'
import { SponsorChangeCard } from '@/components/shared/lifecycle/sponsor-change-card'
import { ApprovalProgressPanel } from '@/components/shared/approvals/approval-rules'
import type { ApprovalProgress } from '@/lib/api/governance'

const wrap = 'break-words [overflow-wrap:anywhere]'

/** Where each kind of request is acted on, for the "Open …" button. */
const PAGE: Record<string, string> = {
  'find-access': 'Find & Request Access',
  'manage-workspace': 'Manage Workspaces',
  'guest-access': 'Guest Access',
  'guest-users': 'Guest Users',
  'pp-environments': 'My Environments',
  'migration-history': 'Migration History',
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`text-sm text-foreground ${wrap}`}>{children}</dd>
    </div>
  )
}

type Loaded =
  | { family: 'enrolment'; record: EnrolmentItem }
  | { family: 'change'; record: WorkspaceChange }
  | { family: 'access'; record: AccessRequest }
  | { family: 'workspace'; record: ProvisioningRequest; approval: Approval | null }
  | { family: 'guest-request'; id: string }
  | { family: 'sponsor-change'; id: string }
  | { family: 'none' }

async function load(item: WorkItem, decide: boolean, signal: AbortSignal): Promise<Loaded> {
  switch (item.family) {
    case 'enrolment': {
      const rows = await (decide ? listEnrolments(signal) : listMyEnrolments(signal))
      const record = rows.find((r) => r.id === item.id)
      return record ? { family: 'enrolment', record } : { family: 'none' }
    }
    case 'change': {
      const rows = (await (decide ? getWorkspaceChangeApprovals(signal) : getMyWorkspaceChanges(signal))).items
      const record = rows.find((r) => r.id === item.id)
      return record ? { family: 'change', record } : { family: 'none' }
    }
    case 'access':
      return { family: 'access', record: await getAccessRequest(item.id, signal) }
    case 'guest-request':
      // The card reads the request itself (it needs the decision state, not only the row).
      return { family: 'guest-request', id: item.id }
    case 'sponsor-change':
      return { family: 'sponsor-change', id: item.id }
    case 'workspace': {
      const [record, approvals] = await Promise.all([getRequest(item.id, signal), getApprovals(signal).catch(() => null)])
      const approval = [...(approvals?.pending ?? []), ...(approvals?.recent ?? [])].find((a) => a.id === item.id) ?? null
      return { family: 'workspace', record, approval }
    }
    default:
      return { family: 'none' }
  }
}

/** A workspace request's approval: who it waits on, each stage, and the steps it has been through. */
function WorkspaceRequestBody({ record, approval, progress, onDone }: {
  record: ProvisioningRequest
  approval: Approval | null
  /** From My Requests or Approvals, when the approvals list doesn't carry the request. */
  progress?: ApprovalProgress | null
  onDone: () => void
}) {
  if (record.status === 'Failed') return <FailedRequestCard request={record} onDone={onDone} />
  const stages = approval?.approvalStages ?? []
  const shown = approval?.approvalProgress ?? progress ?? null
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <Fact label="Who can decide">
          {shown
            ? shown.waitingFor.length ? shown.waitingFor.map(shortUpn).join(', ') : 'No one: the approvals are complete'
            : approval?.waitingOn
            ? shortUpn(approval.waitingOn)
            : record.approver
              ? shortUpn(record.approver)
              : 'The approvers the policy requires for its type and sensitivity'}
        </Fact>
        {approval?.cannotDecideReason && <Fact label="Why not you">{approval.cannotDecideReason}</Fact>}
      </dl>
      {shown ? (
        <ApprovalProgressPanel progress={shown} />
      ) : stages.length > 0 && (
        <ol className="flex flex-col gap-0.5 text-[13px] text-foreground" aria-label="Approval stages">
          {stages.map((s, i) => (
            <li key={`${s.key}-${i}`} className={wrap}>
              {s.label}: {s.decision ? `${s.decidedBy === AUTO_APPROVED ? AUTO_APPROVED : `${s.decision}${s.decidedBy ? ` by ${shortUpn(s.decidedBy)}` : ''}`} · ${formatWhen(s.decidedAt)}` : s.current ? `waiting on ${shortUpn(s.approver)}` : 'not reached yet'}
            </li>
          ))}
        </ol>
      )}
      {record.steps.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer text-primary">History ({record.steps.length})</summary>
          <ol className="mt-1.5 flex flex-col gap-1" aria-label="Request history">
            {record.steps.map((s, i) => (
              <li key={`${s.key ?? i}`} className={wrap}>
                {s.label} · {s.status}
                {s.detail ? ` — ${s.detail}` : ''}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  )
}

/** An access request: who decides, the stage, and every question, answer and reason. */
function AccessRequestBody({ record }: { record: AccessRequest }) {
  const stage = record.stages.find((s) => s.current)
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <Fact label="Access asked for">{record.requestedOption.label}</Fact>
        {record.onBehalf && (
          <Fact label={record.onBehalfOfGuest ? 'Requested for (guest)' : 'Requested for'}>{record.requestedForName || record.requestedFor}</Fact>
        )}
        {record.onBehalf && <Fact label="Requested by">{record.requesterName || record.requester}</Fact>}
        {record.status === 'Awaiting Approval' && stage && <Fact label="Who can decide">{approverText(record)}</Fact>}
        {stage && <Fact label="Approval stage">{stage.label}</Fact>}
        {record.respondBy && record.status === 'Awaiting Approval' && <Fact label="Decision due by">{formatWhen(record.respondBy, false)}</Fact>}
      </dl>
      <blockquote className={`border-l-2 border-border pl-3 text-[13px] text-foreground/90 ${wrap}`}>{record.justification}</blockquote>
      <RequestHistory request={record} />
    </div>
  )
}

export function RequestDetails({
  item,
  decide,
  nextAction,
  tone,
  navigate,
  onClose,
  onChanged,
}: {
  item: WorkItem | null
  /** Opened from Approvals: the record is read from the approver's list. */
  decide: boolean
  nextAction: string
  tone: Tone
  navigate: Navigate
  onClose: () => void
  /** A decision or answer was made: the list is read again. */
  onChanged: () => void
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!item) return
    const controller = new AbortController()
    setLoaded(null)
    setError(null)
    load(item, decide, controller.signal)
      .then((l) => !controller.signal.aborted && setLoaded(l))
      .catch(() => !controller.signal.aborted && setError('The request’s details couldn’t be read just now. Try again shortly.'))
    return () => controller.abort()
  }, [item, decide, tick])

  const changed = () => {
    setTick((t) => t + 1)
    onChanged()
  }

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="request-details">
        {item && (
          <>
            <DialogHeader>
              <DialogTitle className={wrap}>{item.title}</DialogTitle>
              <DialogDescription>{item.type}</DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3" aria-label="Request summary">
              <Fact label="Request type">{item.type}</Fact>
              <Fact label={item.family === 'guest-request' || item.family === 'sponsor-change' ? 'Guest' + (item.family === 'guest-request' ? 's' : '') : 'Workspace'}>{item.title || '—'}</Fact>
              <Fact label="Requester">{shortUpn(item.requester)}</Fact>
              <Fact label="Submitted">{formatWhen(item.createdAt)}</Fact>
              <Fact label="Status">
                <StatusIndicator tone={tone}>{item.status}</StatusIndicator>
              </Fact>
              <Fact label="Next action">{nextAction}</Fact>
            </dl>
            {item.detail && <p className={`text-sm text-muted-foreground ${wrap}`}>{item.detail}</p>}

            <ActionError message={error} />
            {!loaded && !error && item.family && item.family !== 'environment' && item.family !== 'migration' && (
              <LoadingRows rows={2} />
            )}
            {loaded?.family === 'enrolment' && <EnrolmentCard item={loaded.record} onDone={changed} />}
            {loaded?.family === 'change' && <ChangeCard item={loaded.record} onDone={changed} />}
            {loaded?.family === 'access' && <AccessRequestBody record={loaded.record} />}
            {loaded?.family === 'guest-request' && <GuestRequestCard id={loaded.id} onDone={changed} />}
            {loaded?.family === 'sponsor-change' && <SponsorChangeCard id={loaded.id} onDone={changed} />}
            {loaded?.family === 'workspace' && (
              <WorkspaceRequestBody record={loaded.record} approval={loaded.approval} progress={item?.approvalProgress} onDone={changed} />
            )}

            <DialogFooter>
              {PAGE[item.view] && (
                <Button variant="outline" onClick={() => navigate(item.view)}>
                  Open {PAGE[item.view]} <ArrowRight className="size-4" />
                </Button>
              )}
              <Button onClick={onClose}>Close</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
