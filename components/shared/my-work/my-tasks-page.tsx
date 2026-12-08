'use client'

/**
 * My Tasks (both themes): the one place for what a person has asked for and
 * what is waiting on them, in three tabs.
 *
 * - My Requests: everything they asked for, and where each request stands.
 * - Approvals: requests they can decide (new workspaces, access, enrolment,
 *   ownership changes, guest access).
 * - Access Reviews: workspaces whose access they must review.
 *
 * Each tab is the page that was there before, unchanged: the same lists, the
 * same checks and the same decisions, made through the same service calls. The
 * earlier addresses (`my-requests`, `approvals`, `access-reviews`) open this
 * page on their tab, so links, notifications and bookmarks keep working.
 * Approvals and Access Reviews are offered to people who hold that
 * responsibility, as their navigation entries were.
 */

import { useState } from 'react'

import { useMyCounters } from '@/hooks/use-counters'
import { canSeePage, useEntitlements } from '@/hooks/use-entitlements'
import { hasCapability, useRenSpace } from '@/hooks/use-renspace'
import { getMyRequests } from '@/lib/api/my-work'
import { CountTabs, type CountTab } from '@/components/shared/list-page'
import type { Navigate } from '@/components/shared/views'
import { EmbeddedPages, useLoad } from '@/components/shared/governance/kit-page'
import { MyRequestsPage } from '@/components/shared/my-work/my-requests-page'
import { ApprovalsPage } from '@/components/shared/governance/approvals-page'
import { AccessReviewsPage } from '@/components/shared/governance/access-reviews-page'

export type TaskTab = 'requests' | 'approvals' | 'reviews'

/** The tab an earlier page's address opens. */
export function taskTabOf(view: string): TaskTab {
  if (view === 'approvals') return 'approvals'
  if (view === 'access-reviews') return 'reviews'
  return 'requests'
}

export function MyTasksPage({ navigate, tab: asked = 'requests' }: { navigate: Navigate; tab?: TaskTab }) {
  const { summary } = useRenSpace()
  const entitlements = useEntitlements()
  const counters = useMyCounters()
  const requests = useLoad(getMyRequests)

  // The same rule the navigation used for the Approvals and Access Reviews entries.
  const offers: Record<TaskTab, boolean> = {
    requests: true,
    approvals: canSeePage('approvals', entitlements) && hasCapability(summary, 'approvals'),
    reviews: canSeePage('access-reviews', entitlements) && hasCapability(summary, 'accessReviews'),
  }
  const [chosen, setChosen] = useState<TaskTab>(asked)
  const tab: TaskTab = offers[chosen] ? chosen : 'requests'

  const tabs: CountTab<TaskTab>[] = [
    { id: 'requests', label: 'My Requests', count: requests.data?.open ?? 0 },
    ...(offers.approvals
      ? [{ id: 'approvals' as const, label: 'Approvals', count: counters?.['m-approvals'] ?? 0, tone: 'warning' as const }]
      : []),
    ...(offers.reviews
      ? [{ id: 'reviews' as const, label: 'Access Reviews', count: counters?.['m-reviews'] ?? 0, tone: 'warning' as const }]
      : []),
  ]

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5" data-testid="my-tasks-page">
      <div className="flex min-w-[14rem] flex-col gap-0.5">
        <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">My Tasks</h1>
        <p className="text-sm text-muted-foreground">
          What you’ve asked for, what is waiting on your decision, and the access you need to review.
        </p>
      </div>
      <div className="border-b border-border/70">
        <CountTabs label="My tasks" value={tab} onChange={setChosen} tabs={tabs} />
      </div>
      <EmbeddedPages>
        {tab === 'requests' && <MyRequestsPage navigate={navigate} />}
        {tab === 'approvals' && <ApprovalsPage navigate={navigate} />}
        {tab === 'reviews' && <AccessReviewsPage navigate={navigate} />}
      </EmbeddedPages>
    </div>
  )
}
