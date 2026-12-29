'use client'

import { useMemo, useState } from 'react'
import { Archive, CircleCheck, RotateCcw } from 'lucide-react'

import type { ApiWorkspace } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { WorkspaceArchiveDialog, isArchived, useArchiveMode } from '@/components/shared/workspace-archive'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { SimulatedArchiveNote, SimulatedBadge, formatBytes } from '@/components/shared/archive-demonstration'

/**
 * Archive & Restore's Microsoft 365 *site* pieces, shared by both themes
 * (docs/specs/m365-archive, R1, R3): pick one of your workspaces to archive,
 * and the list of archived workspaces with Reactivate.
 */

const ownedBy = (w: ApiWorkspace) => w.role === 'Owner' || w.role === 'Secondary Owner'

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Choose a workspace you own and archive its site. */
export function SiteArchivePicker({
  workspaces,
  loading,
  onArchived,
  selectClassName,
}: {
  workspaces: ApiWorkspace[]
  loading: boolean
  onArchived: () => void
  selectClassName?: string
}) {
  const choices = useMemo(
    () =>
      workspaces
        .filter((w) => ownedBy(w) && w.siteUrl && !isArchived(w.archive))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [workspaces],
  )
  const [chosen, setChosen] = useState('')
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const picked = choices.find((w) => w.id === chosen)
  const demo = useArchiveMode() === 'demo'

  if (loading) return <Skeleton className="h-10 w-full" />

  return (
    <div className="flex flex-col gap-3">
      {choices.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You don&apos;t own any active workspace that could be archived.
        </p>
      ) : (
        <label className="flex flex-col gap-1.5 text-sm font-medium text-foreground">
          Workspace
          <select
            data-testid="site-archive-picker"
            value={chosen}
            onChange={(e) => {
              setChosen(e.target.value)
              setDone(null)
            }}
            className={
              selectClassName ??
              'h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
            }
          >
            <option value="">Choose one of your workspaces…</option>
            {choices.map((w) => (
              <option key={w.id} value={w.id}>
                {w.displayName}
                {w.archiveCandidate ? ' — suggested (inactive)' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {done && (
        <p className="flex items-center gap-2 text-sm text-success" role="status">
          <CircleCheck className="size-4" aria-hidden /> {done}
        </p>
      )}
      {demo && <SimulatedArchiveNote what="Archiving a site here is simulated." testId="site-archive-simulated" />}
      <div>
        <Button onClick={() => setOpen(true)} disabled={!picked}>
          <Archive className="size-4" />
          Archive site…
        </Button>
      </div>
      {open && picked && (
        <WorkspaceArchiveDialog
          workspaceId={picked.id}
          workspaceName={picked.displayName}
          open={open}
          onOpenChange={setOpen}
          onChanged={() => {
            setDone(
              demo
                ? `Simulated: ${picked.displayName} is being archived in the demonstration. It now appears under Archived items.`
                : `${picked.displayName} is being archived. It now appears under Archived items.`,
            )
            setChosen('')
            onArchived()
          }}
        />
      )}
    </div>
  )
}

/** Every archived workspace you can see, with Reactivate for its owners. */
export function ArchivedWorkspacesList({
  workspaces,
  loading,
  onChanged,
  simulatedSizes,
}: {
  workspaces: ApiWorkspace[]
  loading: boolean
  onChanged: () => void
  /** Demonstration Mode: simulated site sizes by workspace id; each row is labelled "Simulated". */
  simulatedSizes?: Record<string, number | null>
}) {
  const openWorkspace = useOpenWorkspace()
  const archived = workspaces.filter((w) => isArchived(w.archive))
  const [target, setTarget] = useState<ApiWorkspace | null>(null)

  if (loading) return <Skeleton className="h-24 w-full" />
  if (archived.length === 0) {
    return (
      <p className="rounded-xl border border-border/70 bg-card px-5 py-8 text-center text-sm text-muted-foreground">
        No workspaces are archived.
      </p>
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border/70 bg-card" data-testid="archived-items">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">Workspace</th>
            <th className="px-3 py-2 font-medium">State</th>
            <th className="px-3 py-2 font-medium">Archived</th>
            <th className="hidden px-3 py-2 font-medium lg:table-cell">By</th>
            <th className="hidden px-3 py-2 font-medium xl:table-cell">Reason</th>
            {simulatedSizes && <th className="px-3 py-2 font-medium">Size (simulated)</th>}
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody>
          {archived.map((w) => (
            <tr key={w.id} className="border-t border-border/70">
              <td className="px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => openWorkspace(w.id)}
                  className="font-medium text-foreground hover:text-primary hover:underline"
                >
                  {w.displayName}
                </button>
                {simulatedSizes && <SimulatedBadge />}
              </td>
              <td className="px-3 py-2.5">{w.archive?.state}</td>
              <td className="px-3 py-2.5 tabular-nums">{formatDate(w.archive?.archivedAt)}</td>
              <td className="hidden px-3 py-2.5 lg:table-cell">{w.archive?.archivedBy ?? 'SharePoint admin center'}</td>
              <td className="hidden max-w-xs truncate px-3 py-2.5 xl:table-cell">{w.archive?.reason ?? '—'}</td>
              {simulatedSizes && (
                <td className="px-3 py-2.5 tabular-nums">{formatBytes(simulatedSizes[w.id])}</td>
              )}
              <td className="px-4 py-2.5 text-right">
                {ownedBy(w) && (w.archive?.state === 'Recently archived' || w.archive?.state === 'Archived') && (
                  <Button size="sm" variant="outline" onClick={() => setTarget(w)}>
                    <RotateCcw className="size-4" />
                    Reactivate
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {target && (
        <WorkspaceArchiveDialog
          workspaceId={target.id}
          workspaceName={target.displayName}
          open
          onOpenChange={(open) => !open && setTarget(null)}
          onChanged={onChanged}
        />
      )}
    </div>
  )
}
