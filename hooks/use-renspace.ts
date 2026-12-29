'use client'

import { useEffect, useState } from 'react'

import { isApiConfigured, onApiChanged } from '@/lib/api/client'
import { onWorkChanged } from '@/lib/work-changed'
import { getRenSpace, type RenSpaceCapabilities, type RenSpaceSummary } from '@/lib/api/renspace'

/**
 * The person's RenSpace summary, read once per page load and shared by the
 * navigation (both themes) and the landing page. `null` while loading, without
 * an API, or when the service doesn't answer.
 */
let shared: Promise<RenSpaceSummary | null> | null = null
const listeners = new Set<(s: RenSpaceSummary | null) => void>()
let rereading = false
let again = false

function load(): Promise<RenSpaceSummary | null> {
  if (!isApiConfigured) return Promise.resolve(null)
  shared ??= getRenSpace().catch(() => null)
  return shared
}

/** Read it again (the landing page on opening; after a decision or a review). */
export function forgetRenSpace() {
  if (rereading) {
    again = true // a change during the re-read: read once more when it ends, never lose it
    return
  }
  shared = null
  if (listeners.size === 0) return
  rereading = true
  void load()
    .then((s) => listeners.forEach((fn) => fn(s)))
    .finally(() => {
      rereading = false
      if (again) {
        again = false
        forgetRenSpace()
      }
    })
}

// After any change through the API (a request made, a review signed off), the summary behind My Tasks'
// "My Requests" count and Home's figures is read again (UAT, 19 Dec).
// A change elsewhere, reported by the notification bell's poll, does the same (UAT, 22 Dec 2026).
if (typeof window !== 'undefined') {
  onApiChanged(forgetRenSpace)
  onWorkChanged(forgetRenSpace)
}

export function useRenSpace(): { summary: RenSpaceSummary | null; loaded: boolean } {
  const [state, setState] = useState<{ summary: RenSpaceSummary | null; loaded: boolean }>({
    summary: null,
    loaded: !isApiConfigured,
  })
  useEffect(() => {
    let live = true
    const set = (summary: RenSpaceSummary | null) => setState({ summary, loaded: true })
    listeners.add(set)
    void load().then((s) => live && set(s))
    return () => {
      live = false
      listeners.delete(set)
    }
  }, [])
  return state
}

export type NavCapability = keyof RenSpaceCapabilities

/**
 * Whether the navigation offers an entry that needs a responsibility
 * (Approvals, Access Reviews, Guest Access). Without an API (local demo) it is
 * shown, as every page is. With one, it is shown only once the service has
 * said the person holds the responsibility: unknown is "no", so an entry never
 * appears and then vanishes. The API decides every request either way.
 */
export function hasCapability(summary: RenSpaceSummary | null, capability: NavCapability | undefined): boolean {
  if (!capability || !isApiConfigured) return true
  return !!summary?.capabilities?.[capability]
}
