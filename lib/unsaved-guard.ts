'use client'

/**
 * Unsaved changes in Settings. Each section reports whether it holds a draft that isn't saved
 * (`useUnsavedChanges`). Before the page changes, the shells' `navigate` asks `holdLeave`: with a
 * draft open it keeps the move back and the Settings page shows Stay / Discard and leave
 * (`useLeaveRequest`, `resolveLeave`). Closing or reloading the tab is held by the browser's own
 * prompt (`useBeforeUnloadGuard`). Nothing is ever saved or discarded on the server by this module.
 */

import { useEffect, useSyncExternalStore } from 'react'

const dirty = new Map<string, string>()
let pending: (() => void) | null = null
const listeners = new Set<() => void>()

interface State {
  /** Labels of the sections with unsaved changes. */
  dirty: string[]
  /** Their keys (Settings section ids). */
  keys: string[]
  /** A move is waiting for Stay or Discard and leave. */
  asking: boolean
}

const EMPTY: State = { dirty: [], keys: [], asking: false }
let snapshot: State = EMPTY

function emit() {
  snapshot = { dirty: [...dirty.values()], keys: [...dirty.keys()], asking: pending !== null }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Report a section's unsaved draft while `on`; cleared when the section closes. */
export function useUnsavedChanges(key: string, label: string, on: boolean) {
  useEffect(() => {
    if (!on) return
    dirty.set(key, label)
    emit()
    return () => {
      dirty.delete(key)
      emit()
    }
  }, [key, label, on])
}

export const hasUnsavedChanges = () => dirty.size > 0

/**
 * Before leaving: true when a draft is open and the move was kept back (it runs later if the person
 * chooses Discard and leave); false when nothing is unsaved, and the caller goes ahead.
 */
export function holdLeave(proceed: () => void): boolean {
  if (dirty.size === 0) return false
  pending = proceed
  emit()
  return true
}

/** Stay (false) or Discard and leave (true). Discarding drops the drafts; the server is not touched. */
export function resolveLeave(discard: boolean) {
  const go = pending
  pending = null
  if (discard) dirty.clear()
  emit()
  if (discard && go) go()
}

export function useLeaveRequest(): State {
  return useSyncExternalStore(subscribe, () => snapshot, () => EMPTY)
}

/** The browser's own prompt on closing or reloading the tab while a draft is open. */
export function useBeforeUnloadGuard() {
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges()) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [])
}
