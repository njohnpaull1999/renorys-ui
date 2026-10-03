'use client'

import { useState } from 'react'
import { Archive, ExternalLink, MoreHorizontal, RotateCcw, TriangleAlert } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ConceptIcon as I } from '@/lib/icons'
import type { Workspace } from '@/lib/view-models'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { WorkspaceArchiveDialog, isArchived } from '@/components/shared/workspace-archive'
import type { ArchiveEligibility } from '@/lib/api/types'

/**
 * A workspace's name in a My Workspaces list, as a link to its page on Manage
 * Workspace — the one place a workspace is managed, in both themes.
 */
export function WorkspaceNameLink({
  workspace,
  className,
}: {
  workspace: Pick<Workspace, 'id' | 'name'>
  className?: string
}) {
  const openWorkspace = useOpenWorkspace()
  return (
    <button
      type="button"
      onClick={() => openWorkspace(workspace.id)}
      title={`Manage ${workspace.name}`}
      className={cn(
        'max-w-full truncate rounded-sm text-left font-semibold text-foreground underline-offset-2',
        'hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
        className,
      )}
    >
      {workspace.name}
    </button>
  )
}

/**
 * The end of a My Workspaces row: a Manage button that is always there, and a
 * menu with the rest — open the site, migrate content, and (for owners)
 * confirm a control they applied by hand.
 */
export function WorkspaceRowActions({
  workspace: w,
  onMigrate,
  canResolve,
  resolvingKey,
  onMarkApplied,
  archiveConfigured = false,
  onArchiveChange,
}: {
  workspace: Workspace
  onMigrate: () => void
  /** Whether the signed-in user may confirm this workspace's controls (an owner). */
  canResolve: boolean
  /** `${workspaceId}:${stepKey}` of the confirmation in flight, if any. */
  resolvingKey: string | null
  onMarkApplied: (stepKey: string) => void
  /** Microsoft 365 Archive is switched on; owners get Archive / Reactivate. */
  archiveConfigured?: boolean
  onArchiveChange?: (eligibility: ArchiveEligibility) => void
}) {
  const openWorkspace = useOpenWorkspace()
  const [archiveOpen, setArchiveOpen] = useState(false)
  const archived = isArchived(w.archive)
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        variant="outline"
        size="sm"
        className="h-7 bg-card px-2.5 text-xs shadow-none"
        onClick={() => openWorkspace(w.id)}
        aria-label={`Manage ${w.name}`}
      >
        Manage
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`More actions for ${w.name}`}
              className="text-muted-foreground"
            />
          }
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onClick={() => openWorkspace(w.id)}>
            <I.manage />
            Manage workspace
          </DropdownMenuItem>
          {w.siteUrl && (
            <DropdownMenuItem onClick={() => window.open(w.siteUrl!, '_blank', 'noopener,noreferrer')}>
              <ExternalLink />
              Open in SharePoint
            </DropdownMenuItem>
          )}
          {!archived && (
            <DropdownMenuItem onClick={onMigrate}>
              <I.migration />
              Migrate content
            </DropdownMenuItem>
          )}
          {archiveConfigured && canResolve && (
            <DropdownMenuItem onClick={() => setArchiveOpen(true)}>
              {archived ? <RotateCcw /> : <Archive />}
              {archived ? 'Reactivate…' : 'Archive…'}
            </DropdownMenuItem>
          )}
          {w.controlGaps.length > 0 && <DropdownMenuSeparator />}
          {w.controlGaps.map((gap) => {
            const key = `${w.id}:${gap.stepKey}`
            return (
              <DropdownMenuItem
                key={gap.stepKey}
                disabled={!canResolve || resolvingKey === key}
                onClick={() => onMarkApplied(gap.stepKey)}
              >
                <TriangleAlert />
                {resolvingKey === key ? 'Confirming…' : `Mark "${gap.label}" applied`}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {archiveOpen && (
        <WorkspaceArchiveDialog
          workspaceId={w.id}
          workspaceName={w.name}
          open={archiveOpen}
          onOpenChange={setArchiveOpen}
          onChanged={onArchiveChange}
        />
      )}
    </div>
  )
}

/** A workspace row after an archive or reactivation, without refetching the list. */
export function withArchive(w: Workspace, e: ArchiveEligibility): Workspace {
  const archived = e.archive.state !== 'Active'
  return {
    ...w,
    archive: e.archive,
    archiveCandidate: e.candidate,
    status: archived ? 'Archived' : w.status === 'Archived' ? (w.controlGaps.length ? 'Policy Violation' : 'Active') : w.status,
  }
}
