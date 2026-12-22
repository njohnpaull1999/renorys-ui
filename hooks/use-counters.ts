'use client'

import { useEffect, useState } from 'react'

import { isApiConfigured, onApiChanged, request, v1 } from '@/lib/api/client'
import { onWorkChanged } from '@/lib/work-changed'

/**
 * The navigation's badges for the signed-in person (`GET /me/counters`):
 * only what they may review, remediate or decide, never the tenant's totals.
 * Read once per page load, then again after a change (this browser's, or one the notification bell's
 * poll reports: `onWorkChanged`), and shared by both themes' sidebars. `null` while
 * loading or when the service doesn't answer: then no badge is shown.
 */
export type Counters = Record<string, number>

let shared: Promise<Counters | null> | null = null
/** A re-read in flight: a second signal meanwhile waits for it rather than asking again. */
let rereading = false
let again = false
/** Every mounted badge set (sidebar, My Tasks tabs, Home), told when the counts are read again. */
const listeners = new Set<(c: Counters | null) => void>()

function load(): Promise<Counters | null> {
  if (!isApiConfigured) return Promise.resolve(null)
  shared ??= request<Counters>(v1('/me/counters')).catch(() => null)
  return shared
}

/** Read the badges again (after a decision or a review changes them), and show the new counts
 *  wherever they are on screen. Any change through the API does this by itself (`onApiChanged`). */
export function forgetCounters() {
  if (rereading) {
    again = true // a change during the re-read: read once more when it ends, never lose it
    return
  }
  shared = null
  if (listeners.size === 0) return
  rereading = true
  void load()
    .then((c) => listeners.forEach((fn) => fn(c)))
    .finally(() => {
      rereading = false
      if (again) {
        again = false
        forgetCounters()
      }
    })
}

if (typeof window !== 'undefined') {
  onApiChanged(forgetCounters)
  onWorkChanged(forgetCounters)
}

export function useMyCounters(): Counters | null {
  const [value, setValue] = useState<Counters | null>(null)
  useEffect(() => {
    let live = true
    const set = (c: Counters | null) => live && setValue(c)
    listeners.add(set)
    void load().then(set)
    return () => {
      live = false
      listeners.delete(set)
    }
  }, [])
  return value
}
