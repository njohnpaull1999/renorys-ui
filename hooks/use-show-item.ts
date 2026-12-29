'use client'

import { useEffect, useRef } from 'react'

const EVERY_MS = 150
const TRIES = 20

/**
 * Brings the linked item (`data-item="<id>"`) into view and marks it briefly, once the page has read its
 * lists (`ready`). Part of a page may still be loading, so it looks for a few seconds before
 * reporting the item missing: already dealt with, or not this person's. Runs once per linked item:
 * re-renders and background refreshes don't mark it again, and the link is forgotten on navigation
 * (`lib/deep-link.ts`).
 */
export function useShowItem(item: string | null | undefined, ready: boolean, onMissing?: () => void) {
  const missing = useRef(onMissing)
  useEffect(() => {
    missing.current = onMissing
  })
  const finished = useRef<string | null>(null)
  useEffect(() => {
    if (!item || !ready || finished.current === item) return
    let tries = 0
    const timer = setInterval(() => {
      const el = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(item)}"]`)
      tries += 1
      if (!el && tries < TRIES) return
      clearInterval(timer)
      finished.current = item
      if (!el) {
        missing.current?.()
        return
      }
      // Styled in globals.css: a brief brand-colour background and accent that fades by itself.
      el.setAttribute('data-linked', 'true')
      el.tabIndex = -1
      el.focus({ preventScroll: true })
      el.scrollIntoView({ block: 'center' })
    }, EVERY_MS)
    return () => clearInterval(timer)
  }, [item, ready])
}
