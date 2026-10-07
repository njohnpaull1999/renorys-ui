'use client'

import { useState } from 'react'
import { ChevronDown, Loader2 } from 'lucide-react'

import { ApiError, setFileArchiving } from '@/lib/api/client'
import type { ApiWorkspace } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/** Null: created before the question was asked, when archiving was always available. */
export function fileArchivingLabel(value: boolean | null | undefined): string {
  return value === false ? 'Disabled' : value === true ? 'Enabled' : 'Enabled (not asked)'
}

/**
 * "Do you want to enable file archiving for this workspace?" on Manage Workspace.
 *
 * Owners can turn it on or off; everyone else sees it read-only. Off stops new
 * file archive jobs; files already archived stay archived and can be reactivated.
 */
export function FileArchivingField({
  workspace,
  canEdit,
  onUpdated,
}: {
  workspace: ApiWorkspace
  canEdit: boolean
  onUpdated: (updated: ApiWorkspace) => void
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const current = workspace.fileArchiving ?? null

  if (!canEdit) return <>{fileArchivingLabel(current)}</>

  const choose = async (enabled: boolean) => {
    if (enabled === current) return
    setSaving(true)
    setError(null)
    try {
      onUpdated(await setFileArchiving(workspace.id, enabled))
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'The setting could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              disabled={saving}
              aria-label="Do you want to enable file archiving for this workspace?"
              title="Off stops new file archive jobs. Files already archived stay archived and can be reactivated."
              data-testid="file-archiving-trigger"
            />
          }
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          {fileArchivingLabel(current)}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={() => choose(true)}>Enabled</DropdownMenuItem>
          <DropdownMenuItem onClick={() => choose(false)}>Disabled</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <span className="truncate text-xs text-destructive">{error}</span>}
    </span>
  )
}
