import { canSeePage, moduleOfPage } from '@/hooks/use-entitlements'
import { hasCapability, type NavCapability } from '@/hooks/use-renspace'
import type { MyEntitlements } from '@/lib/api/entitlements'
import type { RenSpaceSummary } from '@/lib/api/renspace'

interface Item {
  id: string
  capability?: NavCapability
  heading?: string
}

interface Group<I extends Item> {
  id: string
  home?: string
  label?: string
  mark?: unknown
  fallback?: { label: string; mark: unknown }
  items: I[]
}

/**
 * The entries a person may see, each sub-heading kept with its section: when the entry carrying a
 * heading is hidden, the next entry shown in the same section carries it ("SharePoint & Teams
 * Governance" for someone without Access Reviews). A section with nothing shown has no heading
 * ("Operations" for someone entitled to neither Migration nor Archive & Restore).
 */
export function shown<I extends Item>(items: I[], visible: (i: I) => boolean): I[] {
  const out: I[] = []
  let heading: string | undefined
  for (const item of items) {
    if (item.heading) heading = item.heading
    if (!visible(item)) continue
    out.push(heading && heading !== item.heading ? { ...item, heading } : item)
    heading = undefined
  }
  return out
}

/**
 * The navigation one person is offered (both themes): each group's entries
 * that their entitlements allow and, for Approvals, Access Reviews and Guest
 * Access, that they hold the responsibility for.
 *
 * A group with a page of its own (RenSpace) carries that name only for someone
 * who has the service. Without it, My Requests moves up beside Home, and any
 * other service's entries stay in the group under its earlier name.
 */
export function visibleGroups<I extends Item, G extends Group<I>>(
  groups: G[],
  entitlements: MyEntitlements | null,
  renspace: RenSpaceSummary | null,
): G[] {
  const orphans: I[] = []
  const out: G[] = []
  for (const group of groups) {
    const items = shown(group.items, (i) => canSeePage(i.id, entitlements) && hasCapability(renspace, i.capability))
    if (group.home && !canSeePage(group.home, entitlements)) {
      // Entries that belong to no service (My Requests) move beside Home. Other services'
      // entries (Migration, Archive & Restore) stay where they were, under the group's
      // earlier name, without a header that opens a page the person can't use.
      const shared = items.filter((i) => moduleOfPage(i.id) === null)
      const others = items.filter((i) => moduleOfPage(i.id) !== null)
      orphans.push(...shared.map((i) => ({ ...i, heading: undefined })))
      if (others.length > 0 && group.fallback) {
        out.push({ ...group, home: undefined, label: group.fallback.label, mark: group.fallback.mark, items: others })
      }
      continue
    }
    if (items.length > 0 || group.home) out.push({ ...group, items })
  }
  if (orphans.length === 0) return out
  const top = out.findIndex((g) => g.id === 'top')
  if (top < 0) return out
  out[top] = { ...out[top], items: [...out[top].items, ...orphans] }
  return out
}
