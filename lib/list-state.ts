/**
 * A list page's tab, filters and search, kept for the session so Back from a detail page returns to the same
 * view of the list (UAT, 28 Dec 2026). A filter a Home figure asks for (`lib/view-filter.ts`) still wins.
 */
const KEY = 'renorys.list-state'

export function loadListState(view: string): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(`${KEY}.${view}`) || '{}') as Record<string, string>
  } catch {
    return {}
  }
}

export function saveListState(view: string, state: Record<string, string>) {
  try {
    sessionStorage.setItem(`${KEY}.${view}`, JSON.stringify(state))
  } catch {
    // Storage blocked: Back returns to the list's defaults.
  }
}
