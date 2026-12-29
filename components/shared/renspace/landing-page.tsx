'use client'

/**
 * RenSpace, the landing page (both themes): the person's own workspace
 * governance at a glance. Their workspaces, their open requests, and what is
 * waiting on them, with the common tasks one step away.
 *
 * Every figure comes from `/me/renspace`, which the server builds from the
 * same sources as the pages each card opens, scoped to the person: there is no
 * tenant-wide count here. A card or list for a responsibility the person
 * doesn't hold (approvals, reviews) isn't drawn at all, not drawn empty.
 */

import { useEffect } from 'react'
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  FolderPlus,
  ListChecks,
  Search,
  Settings,
  ShieldCheck,
  UserPlus,
  type LucideIcon,
} from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'
import { isApiConfigured } from '@/lib/api/client'
import type { RenSpaceItem, RenSpaceSummary } from '@/lib/api/renspace'
import { RENSPACE, openMyWorkspacesOn } from '@/lib/renspace'
import { setLifecycleTarget } from '@/lib/lifecycle-target'
import { forgetRenSpace, useRenSpace } from '@/hooks/use-renspace'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { MetricTile } from '@/components/shared/metric-tile'
import { Panel } from '@/components/shared/panel'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { RenSpaceFooter, RenSpaceLettering } from '@/components/shared/renspace/brand'

/** The lifecycle, as the brand states it. Words with an icon each: a statement, not a menu. */
const LIFECYCLE: Record<(typeof RENSPACE.lifecycle)[number], LucideIcon> = {
  Create: FolderPlus,
  Request: Search,
  Approve: ClipboardCheck,
  Manage: Settings,
  Recertify: ListChecks,
  Govern: ShieldCheck,
}

const TONES: ReadonlySet<string> = new Set(['success', 'warning', 'danger', 'info', 'governance', 'neutral'])
const asTone = (t: string): Tone => (TONES.has(t) ? (t as Tone) : 'neutral')

export function RenSpaceLandingPage({ navigate }: { navigate: Navigate }) {
  const { summary, loaded } = useRenSpace()
  // The navigation read this once at page load; opening the landing page reads it again.
  useEffect(() => {
    forgetRenSpace()
  }, [])

  const caps = summary?.capabilities
  const openWorkspaces = (view: string) => {
    openMyWorkspacesOn(view)
    navigate('my-workspaces')
  }

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5" data-testid="renspace-landing">
      <Hero
        navigate={navigate}
        // Without an API (local demo) every task is offered, as every page is.
        canCreate={!isApiConfigured || !!caps?.createWorkspace}
      />

      {!loaded && <Skeleton className="h-20 w-full" />}
      {loaded && isApiConfigured && !summary && (
        <p className="rounded-lg border border-destructive/40 bg-card px-4 py-3 text-sm text-destructive" role="alert">
          Your Workspaces summary couldn’t be loaded just now. The pages in the navigation still work.
        </p>
      )}

      {summary && (
        <>
          <section aria-label="Your workspaces and requests" className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
            <MetricTile
              icon={I.workspaces}
              tone="info"
              label="My workspaces"
              value={summary.counters.myWorkspaces}
              hint="Own, co-own or can open"
              onSelect={() => openWorkspaces('all')}
              testId="renspace-card-my-workspaces"
            />
            <MetricTile
              icon={I.workspaces}
              tone="info"
              label="Sites I own"
              value={summary.counters.sitesOwned}
              onSelect={() => openWorkspaces('sites-owned')}
              testId="renspace-card-sites-owned"
            />
            <MetricTile
              icon={I.people}
              tone="info"
              label="Teams I own"
              value={summary.counters.teamsOwned}
              onSelect={() => openWorkspaces('teams-owned')}
              testId="renspace-card-teams-owned"
            />
            <MetricTile
              icon={ClipboardList}
              tone="neutral"
              label="My requests"
              value={summary.counters.myRequests}
              hint="Open"
              onSelect={() => navigate('my-requests')}
              testId="renspace-card-my-requests"
            />
            <MetricTile
              icon={ListChecks}
              tone={summary.counters.actionsRequired > 0 ? 'warning' : 'success'}
              label="Actions required"
              value={summary.counters.actionsRequired}
              hint={summary.counters.actionsRequired > 0 ? 'Waiting on you' : 'Nothing waiting on you'}
              onSelect={() => document.getElementById('renspace-actions')?.scrollIntoView({ block: 'start' })}
              testId="renspace-card-actions-required"
            />
          </section>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <ActionsRequired summary={summary} navigate={navigate} />
            <Panel
              title="Outstanding requests"
              description="What you’ve asked for that isn’t finished yet."
              flush
              testId="renspace-requests"
              action={<ViewAll onClick={() => navigate('my-requests')} />}
            >
              <ItemList items={summary.requests} navigate={navigate} empty="You have no open requests." />
            </Panel>
            {caps?.approvals && (
              <Panel
                title="Pending approvals"
                description="Requests waiting for your decision."
                flush
                testId="renspace-approvals"
                action={<ViewAll onClick={() => navigate('approvals')} />}
              >
                <ItemList items={summary.approvals} navigate={navigate} empty="Nothing is waiting for your decision." />
              </Panel>
            )}
            {caps?.accessReviews && (
              <Panel
                title="Access reviews requiring action"
                description="Workspaces whose access is due for your review."
                flush
                testId="renspace-reviews"
                action={<ViewAll onClick={() => navigate('access-reviews')} />}
              >
                <ItemList items={summary.reviews} navigate={navigate} empty="No access review is due." />
              </Panel>
            )}
          </div>
        </>
      )}

      <RenSpaceFooter className="mt-auto pt-2" />
    </div>
  )
}

