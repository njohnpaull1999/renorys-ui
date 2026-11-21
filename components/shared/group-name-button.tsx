'use client'

/**
 * A group's name that opens its details (the group dialog) when clicked or
 * activated from the keyboard. The same look everywhere a group is listed:
 * Manage Workspaces' people and groups, and Unique Permissions.
 *
 * In Manage Workspaces the clickable names (and the dialog's Refresh) are behind
 * the "Enhanced group view" setting (`useEnhancedGroupView`), so they can be
 * switched off without a redeploy.
 */

import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'
import { isApiConfigured } from '@/lib/api/client'
import { getFeatureSettings } from '@/lib/api/governance'

/** The setting, read once a minute at most and shared by everything on the page. */
let groupViewSwitch: { at: number; on: Promise<boolean> } | null = null

export function enhancedGroupViewOn(): Promise<boolean> {
  if (!isApiConfigured) return Promise.resolve(false)
  if (!groupViewSwitch || Date.now() - groupViewSwitch.at > 60_000) {
    groupViewSwitch = {
      at: Date.now(),
      on: getFeatureSettings()
        .then((f) => f.enhancedGroupView === true)
        .catch(() => false),
    }
  }
  return groupViewSwitch.on
}

/** After the setting changes here, read it again. */
export const forgetGroupViewSwitch = () => {
  groupViewSwitch = null
}

/** Whether the "Enhanced group view" setting is on; false until known, or if it can't be read. */
export function useEnhancedGroupView() {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let live = true
    enhancedGroupViewOn().then((v) => live && setOn(v))
    return () => {
      live = false
    }
  }, [])
  return on
}

/** SharePoint groups have members only; Entra groups (security and Microsoft 365) have owners too. */
export const groupDetailsLabel = (name: string, sharePoint: boolean) =>
  sharePoint ? `View members of ${name}` : `View owners and members of ${name}`

export function GroupNameButton({
  name,
  sharePoint,
  onOpen,
  className,
}: {
  name: string
  /** A SharePoint site group (members only), rather than an Entra group. */
  sharePoint: boolean
  onOpen: () => void
  className?: string
}) {
  const label = groupDetailsLabel(name, sharePoint)
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={label}
      title={label}
      className={cn(
        'min-w-0 cursor-pointer truncate rounded-sm text-left font-medium text-primary underline-offset-2 hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
        className,
      )}
      data-testid="group-name"
    >
      {name}
    </button>
  )
}
