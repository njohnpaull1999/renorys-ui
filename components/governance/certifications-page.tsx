'use client'

/**
 * Certifications — proof-of-concept preview.
 *
 * Which sites are certified, until when, and how the certification programme
 * (cadence policy and review campaigns) is managed. Sites are the tenant's
 * real Microsoft 365 group sites; certification history is illustrative and
 * no action does anything. Data: `lib/mock/site-lifecycle.ts`.
 */

import { useMemo, useState } from 'react'
import {
  Ban,
  CalendarDays,
  CircleAlert,
  CircleCheck,
  Clock3,
  FileText,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Search,
  ShieldCheck as ShieldCheckIcon,
  UsersRound,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { StatusIndicator } from '@/components/shared/status'
import { Progress } from '@/components/ui/progress'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import {
  ExportButton,
  FilterChips,
  ListPageHeader,
  SectionCardHeader,
  SummaryCard,
} from '@/components/shared/list-page'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import { PrincipalIcon } from '@/components/workspace/principal-picker'
import { SensitivityBadge } from '@/components/shared/status-badge'
import {
  CertificationBadge,
  PREVIEW_ONLY,
  PreviewNotice,
} from '@/components/governance/lifecycle-badges'
import {
  AS_OF,
  CADENCE_DAYS,
  DUE_SOON_DAYS,
  campaigns,
  certification,
  formatDate,
  type CertificationState,
  type CertificationView,
} from '@/lib/mock/site-lifecycle'
import { useLiveSites } from '@/components/governance/use-live-sites'
import type { Sensitivity } from '@/lib/view-models'

const FILTERS: ('All' | CertificationState)[] = [
  'All',
  'Overdue',
  'Due soon',
  'Not certified',
  'Certified',
  'Not enrolled',
]

// Most urgent first: overdue, then soonest to lapse, then never certified.
const ORDER: Record<CertificationState, number> = {
  Overdue: 0,
  'Due soon': 1,
  'Not certified': 2,
  Certified: 3,
  'Not enrolled': 4,
}

export function CertificationsPage() {
  // The snapshot, minus sites since deleted in the tenant.
  const sites = useLiveSites()
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All')
  const [query, setQuery] = useState('')

  const views = useMemo(
    () =>
      sites
        .map(certification)
        .sort(
          (a, b) =>
            ORDER[a.state] - ORDER[b.state] ||
            (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
            a.site.name.localeCompare(b.site.name),
        ),
    [sites],
  )

  const counts = useMemo(() => {
    const c = Object.fromEntries(FILTERS.map((f) => [f, 0])) as Record<string, number>
    for (const v of views) c[v.state] += 1
    c.All = views.length
    return c
  }, [views])

  const visible = views.filter(
    (v) =>
      (filter === 'All' || v.state === filter) &&
      (!query.trim() ||
        `${v.site.name} ${v.site.url} ${v.site.owners.join(' ')} ${v.site.division ?? ''}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  )

  const pick = (f: (typeof FILTERS)[number]) => setFilter((cur) => (cur === f ? 'All' : f))

  const columns: DataTableColumn<CertificationView>[] = [
    {
      id: 'site',
      header: 'Site',
      sortValue: (v) => v.site.name.toLowerCase(),
      className: 'min-w-[14rem]',
      cell: (v) => (
        <div className="flex items-center gap-2.5 py-1">
          <SharePointLogo className="size-7 shrink-0" aria-hidden /> {/* design-ok: site mark */}
          <div className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold text-foreground">{v.site.name}</span>
            <span className="max-w-64 truncate text-xs text-muted-foreground">{v.site.url.replace('https://', '')}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'sensitivity',
      header: 'Sensitivity',
      className: 'hidden lg:table-cell',
      cell: (v) =>
        v.site.sensitivity ? (
          <SensitivityBadge sensitivity={v.site.sensitivity} />
        ) : (
          <span className="text-xs text-muted-foreground">Unclassified</span>
        ),
    },
    {
      id: 'owners',
      header: 'Owners',
      className: 'hidden xl:table-cell',
      cell: (v) => (
        <span className="flex items-center gap-2">
          {v.site.owners[0] && <PrincipalIcon kind="user" name={v.site.owners[0]} />}
          <span className="text-[13px] text-foreground/85">{v.site.owners.join(', ')}</span>
        </span>
      ),
    },
    {
      id: 'last',
      header: 'Last certified',
      className: 'hidden md:table-cell',
      sortValue: (v) => (v.site.lastCertified ? new Date(v.site.lastCertified).getTime() : null),
      cell: (v) =>
        v.site.lastCertified ? (
          <span className="flex flex-col leading-tight">
            <span className="text-[13px] text-foreground">{formatDate(v.site.lastCertified)}</span>
            <span className="text-xs text-muted-foreground">by {v.site.certifiedBy}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Never</span>
        ),
    },
    {
      id: 'until',
      header: 'Certified until',
      className: 'hidden lg:table-cell',
      sortValue: (v) => (v.certifiedUntil ? v.certifiedUntil.getTime() : null),
      cell: (v) =>
        v.certifiedUntil ? (
          <span className="text-[13px] text-foreground">{formatDate(v.certifiedUntil)}</span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      id: 'remaining',
      header: 'Time remaining',
      className: 'min-w-44',
      sortValue: (v) => v.daysLeft,
      cell: (v) => (
        <TimeRemaining state={v.state} daysLeft={v.daysLeft} remaining={v.remaining} cadenceDays={v.cadenceDays} />
      ),
    },
    {
      id: 'status',
      header: 'Status',
      sortValue: (v) => ORDER[v.state],
      cell: (v) => <CertificationBadge state={v.state} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      className: 'w-[1%]',
      cell: (v) => (
        <span className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="bg-card" disabled title={PREVIEW_ONLY}>
            {v.state === 'Not enrolled' ? 'Enrol' : v.state === 'Certified' ? 'View' : 'Request review'}
          </Button>
          <Button variant="outline" size="icon-sm" className="bg-card" disabled title={PREVIEW_ONLY} aria-label={`More for ${v.site.name}`}>
            <MoreHorizontal />
          </Button>
        </span>
      ),
    },
  ]

  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <ListPageHeader
        icon={ShieldCheckIcon}
        title="Certifications"
        description={`Which sites are certified, and until when · as of ${formatDate(AS_OF)}`}
        actions={
          <Button size="lg" className="px-4" disabled title={PREVIEW_ONLY}>
            <Megaphone data-icon="inline-start" />
            Launch campaign
          </Button>
        }
      />

      <PreviewNotice>
        Proof of concept. The sites are real — read from the tenant’s Microsoft 365 groups — but their
        certification history is illustrative and nothing on this page is wired to the governance service. Buttons
        are shown disabled.
      </PreviewNotice>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5">
        <SummaryCard icon={CircleCheck} tone="success" label="Certified" value={counts.Certified} hint="Within their review cycle" active={filter === 'Certified'} onClick={() => pick('Certified')} />
        <SummaryCard icon={Clock3} tone="warning" label={`Due in ${DUE_SOON_DAYS} days`} value={counts['Due soon']} hint="Needs attention" active={filter === 'Due soon'} onClick={() => pick('Due soon')} />
        <SummaryCard icon={CircleAlert} tone="danger" label="Overdue" value={counts.Overdue} hint="Certification expired" active={filter === 'Overdue'} onClick={() => pick('Overdue')} />
        <SummaryCard icon={Ban} tone="neutral" label="Never certified" value={counts['Not certified']} hint="Not yet reviewed" active={filter === 'Not certified'} onClick={() => pick('Not certified')} />
        <SummaryCard icon={UsersRound} tone="governance" label="Not enrolled" value={counts['Not enrolled']} hint="Not governed by RenOrisX" active={filter === 'Not enrolled'} onClick={() => pick('Not enrolled')} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <PolicyCard views={views} />
        <CampaignsCard />
      </div>

      <section aria-labelledby="sites-heading" className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs">
        <SectionCardHeader
          id="sites-heading"
          icon={CalendarDays}
          title="Sites"
          description="Certification status and time remaining for every site in the tenant."
          actions={
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search sites, owners, divisions…"
                  aria-label="Search sites"
                  className="h-9 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 sm:w-64"
                />
              </div>
              <ExportButton
                filename="certifications.csv"
                header={['Site', 'URL', 'Sensitivity', 'Owners', 'Last certified', 'Certified until', 'Status']}
                rows={visible.map((v) => [
                  v.site.name,
                  v.site.url,
                  v.site.sensitivity,
                  v.site.owners.join('; '),
                  v.site.lastCertified,
                  v.certifiedUntil ? formatDate(v.certifiedUntil) : null,
                  v.state,
                ])}
              />
            </>
          }
        />
        <div className="px-4 pb-3">
          <FilterChips
            label="Filter by status"
            value={filter}
            onChange={setFilter}
            chips={FILTERS.map((f) => ({ id: f, label: f, count: counts[f] }))}
          />
        </div>
        <DataTable
          ariaLabel="Sites"
          columns={columns}
          rows={visible}
          rowKey={(v) => v.site.id}
          pageSize={20}
          alwaysShowCount
          countNoun="sites"
          empty="No sites match."
        />
      </section>
    </div>
  )
}

function TimeRemaining({
  state,
  daysLeft,
  remaining,
  cadenceDays,
}: Pick<CertificationView, 'state' | 'daysLeft' | 'remaining' | 'cadenceDays'>) {
  if (state === 'Not enrolled') {
    return <span className="text-xs text-muted-foreground">Not governed by RenOrisX</span>
  }
  if (daysLeft === null || remaining === null) {
    return (
      <span className="text-xs text-muted-foreground">
        No certification on record · {cadenceDays}-day cycle
      </span>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <Progress
        value={state === 'Overdue' ? 100 : Math.max(remaining * 100, 3)}
        aria-label={`${Math.round(remaining * 100)}% of the ${cadenceDays}-day certification period remaining`}
        className={cn('gap-0', progressTone[state])}
      />
      <span
        className={cn(
          'text-xs tabular-nums',
          state === 'Overdue' ? 'font-medium text-destructive' : 'text-muted-foreground',
        )}
      >
        {daysLeft < 0 ? `Lapsed ${-daysLeft} days ago` : `${daysLeft} of ${cadenceDays} days left`}
      </span>
    </div>
  )
}

// Status colour only where the bar is a status; a healthy bar stays neutral.
const progressTone: Partial<Record<CertificationState, string>> = {
  Overdue: '[&_[data-slot=progress-indicator]]:bg-destructive',
  'Due soon': '[&_[data-slot=progress-indicator]]:bg-warning',
  Certified: '[&_[data-slot=progress-indicator]]:bg-foreground/70',
}

function PolicyCard({ views }: { views: CertificationView[] }) {
  const order: Sensitivity[] = ['Strictly Confidential', 'Confidential', 'External Limited', 'Internal']
  return (
    <section className="flex flex-col rounded-xl border border-border/70 bg-card shadow-xs">
      <SectionCardHeader
        icon={FileText}
        title="Certification policy"
        description="POL-005 · how often each classification must be re-certified."
        actions={
          <Button variant="outline" size="sm" className="bg-card" disabled title={PREVIEW_ONLY}>
            <Pencil data-icon="inline-start" />
            Edit
          </Button>
        }
      />
      <div className="flex flex-col gap-3 px-4 pb-4">
        <ul className="divide-y divide-border/70 rounded-lg border border-border/70">
          {order.map((s) => {
            const inScope = views.filter((v) => v.site.sensitivity === s).length
            return (
              <li key={s} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="flex flex-col gap-1">
                  <SensitivityBadge sensitivity={s} />
                  <span className="text-xs text-muted-foreground">
                    {inScope} {inScope === 1 ? 'site' : 'sites'} in scope
                  </span>
                </div>
                <span className="text-sm font-semibold tabular-nums text-foreground">Every {CADENCE_DAYS[s]} days</span>
              </li>
            )
          })}
        </ul>
        <div className="flex flex-col gap-0.5 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          <span>Reviewers: primary and secondary owner</span>
          <span>Reminders: 30, 14 and 3 days before lapse</span>
          <span>Escalation: division governance lead after 14 days overdue</span>
        </div>
      </div>
    </section>
  )
}

function CampaignsCard() {
  return (
    <section className="flex flex-col rounded-xl border border-border/70 bg-card shadow-xs">
      <SectionCardHeader
        icon={Megaphone}
        title="Review campaigns"
        description="Groups of sites sent to their owners for certification together."
      />
      <ul className="flex flex-col gap-2 px-4 pb-4">
        {campaigns.map((c) => {
          const pct = Math.round((c.completed / c.siteIds.length) * 100)
          return (
            <li key={c.id} className="flex flex-col gap-2 rounded-lg border border-border/70 px-3 py-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-semibold text-foreground">{c.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {c.scope} · reviewers: {c.reviewers}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusIndicator tone={c.status === 'Active' ? 'success' : 'neutral'} pill>
                    {c.status}
                  </StatusIndicator>
                  <Button variant="outline" size="sm" className="bg-card" disabled title={PREVIEW_ONLY}>
                    Manage
                  </Button>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Progress value={pct} aria-label={`${pct}% complete`} className="flex-1 gap-0" />
                <span className="w-36 text-right text-xs text-muted-foreground tabular-nums">
                  {c.completed} of {c.siteIds.length} sites certified
                </span>
              </div>
              <span className="text-xs text-muted-foreground">
                {formatDate(c.starts)} – {formatDate(c.ends)}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
