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
    })
  }
  return current
}

/** The linked item, when the address opened one of these pages. */
export function linkedItem(...views: string[]): string | null {
  const link = deepLink()
  return link.view && views.includes(link.view) ? link.item : null
}
