'use client'

import { ExternalLink, MoreHorizontal, TriangleAlert } from 'lucide-react'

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
}: {
  workspace: Workspace
  onMigrate: () => void
  /** Whether the signed-in user may confirm this workspace's controls. */
  canResolve: boolean
  /** `${workspaceId}:${stepKey}` of the confirmation in flight, if any. */
  resolvingKey: string | null
  onMarkApplied: (stepKey: string) => void
}) {
  const openWorkspace = useOpenWorkspace()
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
          <DropdownMenuItem onClick={onMigrate}>
            <I.migration />
            Migrate content
          </DropdownMenuItem>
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
    </div>
  )
}
