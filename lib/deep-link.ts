/**
 * Where an address opens (`/?view=<page>&item=<id>`): a notification's link, in the email and in the
 * bell. `item` is the request, guest or workspace the notice is about. The address only names it: what
 * the person sees and may do there is decided by the page and the API, as from anywhere else.
 *
 * Read once per page load, and forgotten as soon as the person goes to another page, so opening My
 * Tasks later from the navigation doesn't bring the linked request back.
 */

import { NAVIGATE_EVENT } from '@/components/workspace/flow-frame'
import { setLifecycleTarget, type TargetView } from '@/lib/lifecycle-target'

interface DeepLink {
  view: string | null
  item: string | null
}

/** Pages that take what they open on from `lifecycle-target`. */
const TARGETED: readonly string[] = ['guest-renewal', 'workspace-renewal', 'guest-users', 'workspace-oversight'] satisfies TargetView[]

let current: DeepLink | undefined

export function deepLink(): DeepLink {
  if (typeof window === 'undefined') return { view: null, item: null }
  if (!current) {
    const params = new URLSearchParams(window.location.search)
    current = { view: params.get('view'), item: params.get('item') }
    if (current.view && current.item && TARGETED.includes(current.view)) {
      setLifecycleTarget(current.view as TargetView, current.item)
    }
    window.addEventListener(NAVIGATE_EVENT, () => {
      current = { view: null, item: null }
      forgetAddress()
    })
  }
  return current
}

/**
 * Takes the link out of the address bar once the person has moved on. Pages change in memory, so
 * without this the address keeps naming the linked request. Any later page load at that address would
 * open it again: a sign-in renewal returning, a refresh, or a restored tab. Only `view`, `item` and
 * `section` (the Settings section) are removed; history gains no entry.
 */
function forgetAddress(): void {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('view') && !url.searchParams.has('item') && !url.searchParams.has('section')) return
  url.searchParams.delete('view')
  url.searchParams.delete('item')
  url.searchParams.delete('section')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
}

/** The linked item, when the address opened one of these pages. */
export function linkedItem(...views: string[]): string | null {
  const link = deepLink()
  return link.view && views.includes(link.view) ? link.item : null
}
