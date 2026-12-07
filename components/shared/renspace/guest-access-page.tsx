'use client'

/**
 * Guest Access (both themes): the guests who can reach the workspaces the
 * person owns, for an owner to review.
 *
 * Read-only in this release. It shows what RENORYS already holds: each
 * workspace's sharing policy, and the guests in its owners, members and latest
 * permission scan. It never reads the tenant, and a workspace that hasn't been
 * scanned says so instead of claiming it has no guests. Removing a guest, or
 * signing the workspace's access off, happens where it already does: Manage
 * Workspaces and Access Reviews.
 */

import { ShieldAlert } from 'lucide-react'

import { getGuestAccess, type GuestAccessWorkspace } from '@/lib/api/renspace'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { StatusIndicator } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import {
  EmptyNote,
  Figure,
  GovernancePage,
  LoadingRows,
  RefreshButton,
  formatWhen,
  useLoad,
} from '@/components/shared/governance/kit-page'

function GuestSummary({ w }: { w: GuestAccessWorkspace }) {
  if (w.guests.length > 0 && !w.guestsAllowed) {
    return <StatusIndicator tone="danger">{w.guests.length} not allowed by policy</StatusIndicator>
  }
  if (w.guests.length > 0) {
    return <StatusIndicator tone="warning">{w.guests.length === 1 ? '1 guest' : `${w.guests.length} guests`}</StatusIndicator>
  }
  if (!w.scannedAt) return <StatusIndicator tone="neutral">Not checked yet</StatusIndicator>
  return <StatusIndicator tone="success">No guests</StatusIndicator>
}

export function GuestAccessPage({ navigate }: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad(getGuestAccess)
  const openWorkspace = useOpenWorkspace()
  const rows = data?.workspaces ?? []
  const breaches = rows.filter((w) => w.guests.length > 0 && !w.guestsAllowed)

  return (
    <GovernancePage
      title="Guest Access"
      description="People from outside your organisation who can reach the workspaces you own."
      actions={<RefreshButton onClick={reload} loading={loading} />}
      error={error}
      testId="guest-access-page"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Figure label="Workspaces you own" value={data ? data.totals.workspaces : null} />
        <Figure
          label="With guests"
          value={data ? data.totals.withGuests : null}
          hint={data ? `${data.totals.guests} guest${data.totals.guests === 1 ? '' : 's'} in total` : undefined}
          tone={data && data.totals.withGuests > 0 ? 'warning' : undefined}
        />
        <Figure
          label="Not checked yet"
          value={data ? data.totals.notScanned : null}
          tip="Guests are found by a workspace’s permission scan. Open the workspace and run a scan to check it."
        />
      </div>

      {breaches.length > 0 && (
        <Alert variant="destructive" data-testid="guest-access-breach">
          <ShieldAlert />
          <AlertTitle>
            {breaches.length === 1 ? '1 workspace has' : `${breaches.length} workspaces have`} guests its policy doesn’t allow
          </AlertTitle>
          <AlertDescription>
            External sharing is off for {breaches.length === 1 ? 'this workspace' : 'these workspaces'}. Open each one to
            remove the guest, or review it in Policy Violations.
          </AlertDescription>
        </Alert>
      )}

      {loading && !data && <LoadingRows rows={3} />}
      {data && rows.length === 0 && (
        <EmptyNote>You don’t own a workspace, so there is no guest access for you to review.</EmptyNote>
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workspace</TableHead>
                <TableHead className="hidden md:table-cell">Sharing policy</TableHead>
                <TableHead>Guests</TableHead>
                <TableHead className="hidden lg:table-cell">Who and how</TableHead>
                <TableHead className="hidden xl:table-cell">Last checked</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((w) => (
                <TableRow key={w.workspaceId} data-testid="guest-access-row">
                  <TableCell>
                    <span className="block max-w-[16rem] truncate font-medium" title={w.name}>{w.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {w.type} · {w.sensitivity}
                    </span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{w.sharing}</TableCell>
                  <TableCell>
                    <GuestSummary w={w} />
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {w.guests.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <ul className="flex max-w-md flex-col gap-0.5">
                        {w.guests.map((g) => (
                          <li key={g.upn} className="truncate text-xs" title={`${g.name} (${g.upn})`}>
                            <span className="font-medium text-foreground">{g.name}</span>
                            <span className="text-muted-foreground"> · {g.access} · {g.via}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </TableCell>
                  <TableCell className="hidden tabular-nums xl:table-cell">
                    {w.scannedAt ? formatWhen(w.scannedAt) : 'Never'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="outline" onClick={() => openWorkspace(w.workspaceId)}>
                        Open
                      </Button>
                      {w.canReview && w.guests.length > 0 && (
                        <Button size="sm" variant="ghost" className="text-primary" onClick={() => navigate('access-reviews')}>
                          Review access
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </GovernancePage>
  )
}
