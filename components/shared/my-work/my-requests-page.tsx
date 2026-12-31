'use client'

/**
 * My Requests (both themes; the first tab of My Tasks): everything the person has asked for, across
 * the modules they're entitled to, in one status vocabulary, each request once, in a section per type
 * (Workspace, Migration, Environment). Each row opens the request's details, read from its own
 * record; decisions are made through that module's checks.
 */

import { useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'

import { useWorkChanged } from '@/lib/work-changed'

import { getMyRequests, type WorkItem, type WorkStatus } from '@/lib/api/my-work'
import { forgetCounters } from '@/hooks/use-counters'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusIndicator, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { TASK_TYPES, TaskTypeHeader, taskTypeName } from '@/components/shared/my-work/task-type'
import { RequestDetails } from '@/components/shared/my-work/request-details'
import {
  EmptyNote,
  Figure,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  WithTip,
  formatWhen,
  shortUpn,
  useLoad,
} from '@/components/shared/governance/kit-page'

const tone: Record<WorkStatus, Tone> = {
  Draft: 'neutral',
  Blocked: 'danger',
  'Awaiting Approval': 'warning',
  'More Information Requested': 'warning',
  Approved: 'info',
  Provisioning: 'info',
  Completed: 'success',
  'Completed with exceptions': 'warning',
  Failed: 'danger',
  Rejected: 'danger',
  Cancelled: 'neutral',
  Expired: 'neutral',
}

/** What the request is waiting for, in words (never the status colour alone). */
function pendingAction(i: WorkItem, approvals: boolean): string {
  if (approvals) return i.canDecide ? 'Your decision' : 'Nothing from you'
  const waiting = i.waitingFor?.length ? `Waiting for ${i.waitingFor.map(shortUpn).join(', ')}` : null
  switch (i.status) {
    case 'Draft': return 'Not submitted yet'
    case 'Awaiting Approval': return waiting ?? 'Waiting for a decision'
    case 'More Information Requested': return 'Your answer is needed'
    case 'Blocked': return 'Open it to see what is blocking'
    case 'Approved':
    case 'Provisioning': return 'Being set up'
    case 'Failed': return 'Open it to retry or close'
    case 'Completed': return 'None: applied'
    case 'Completed with exceptions': return i.open ? 'Invitation not sent: open it for the reason' : 'None: applied'
    case 'Rejected': return 'None: rejected'
    case 'Cancelled': return 'None: cancelled'
    default: return 'None'
  }
}

function WorkTable({ items, onOpen, approvals }: { items: WorkItem[]; onOpen: (i: WorkItem) => void; approvals: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Request</TableHead>
            <TableHead className="hidden xl:table-cell">Submitted</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="hidden lg:table-cell">Pending action</TableHead>
            {approvals && <TableHead className="hidden md:table-cell">Requested by</TableHead>}
            <TableHead className="hidden md:table-cell">Updated</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">Open</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((i) => (
            <TableRow key={`${i.type}:${i.id}`} data-testid="my-request-row" data-family={i.family}>
              <TableCell>
                {/* The width is on the text itself: a table cell grows with its content, so a long
                    title, reason or error would otherwise run into the next column. Full text on hover. */}
                <span className="block max-w-[16rem] truncate font-medium lg:max-w-sm" title={i.title}>{i.title}</span>
                <span className="block max-w-[16rem] truncate text-xs text-muted-foreground lg:max-w-sm"
                      title={i.detail ? `${i.type} · ${i.detail}` : i.type}>
                  {i.type}
                  {i.detail ? ` · ${i.detail}` : ''}
                </span>
              </TableCell>
              <TableCell className="hidden tabular-nums xl:table-cell">{formatWhen(i.createdAt, false)}</TableCell>
              <TableCell>
                {i.moduleStatus !== i.status ? (
                  <WithTip tip={`${taskTypeName[i.module]}: ${i.moduleStatus}`}>
                    <StatusIndicator tone={tone[i.status] ?? 'neutral'}>{i.status}</StatusIndicator>
                  </WithTip>
                ) : (
                  <StatusIndicator tone={tone[i.status] ?? 'neutral'}>{i.status}</StatusIndicator>
                )}
                {i.stage && i.stage !== i.status && (
                  <span className="mt-0.5 block text-xs text-muted-foreground" data-testid="request-stage">{i.stage}</span>
                )}
              </TableCell>
              <TableCell className="hidden text-[13px] text-muted-foreground lg:table-cell" data-testid="pending-action">
                {pendingAction(i, approvals)}
              </TableCell>
              {approvals && <TableCell className="hidden md:table-cell">{shortUpn(i.requester)}</TableCell>}
              <TableCell className="hidden tabular-nums md:table-cell">{formatWhen(i.updatedAt)}</TableCell>
              <TableCell className="text-right">
                <Button size="sm" variant="outline" onClick={() => onOpen(i)}>
                  Open <ArrowRight className="size-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/**
 * My Requests: everything the person asked for, each request once, by type. Opening a request
 * shows its details (who can decide, the stage, the history) and the actions the person may take:
 * answer, cancel, retry. What waits on their decision is the Approvals tab of My Tasks, not here.
 */
export function MyRequestsPage({ navigate, item = null, onMissing }: {
  navigate: Navigate
  /** Opened from a notification: this request's details open once the list is read. */
  item?: string | null
  /** The linked request isn't one this person raised. */
  onMissing?: () => void
}) {
  const requests = useLoad(getMyRequests)
  // An approver decided one of them (the bell's poll): its status changes without a manual refresh.
  useWorkChanged(requests.reload)
  const [opened, setOpened] = useState<WorkItem | null>(null)
  const mine = requests.data?.items ?? []
  // One section per type the person has requests of: Workspace, Migration, Environment.
  const groups = TASK_TYPES.map((type) => {
    const items = mine.filter((i) => i.module === type)
    return { type, items, open: items.filter((i) => i.open), closed: items.filter((i) => !i.open) }
  }).filter((g) => g.items.length > 0)
  const shown = useRef<string | null>(null)
  useEffect(() => {
    if (!item || !requests.data || shown.current === item) return
    shown.current = item
    const found = requests.data.items.find((i) => i.id === item)
    if (found) setOpened(found)
    else onMissing?.()
  }, [item, requests.data, onMissing])
  const changed = () => {
    requests.reload()
    forgetCounters()
  }

  return (
    <GovernancePage
      title="My Requests"
      description="What you’ve asked for and where each request stands. Open a request for its details and what happens next."
      actions={<RefreshButton onClick={requests.reload} loading={requests.loading} />}
      error={requests.error}
      testId="my-requests-page"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Figure label="Open requests" value={requests.data ? requests.data.open : null} />
        <Figure
          label="Failed"
          value={requests.data ? mine.filter((i) => i.status === 'Failed').length : null}
          tone="danger"
          tip="Approved, but the change couldn’t be made or verified. Open it to see why and to retry."
        />
      </div>
      {requests.loading && !requests.data && <LoadingRows rows={3} />}
      {requests.data && mine.length === 0 && <EmptyNote>You haven’t requested anything yet.</EmptyNote>}
      {/* By type; in each, open first, then completed: headings on one page, not tabs inside My Tasks' tab (UAT, 19 Dec). */}
      {groups.map(({ type, items, open, closed }) => (
        <section key={type} className="flex flex-col gap-3" data-testid={`my-requests-${type}`} aria-label={`${taskTypeName[type]} requests`}>
          <TaskTypeHeader type={type} count={items.length} />
          <div className="flex flex-col gap-2" data-testid="my-requests-open">
            <h3 className="text-sm font-medium text-foreground">Open · {open.length}</h3>
            {open.length > 0 ? (
              <WorkTable items={open} onOpen={setOpened} approvals={false} />
            ) : (
              <p className="text-sm text-muted-foreground">Nothing is open.</p>
            )}
          </div>
          {closed.length > 0 && (
            <div className="flex flex-col gap-2" data-testid="my-requests-completed">
              <h3 className="text-sm font-medium text-foreground">
                Completed · {closed.length}{' '}
                <span className="font-normal text-muted-foreground">(done, rejected, cancelled or expired)</span>
              </h3>
              <WorkTable items={closed} onOpen={setOpened} approvals={false} />
            </div>
          )}
        </section>
      ))}
      <RequestDetails
        item={opened}
        decide={false}
        nextAction={opened ? pendingAction(opened, false) : ''}
        tone={opened ? tone[opened.status] ?? 'neutral' : 'neutral'}
        navigate={navigate}
        onClose={() => setOpened(null)}
        onChanged={changed}
      />
    </GovernancePage>
  )
}
