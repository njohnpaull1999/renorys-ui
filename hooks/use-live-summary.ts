'use client'

import { useCallback, useEffect, useState } from 'react'

import { featureFlags } from '@/lib/config'

const KEY = 'polaris-live-summary'

/**
 * Whether the create flow shows its Live Summary panel.
 *
 * `available` follows the `liveSummaryEnabled` configuration flag: when it is
 * off, neither the panel nor its toggle is rendered. When on, the user can
 * hide or show the panel from the flow's header; the choice is remembered in
 * this browser only (a convenience, not a setting).
 */
export function useLiveSummary() {
  const available = featureFlags.liveSummaryEnabled
  const [open, setOpen] = useState(true)

  useEffect(() => {
    try {
      if (window.localStorage.getItem(KEY) === 'hidden') setOpen(false)
    } catch {
      // Storage unavailable (private window, blocked): keep the default.
    }
  }, [])

  const toggle = useCallback(() => {
    setOpen((was) => {
      const now = !was
      try {
        window.localStorage.setItem(KEY, now ? 'shown' : 'hidden')
      } catch {
        // Not remembered; the toggle still works for this visit.
      }
      return now
    })
  }, [])

  return { available, visible: available && open, toggle }
}