/** The branded band: name, attribution, tagline, what the service does, and the common tasks. */
function Hero({ navigate, canCreate }: { navigate: Navigate; canCreate: boolean }) {
  return (
    <section
      aria-label={RENSPACE.name}
      className="flex flex-col gap-4 rounded-lg bg-rs-navy-deep px-5 py-4 text-rs-dark-text md:px-6"
      data-testid="renspace-hero"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex items-baseline gap-2">
            <RenSpaceLettering tone="dark" className="text-2xl leading-7" />
            <span className="text-xs text-rs-dark-muted">{RENSPACE.attribution}</span>
          </p>
          <h1 className="text-xl leading-7 font-semibold tracking-tight">{RENSPACE.tagline}</h1>
          <p className="max-w-2xl text-sm text-rs-dark-muted">{RENSPACE.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <Button onClick={() => navigate('create-workspace')} data-testid="renspace-create">
              <FolderPlus aria-hidden />
              Create workspace
            </Button>
          )}
          <Button
            variant="outline"
            className="border-rs-dark-border bg-rs-dark-surface text-rs-dark-text hover:bg-rs-navy-secondary hover:text-rs-dark-text"
            onClick={() => navigate('find-access')}
            data-testid="renspace-find-access"
          >
            <Search aria-hidden />
            Find &amp; request access
          </Button>
          <Button
            variant="outline"
            className="border-rs-dark-border bg-rs-dark-surface text-rs-dark-text hover:bg-rs-navy-secondary hover:text-rs-dark-text"
            onClick={() => {
              setLifecycleTarget('guest-users', 'new')
              navigate('guest-users')
            }}
            data-testid="renspace-ask-guest"
          >
            <UserPlus aria-hidden />
            Ask for a guest
          </Button>
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 border-t border-rs-dark-border pt-3" aria-label="The workspace lifecycle">
        {RENSPACE.lifecycle.map((stage) => {
          const Icon = LIFECYCLE[stage]
          return (
            <li key={stage} className="flex items-center gap-1.5 text-sm">
              <Icon className="size-4 text-rs-cyan" aria-hidden />
              {stage}
            </li>
          )
        })}
        <li className="ml-auto hidden text-xs text-rs-dark-muted lg:block">{RENSPACE.ownership}</li>
      </ul>
    </section>
  )
}

function ViewAll({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="text-primary" onClick={onClick}>
      View all <ArrowRight aria-hidden />
    </Button>
  )
}

interface ActionRow {
  key: string
  label: string
  count: number | undefined
  view: string
  tone: Tone
}

/** What is waiting on the person, by kind. Its rows add up to the "Actions required" card. */
function ActionsRequired({ summary, navigate }: { summary: RenSpaceSummary; navigate: Navigate }) {
  const c = summary.counters
  const rows: ActionRow[] = [
    { key: 'approvals', label: 'Requests waiting for your decision', count: c.pendingApprovals, view: 'approvals', tone: 'warning' },
    { key: 'reviews', label: 'Access reviews due', count: c.reviewsDue, view: 'access-reviews', tone: 'governance' },
    { key: 'certifications', label: 'Workspace certifications due', count: c.certificationsDue, view: 'certifications', tone: 'governance' },
    { key: 'violations', label: 'Policy violations on your workspaces', count: c.violations, view: 'policy-violations', tone: 'danger' },
    { key: 'information', label: 'Your requests that need more information', count: c.informationRequested, view: 'my-requests', tone: 'warning' },
  ]
  // A kind the person has no responsibility for has no count at all; one with nothing waiting isn't listed.
  const waiting = rows.filter((r) => (r.count ?? 0) > 0)
  return (
    <Panel
      title="Actions required"
      description="Everything waiting on you, across your workspaces."
      flush
      testId="renspace-actions"
    >
      <div id="renspace-actions" className="scroll-mt-16">
        {waiting.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">Nothing is waiting on you.</p>
        ) : (
          <ul className="divide-y divide-border/60 border-t border-border/60">
            {waiting.map((r) => (
              <li key={r.key}>
                <button
                  type="button"
                  onClick={() => navigate(r.view)}
                  data-testid={`renspace-action-${r.key}`}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0 flex-1 truncate text-foreground">{r.label}</span>
                  <ToneBadge tone={r.tone} className="tabular-nums">
                    {r.count}
                  </ToneBadge>
                  <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  )
}

function ItemList({ items, navigate, empty }: { items: RenSpaceItem[]; navigate: Navigate; empty: string }) {
  if (items.length === 0) return <p className="px-4 pb-4 text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="divide-y divide-border/60 border-t border-border/60">
      {items.map((it) => (
        <li key={it.id}>
          <button
            type="button"
            onClick={() => {
              if (it.target && (it.view === 'guest-renewal' || it.view === 'workspace-renewal')) setLifecycleTarget(it.view, it.target)
              navigate(it.view)
            }}
            className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium text-foreground">{it.title}</span>
              {it.subtitle && <span className="truncate text-xs text-muted-foreground">{it.subtitle}</span>}
            </span>
            {it.status && <ToneBadge tone={asTone(it.tone)}>{it.status}</ToneBadge>}
          </button>
        </li>
      ))}
    </ul>
  )
}
