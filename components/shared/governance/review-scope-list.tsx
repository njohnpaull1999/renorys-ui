'use client'

/**
 * The workspace list of Manage Workspaces when it was opened from My Tasks → Access Reviews: the
 * same rows the person was reviewing (the same service list, tab and search), not the whole
 * inventory. "Show all workspaces" returns to the ordinary list. Opened any other way, Manage
 * Workspaces shows its usual list.
 */

import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getAccessReviewsPage, type AccessReviewFilter, type AccessReviewItem } from '@/lib/api/governance'
import { cn } from '@/lib/utils'

/** The Access Reviews list a workspace was opened from: its tab and search. */
export interface ReviewScope {
  state: AccessReviewFilter
  q?: string
}

const LIMIT = 200

export function ReviewScopeList({
  scope,
  selectedWorkspaceId,
  onSelect,
  onShowAll,
}: {
  scope: ReviewScope
  selectedWorkspaceId: string | null
  onSelect: (workspaceId: string) => void
  onShowAll: () => void
}) {
  const [items, setItems] = useState<AccessReviewItem[] | null>(null)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getAccessReviewsPage({ state: scope.state, q: scope.q, offset: 0, limit: LIMIT }, controller.signal)
      .then((page) => {
        setItems(page.items)
        setTotal(page.total)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Couldn't load the Access Reviews list.")
      })
    return () => controller.abort()
  }, [scope.state, scope.q])

  const label =
    {
      all: 'in Access Reviews',
      attention: 'needing attention',
      renewal: 'due or overdue for renewal',
      upcoming: 'with renewal upcoming',
      due: 'due for renewal',
      overdue: 'overdue for renewal',
      certified: 'certified',
      'not-due': 'not due for renewal',
    }[scope.state] ?? 'in Access Reviews'
  return (
    <div className="flex flex-col gap-2" data-testid="manage-review-list">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground" data-testid="manage-review-title">
          Access Reviews{items ? ` (${total})` : ''}
        </p>
        <Button size="sm" variant="ghost" className="text-primary" onClick={onShowAll} data-testid="manage-review-all">
          Show all workspaces
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Workspaces {label}, as listed in My Tasks.</p>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <ul className="-mx-4 flex flex-col border-t border-border/70" data-testid="manage-review-rows">
        {!items && !error &&
          [0, 1, 2].map((i) => (
            <li key={i} className="px-4 py-2">
              <Skeleton className="h-10 w-full" />
            </li>
          ))}
        {items?.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">Nothing to review.</li>}
        {items?.map((r) => (
          <li key={r.workspaceId}>
            <button
              type="button"
              onClick={() => onSelect(r.workspaceId)}
              aria-current={r.workspaceId === selectedWorkspaceId ? 'true' : undefined}
              data-testid="manage-review-row"
              className={cn(
                'flex w-full flex-col items-start gap-0.5 border-b border-border/70 px-4 py-2 text-left transition-colors hover:bg-muted/50',
                r.workspaceId === selectedWorkspaceId && 'bg-brand-muted',
              )}
            >
              <span className="text-sm font-medium text-foreground">{r.workspaceTitle || r.workspaceName}</span>
              <span className="text-xs text-muted-foreground">
                {[r.sensitivity, r.certificationDue ? `${r.renewalStatus} · renewal ${r.certificationDue}` : r.renewalStatus]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {items && total > items.length && (
        <p className="text-xs text-muted-foreground">Showing the first {items.length} of {total}.</p>
      )}
    </div>
  )
}
