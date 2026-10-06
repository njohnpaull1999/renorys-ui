'use client'

import type { ApiWorkspace } from '@/lib/api/types'
import { Skeleton } from '@/components/ui/skeleton'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'

/**
 * Workspaces whose Microsoft 365 group (or site) was deleted, found by the
 * service's tenant sync. Polaris keeps them, with their history; a group
 * restored in the Microsoft 365 admin centre comes back on the next sync.
 */

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

function restoreText(w: ApiWorkspace, now: number) {
  if (!w.restorableUntil) return 'Not restorable'
  const until = new Date(w.restorableUntil).getTime()
  if (until < now) return 'Restore window passed'
  return `Until ${formatDate(w.restorableUntil)}`
}

export const isDeleted = (w: ApiWorkspace) => w.status === 'Deleted'

export function DeletedWorkspacesList({ workspaces, loading }: { workspaces: ApiWorkspace[]; loading: boolean }) {
  const openWorkspace = useOpenWorkspace()
  const deleted = workspaces.filter(isDeleted)
  const now = Date.now()

  if (loading) return <Skeleton className="h-24 w-full" />
  if (deleted.length === 0) {
    return (
      <p className="rounded-xl border border-border/70 bg-card px-5 py-8 text-center text-sm text-muted-foreground">
        No workspaces have been deleted in Microsoft 365.
      </p>
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border/70 bg-card" data-testid="deleted-workspaces">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">Workspace</th>
            <th className="hidden px-3 py-2 font-medium md:table-cell">Type</th>
            <th className="hidden px-3 py-2 font-medium lg:table-cell">Owner</th>
            <th className="px-3 py-2 font-medium">Deleted</th>
            <th className="px-3 py-2 font-medium">Can be restored</th>
            <th className="hidden px-4 py-2 font-medium xl:table-cell">Last checked</th>
          </tr>
        </thead>
        <tbody>
          {deleted.map((w) => (
            <tr key={w.id} className="border-t border-border/70">
              <td className="px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => openWorkspace(w.id)}
                  className="font-medium text-foreground hover:text-primary hover:underline"
                >
                  {w.displayName}
                </button>
                {w.siteUrl && <div className="truncate text-xs text-muted-foreground line-through">{w.siteUrl}</div>}
              </td>
              <td className="hidden px-3 py-2.5 md:table-cell">{w.type}</td>
              <td className="hidden px-3 py-2.5 lg:table-cell">{w.owners[0] ?? '—'}</td>
              <td className="px-3 py-2.5 tabular-nums">{formatDate(w.deletedAt)}</td>
              <td className="px-3 py-2.5">{restoreText(w, now)}</td>
              <td className="hidden px-4 py-2.5 tabular-nums xl:table-cell">{formatDate(w.lastSyncedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export const DELETED_EXPLAINER =
  'PolarisX checks every workspace against Microsoft 365 every 10 minutes. A workspace whose Microsoft 365 group ' +
  'or site was deleted is kept here with its history. A deleted group can be restored, with its site and Team, ' +
  'from the Microsoft 365 admin centre (Groups → Deleted groups) for 30 days; PolarisX picks it up on the next check.'
