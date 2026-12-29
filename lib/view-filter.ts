/**
 * A one-time filter handed to the next page opened (Home consistency, 27 Dec 2026).
 *
 * Navigation is `navigate(viewId)` only. A Home indicator sets the filter its count was taken with, and the
 * destination page takes it once when it mounts, so it opens showing exactly the rows behind the number.
 * Opening the page any other way (sidebar, back) finds nothing set and shows its usual default.
 */

const pending = new Map<string, string>()

export function setViewFilter(view: string, filter: string): void {
  pending.set(view, filter)
}

/** The filter set for this view, removed as it is read; `fallback` when none was set or it isn't allowed. */
export function takeViewFilter<T extends string>(view: string, allowed: readonly T[], fallback: T): T {
  const value = pending.get(view)
  pending.delete(view)
  return value !== undefined && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}
