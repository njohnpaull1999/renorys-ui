'use client'

/**
 * My Requests (both themes; formerly "My Requests & Approvals"): everything the person has asked for
 * and everything waiting on their decision, across the modules they're
 * entitled to, in one status vocabulary. Each row opens the module's own page,
 * where the decision is made through that module's checks.
 */

import { MyWorkspaceChanges } from '@/components/shared/renspace/workspace-changes'
import { EnrolmentRequests } from '@/components/shared/renspace/enrolment-requests'
import { useState } from 'react'
import { ArrowRight } from 'lucide-react'

import { getMyApprovals, getMyRequests, type WorkItem, type WorkStatus } from '@/lib/api/my-work'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusIndicator, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { FailedWorkspaceRequests } from '@/components/shared/workspace/failed-requests'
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
  Failed: 'danger',
  Rejected: 'danger',
  Cancelled: 'neutral',
  Expired: 'neutral',
}

const moduleName: Record<WorkItem['module'], string> = {
  workspace: 'RenSpace',
  environments: 'Environments',
  migration: 'Migration',
}

/** What the request is waiting for, in words (never the status colour alone). */
function pendingAction(i: WorkItem, approvals: boolean): string {
  if (approvals) return i.canDecide ? 'Your decision' : 'Nothing from you'
  switch (i.status) {
    case 'Draft': return 'Not submitted yet'
    case 'Awaiting Approval': return 'Waiting for a decision'
    case 'More Information Requested': return 'Your answer is needed'
    case 'Blocked': return 'Open it to see what is blocking'
    case 'Approved':
    case 'Provisioning': return 'Being set up'
    case 'Failed': return 'Open it to retry or close'
    case 'Completed': return 'None: applied'
    case 'Rejected': return 'None: rejected'
    case 'Cancelled': return 'None: cancelled'
    default: return 'None'
  }
}

function WorkTable({ items, navigate, approvals }: { items: WorkItem[]; navigate: Navigate; approvals: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Request</TableHead>
            <TableHead className="hidden sm:table-cell">Service</TableHead>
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
            <TableRow key={`${i.type}:${i.id}`}>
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
              <TableCell className="hidden sm:table-cell">{moduleName[i.module] ?? i.module}</TableCell>
              <TableCell className="hidden tabular-nums xl:table-cell">{formatWhen(i.createdAt, false)}</TableCell>
              <TableCell>
                {i.moduleStatus !== i.status ? (
                  <WithTip tip={`${moduleName[i.module]}: ${i.moduleStatus}`}>
                    <StatusIndicator tone={tone[i.status] ?? 'neutral'}>{i.status}</StatusIndicator>
                  </WithTip>
                ) : (
                  <StatusIndicator tone={tone[i.status] ?? 'neutral'}>{i.status}</StatusIndicator>
                )}
              </TableCell>
              <TableCell className="hidden text-[13px] text-muted-foreground lg:table-cell" data-testid="pending-action">
                {pendingAction(i, approvals)}
              </TableCell>
              {approvals && <TableCell className="hidden md:table-cell">{shortUpn(i.requester)}</TableCell>}
              <TableCell className="hidden tabular-nums md:table-cell">{formatWhen(i.updatedAt)}</TableCell>
              <TableCell className="text-right">
                <Button size="sm" variant={approvals ? 'default' : 'outline'} onClick={() => navigate(i.view)}>
                  {approvals ? 'Decide' : 'Open'} <ArrowRight className="size-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function MyRequestsPage({ navigate }: { navigate: Navigate }) {
  const requests = useLoad(getMyRequests)
  const approvals = useLoad(getMyApprovals)
  const [tab, setTab] = useState<'requests' | 'approvals'>('requests')
  const reload = () => {
    requests.reload()
    approvals.reload()
  }
  const mine = requests.data?.items ?? []
  const waiting = approvals.data?.items ?? []
  const current = tab === 'requests' ? requests : approvals

  return (
    <GovernancePage
      title="My Requests"
      description="What you’ve asked for and where each request stands, with anything waiting on your decision."
      actions={<RefreshButton onClick={reload} loading={requests.loading || approvals.loading} />}
      error={requests.error ?? approvals.error}
      testId="my-requests-page"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Figure label="Open requests" value={requests.data ? requests.data.open : null} />
        <Figure label="Waiting on you" value={approvals.data ? approvals.data.count : null} tone="governance" />
        <Figure
          label="Failed"
          value={requests.data ? mine.filter((i) => i.status === 'Failed').length : null}
          tone="danger"
          tip="Approved, but the change couldn’t be made or verified. Open it to see why."
        />
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as 'requests' | 'approvals')}>
        <TabsList>
          <TabsTrigger value="requests">My requests</TabsTrigger>
          <TabsTrigger value="approvals">My approvals{approvals.data ? ` (${approvals.data.count})` : ''}</TabsTrigger>
        </TabsList>
      </Tabs>
      {current.loading && !current.data && <LoadingRows rows={3} />}
      {tab === 'requests' && requests.data && mine.length === 0 && <EmptyNote>You haven’t requested anything yet.</EmptyNote>}
      {tab === 'approvals' && approvals.data && waiting.length === 0 && <EmptyNote>Nothing is waiting on your decision.</EmptyNote>}
      {tab === 'requests' && mine.length > 0 && <WorkTable items={mine} navigate={navigate} approvals={false} />}
      {tab === 'requests' && <EnrolmentRequests scope="mine" onChange={reload} />}
      {tab === 'requests' && <MyWorkspaceChanges onChange={reload} />}
      {tab === 'requests' && <FailedWorkspaceRequests onChange={reload} />}
      {tab === 'approvals' && waiting.length > 0 && <WorkTable items={waiting} navigate={navigate} approvals />}
    </GovernancePage>
  )
}
