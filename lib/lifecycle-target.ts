/**
 * Which guest or workspace a renewal page opens on. Pages are reached by view id
 * only (`navigate(id)`), so the item that leads there (a My Tasks row, a landing
 * page item, a notification) leaves its target here first. Kept in the session
 * too, so reloading a renewal page stays on the same item.
 */

const KEY = 'renorys.lifecycle-target'
const targets: Record<string, string> = {}

export type TargetView = 'guest-renewal' | 'workspace-renewal' | 'guest-users' | 'workspace-oversight'

export function setLifecycleTarget(view: TargetView, id: string) {
  targets[view] = id
  try {
    sessionStorage.setItem(`${KEY}.${view}`, id)
  } catch {
    // Storage blocked: the in-memory target still serves this page load.
  }
}

export function lifecycleTarget(view: TargetView): string | null {
  if (targets[view]) return targets[view]
  try {
    return sessionStorage.getItem(`${KEY}.${view}`)
  } catch {
    return null
  }
}

/** A page that acts on one item: leave the target, then open the page. */
export function openWithTarget(navigate: (id: string) => void, view: TargetView, id: string) {
  setLifecycleTarget(view, id)
  navigate(view)
}

/** The page (view id) a corrective action returns to once done, kept per target page. */
export function setReturnTo(view: TargetView, origin: string | null) {
  try {
    if (origin) sessionStorage.setItem(`${KEY}.return.${view}`, origin)
    else sessionStorage.removeItem(`${KEY}.return.${view}`)
  } catch {
    // Storage blocked: the page simply offers no way back.
  }
}

export function returnTo(view: TargetView): string | null {
  try {
    return sessionStorage.getItem(`${KEY}.return.${view}`)
  } catch {
    return null
  }
}
