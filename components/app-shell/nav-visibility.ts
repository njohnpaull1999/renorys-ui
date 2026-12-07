import { canSeePage } from '@/hooks/use-entitlements'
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
  items: I[]
}

/**
 * The navigation one person is offered (both themes): each group's entries
 * that their entitlements allow and, for Approvals, Access Reviews and Guest
 * Access, that they hold the responsibility for.
 *
 * A group with a page of its own (RenSpace) is offered only with that page.
 * Someone without the service still has requests in other services, so the
 * entries left over (My Requests) move up beside Home instead of sitting
 * under a RenSpace header that would open a page they can't use.
 */
export function visibleGroups<I extends Item, G extends Group<I>>(
  groups: G[],
  entitlements: MyEntitlements | null,
  renspace: RenSpaceSummary | null,
): G[] {
  const orphans: I[] = []
  const out: G[] = []
  for (const group of groups) {
    const items = group.items.filter(
      (i) => canSeePage(i.id, entitlements) && hasCapability(renspace, i.capability),
    )
    if (group.home && !canSeePage(group.home, entitlements)) {
      orphans.push(...items.map((i) => ({ ...i, heading: undefined })))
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
