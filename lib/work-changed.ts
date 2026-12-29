'use client'

import { useEffect, useRef } from 'react'

/**
 * "This person's work may have changed": the badges, the RenSpace summary and the open task lists
 * (Approvals, Access Reviews, guest renewals) read themselves again.
 *
 * It has no timer of its own. The notification bell's existing poll raises it when the server's
 * change stamp moves or a new notification arrives (another approver decided, a request came in),
 * and when the person comes back to the tab. A change this browser makes itself is handled by
 * `onApiChanged` as before. While the tab is hidden nothing is read: the change is remembered and
 * read on return. Signals close together are one re-read (UAT, 22 Dec 2026).
 */
const listeners = new Set<() => void>()
/** A signal arrived while the tab was hidden. */
let pending = false
let last = 0
/** Signals within this long of the last one are the same change (two triggers, one re-read). */
const COALESCE_MS = 2_000

export function onWorkChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function workChanged() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    pending = true
    return
  }
  const now = Date.now()
  if (now - last < COALESCE_MS) return
  last = now
  pending = false
  listeners.forEach((fn) => fn())
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && pending) workChanged()
  })
}

/** Run `fn` whenever this person's work may have changed (see `workChanged`). */
export function useWorkChanged(fn: () => void) {
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })
  useEffect(() => onWorkChanged(() => latest.current()), [])
}
