/**
 * Keeps the person's place across a full-page sign-in (UAT, 24 Dec).
 *
 * Pages change in memory, so a full-page sign-in (Entra and back) used to restart the app on Home,
 * losing the page, the chosen workspace, library, folder, ticked files and tab. Before leaving for
 * Entra, the place is written to sessionStorage (this tab only) with the identity it belongs to.
 * On return it is restored only if the same identity came back. Otherwise it is dropped unread, so
 * one person's working state is never shown to another. It is also dropped after 30 minutes, on
 * sign-out, and when the person moves to another page.
 *
 * Pages take part with `useKeptPart`: they say what their place is (`snapshot`) and read it back
 * once (`restoredPart`) when they mount.
 */

import { useEffect, useRef } from 'react'

/** `NAVIGATE_EVENT` of components/workspace/flow-frame.ts, named here so this file has no app imports
 *  (it is unit-tested on its own: e2e/unit/kept-place.test.mts). */
const NAVIGATE_EVENT = 'renorys:navigate'

interface KeptPlace {
  oid: string
  savedAt: number
  view: string | null
  parts: Record<string, unknown>
}

const KEY = 'renorys.kept-place'
const MAX_AGE_MS = 30 * 60 * 1000

let currentView: string | null = null
const parts = new Map<string, () => unknown>()
let restored: KeptPlace | null = null

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

/** The page the app shell shows now. */
export function setCurrentView(view: string): void {
  currentView = view
}

/** Writes the place down, for the identity `oid`, just before a full-page sign-in. */
export function savePlace(oid: string): void {
  const snapshot: Record<string, unknown> = {}
  parts.forEach((get, key) => {
    try {
      snapshot[key] = get()
    } catch {
      // a part that can't say where it is is simply not kept
    }
  })
  const place: KeptPlace = { oid, savedAt: Date.now(), view: currentView, parts: snapshot }
  try {
    storage()?.setItem(KEY, JSON.stringify(place))
  } catch {
    // storage full or blocked: the sign-in still goes ahead, it just starts on Home
  }
}

export function forgetPlace(): void {
  restored = null
  storage()?.removeItem(KEY)
}

/**
 * Takes the saved place back, once the window's identity is settled. It's kept only if it was saved
 * for this same identity and recently; it is removed from storage either way.
 */
export function restorePlace(oid: string | null, now = Date.now()): void {
  const raw = storage()?.getItem(KEY)
  storage()?.removeItem(KEY)
  restored = null
  if (!raw || !oid) return
  try {
    const place = JSON.parse(raw) as KeptPlace
    if (place.oid?.toLowerCase() === oid.toLowerCase() && now - place.savedAt >= 0 && now - place.savedAt < MAX_AGE_MS) {
      restored = place
    }
  } catch {
    // unreadable: start on Home
  }
  if (restored && typeof window !== 'undefined') {
    // Moving to another page ends the restored place, as for a notification's link.
    window.addEventListener(NAVIGATE_EVENT, () => (restored = null), { once: true })
  }
}

/** The page to reopen, if a place was restored. */
export function restoredView(): string | null {
  return restored?.view ?? null
}

/** A page's restored part, if a place was restored and the page had one. */
export function restoredPart<T>(key: string): T | undefined {
  return restored?.parts[key] as T | undefined
}

/** Registers what a page's place is while it's shown. `snapshot` is read only when a sign-in leaves. */
export function useKeptPart(key: string, snapshot: () => unknown): void {
  const latest = useRef(snapshot)
  latest.current = snapshot
  useEffect(() => {
    parts.set(key, () => latest.current())
    return () => {
      parts.delete(key)
    }
  }, [key])
}

/** Takes an Entra response (`#code=…`, `#error=…`) out of the address once it has been handled. */
export function clearAuthResponseFromAddress(): void {
  if (typeof window === 'undefined') return
  const hash = window.location.hash
  if (!/(^#|&)(code|error|state|client_info)=/.test(hash)) return
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
}
