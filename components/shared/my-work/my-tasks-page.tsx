'use client'

/**
 * My Tasks (both themes): the one place for what a person has asked for and
 * what is waiting on them, in three tabs.
 *
 * - My Requests: everything they asked for, and where each request stands.
 * - Approvals: requests they can decide (new workspaces, access, enrolment,
 *   ownership changes, guest access).
 * - Access Reviews: workspaces whose access they must review, with the renewals waiting on them
 *   (workspaces they renew as a Business Owner, guests they sponsor) above the list.
 *
 * Tasks are shown under their type (Workspace, Migration, Environment), each with its icon.
 *
 * Each request is in one tab: the person's own on My Requests, others' waiting on them on
 * Approvals. The tabs use the same lists, checks and service calls as the pages they replaced.
 * The addresses `my-requests` and `approvals` open this page on their tab, so links,
 * notifications and bookmarks keep working; `access-reviews` opens the Access Reviews page under
 * SharePoint & Teams Governance, which reads the same records as this page's third tab. Only the
 * open tab loads anything. A notification's link also names a request (`&item=`): it is shown on the
 * tab that has it, and the person is told when neither does.
 * Approvals and Access Reviews are offered to people who hold that
 * responsibility, as their navigation entries were.
 */

import { useState } from 'react'

import { linkedItem } from '@/lib/deep-link'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useMyCounters } from '@/hooks/use-counters'
import { canSeePage, useEntitlements } from '@/hooks/use-entitlements'
import { hasCapability, useRenSpace } from '@/hooks/use-renspace'
import { CountTabs, type CountTab } from '@/components/shared/list-page'
import type { Navigate } from '@/components/shared/views'
import { EmbeddedPages, LoadingRows } from '@/components/shared/governance/kit-page'
import { MyRequestsPage } from '@/components/shared/my-work/my-requests-page'
import { ApprovalsPage } from '@/components/shared/governance/approvals-page'
import { AccessReviewsPage } from '@/components/shared/governance/access-reviews-page'
import { TaskTypeHeader } from '@/components/shared/my-work/task-type'
import { RenewalTasks } from '@/components/shared/lifecycle/renewal-tasks'

export type TaskTab = 'requests' | 'approvals' | 'reviews'

/** The tab an earlier page's address opens. */
export function taskTabOf(view: string): TaskTab {
  if (view === 'approvals') return 'approvals'
  if (view === 'access-reviews') return 'reviews'
  return 'requests'
}

export function MyTasksPage({ navigate, tab: asked = 'requests' }: { navigate: Navigate; tab?: TaskTab }) {
  const { summary, loaded } = useRenSpace()
  const entitlements = useEntitlements()
  const counters = useMyCounters()

  // The request a notification's link names, until the person picks a tab.
  const [item, setItem] = useState<string | null>(() => linkedItem('approvals', 'my-requests', 'my-tasks'))
  const [missed, setMissed] = useState<TaskTab[]>([])

  // The same rule the navigation used for the Approvals and Access Reviews entries.
  const offers: Record<TaskTab, boolean> = {
    requests: true,
    approvals: canSeePage('approvals', entitlements) && (hasCapability(summary, 'approvals') || item !== null),
    reviews: canSeePage('access-reviews', entitlements) && hasCapability(summary, 'accessReviews'),
  }
  const [chosen, setChosen] = useState<TaskTab>(asked)
  // Until the person's responsibilities are known, a tab other than My Requests can't be offered or
  // refused yet: wait, instead of loading My Requests and then the tab that was asked for.
  const waiting = !loaded && chosen !== 'requests'
  const tab: TaskTab = offers[chosen] ? chosen : 'requests'

  // Not on this tab: it may be on the other one (a request can be both asked for and decided by one person).
  const notHere = (on: TaskTab) => {
    const next = [...missed.filter((t) => t !== on), on]
    setMissed(next)
    const other: TaskTab = on === 'approvals' ? 'requests' : 'approvals'
    if (offers[other] && !next.includes(other)) setChosen(other)
  }
  const lost = item !== null && missed.length > 0 && (['requests', 'approvals'] as const).every((t) => missed.includes(t) || !offers[t])

  const tabs: CountTab<TaskTab>[] = [
    // The person's open requests, from the summary the navigation already loaded.
    { id: 'requests', label: 'My Requests', count: summary?.counters?.myRequests ?? 0 },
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
        <CountTabs label="My tasks" value={tab} onChange={(t) => {
            setItem(null)
            setChosen(t)
          }} tabs={tabs} />
      </div>
      {lost && (
        <Alert data-testid="linked-item-missing">
          <AlertTitle>Nothing to do on that request now</AlertTitle>
          <AlertDescription>
            The request you opened isn’t waiting for you. It may already have been decided, be waiting for someone else first, or
            belong to another person.
          </AlertDescription>
        </Alert>
      )}
      <EmbeddedPages>
        {waiting && <LoadingRows rows={3} />}
        {!waiting && tab === 'requests' && <MyRequestsPage navigate={navigate} item={item} onMissing={() => notHere('requests')} />}
        {/* My Requests has a section per type; everything on these two tabs is Workspace. */}
        {tab !== 'requests' && <TaskTypeHeader type="workspace" />}
        {tab === 'approvals' && <ApprovalsPage navigate={navigate} item={item} onMissing={() => notHere('approvals')} />}
        {tab === 'reviews' && <RenewalTasks navigate={navigate} />}
        {tab === 'reviews' && <AccessReviewsPage navigate={navigate} />}
      </EmbeddedPages>
    </div>
  )
}
