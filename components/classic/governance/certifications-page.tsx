'use client'
// Polaris Classic: the origin/master version of components/governance/certifications-page.tsx, kept for the Classic theme.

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
  Megaphone,
  Pencil,
  Search,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { SectionHeader } from '@/components/shared/section-header'
import { Stat } from '@/components/classic/shared/stat'
import { ToneBadge } from '@/components/classic/shared/status'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { SensitivityBadge } from '@/components/classic/shared/status-badge'
import {
  CertificationBadge,
  PREVIEW_ONLY,
  PreviewNotice,
} from '@/components/classic/governance/lifecycle-badges'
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

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <SectionHeader
        title="Certifications"
        description={`Which sites are certified, and until when · as of ${formatDate(AS_OF)}`}
        action={
          <Button disabled title={PREVIEW_ONLY}>
            <Megaphone data-icon="inline-start" />
            Launch campaign
          </Button>
        }
      />

      <PreviewNotice>
        Proof of concept. The sites are real — read from the tenant’s Microsoft 365
        groups — but their certification history is illustrative and nothing on this
        page is wired to the governance service. Buttons are shown disabled.
      </PreviewNotice>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Certified" value={counts.Certified} hint="Within their review cycle" />
        <Stat
          label={`Due in ${DUE_SOON_DAYS} days`}
          value={counts['Due soon']}
          tone={counts['Due soon'] ? 'warning' : undefined}
        />
        <Stat label="Overdue" value={counts.Overdue} tone={counts.Overdue ? 'danger' : undefined} />
        <Stat label="Never certified" value={counts['Not certified']} />
        <Stat label="Not enrolled" value={counts['Not enrolled']} hint="Not governed by RenOrisX" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <PolicyCard views={views} />
        <CampaignsCard />
      </div>

      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle>Sites</CardTitle>
              <CardDescription>
                Certification status and time remaining for every site in the tenant.
              </CardDescription>
            </div>
            <InputGroup className="w-full sm:w-64">
              <InputGroupAddon>
                <Search aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search sites, owners, divisions…"
                aria-label="Search sites"
              />
            </InputGroup>
          </div>
          <Tabs value={filter} onValueChange={(v) => setFilter(v as (typeof FILTERS)[number])}>
            <TabsList aria-label="Filter by status" className="flex-wrap">
              {FILTERS.map((f) => (
                <TabsTrigger key={f} value={f} className="px-2.5">
                  {f}
                  <span className="text-xs text-muted-foreground tabular-nums">{counts[f]}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Site</TableHead>
                <TableHead>Sensitivity</TableHead>
                <TableHead>Owners</TableHead>
                <TableHead>Last certified</TableHead>
                <TableHead>Certified until</TableHead>
                <TableHead className="min-w-44">Time remaining</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-4 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((v) => (
                <SiteRow key={v.site.id} view={v} />
              ))}
              {visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                    No sites match.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

function SiteRow({ view }: { view: CertificationView }) {
  const { site, state, certifiedUntil, daysLeft, remaining, cadenceDays } = view
  return (
    <TableRow>
      <TableCell className="pl-4">
        <div className="flex flex-col">
          <span className="font-medium text-foreground">{site.name}</span>
          <span className="max-w-72 truncate text-xs text-muted-foreground">
            {site.url.replace('https://', '')}
          </span>
        </div>
      </TableCell>
      <TableCell>
        {site.sensitivity ? (
          <SensitivityBadge sensitivity={site.sensitivity} />
        ) : (
          <span className="text-xs text-muted-foreground">Unclassified</span>
        )}
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">{site.owners.join(', ')}</TableCell>
      <TableCell>
        {site.lastCertified ? (
          <div className="flex flex-col">
            <span className="text-sm">{formatDate(site.lastCertified)}</span>
            <span className="text-xs text-muted-foreground">by {site.certifiedBy}</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Never</span>
        )}
      </TableCell>
      <TableCell className="text-sm">
        {certifiedUntil ? formatDate(certifiedUntil) : <span className="text-xs text-muted-foreground">—</span>}
      </TableCell>
      <TableCell>
        <TimeRemaining state={state} daysLeft={daysLeft} remaining={remaining} cadenceDays={cadenceDays} />
      </TableCell>
      <TableCell>
        <CertificationBadge state={state} />
      </TableCell>
      <TableCell className="pr-4 text-right">
        <Button variant="outline" size="sm" disabled title={PREVIEW_ONLY}>
          {state === 'Not enrolled' ? 'Enrol' : state === 'Certified' ? 'View' : 'Request review'}
        </Button>
      </TableCell>
    </TableRow>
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
    <Card>
      <CardHeader>
        <CardTitle>Certification policy</CardTitle>
        <CardDescription>POL-005 · how often each classification must be re-certified.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {order.map((s) => {
          const inScope = views.filter((v) => v.site.sensitivity === s).length
          return (
            <div
              key={s}
              className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
            >
              <div className="flex flex-col gap-1">
                <SensitivityBadge sensitivity={s} />
                <span className="text-xs text-muted-foreground">
                  {inScope} {inScope === 1 ? 'site' : 'sites'} in scope
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tabular-nums">Every {CADENCE_DAYS[s]} days</span>
                <Button variant="ghost" size="icon-sm" disabled title={PREVIEW_ONLY} aria-label={`Edit ${s} cadence`}>
                  <Pencil />
                </Button>
              </div>
            </div>
          )
        })}
        <div className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          <span>Reviewers: primary and secondary owner</span>
          <span>Reminders: 30, 14 and 3 days before lapse</span>
          <span>Escalation: division governance lead after 14 days overdue</span>
        </div>
      </CardContent>
    </Card>
  )
}

function CampaignsCard() {
  return (
    <Card className="xl:col-span-2">
      <CardHeader>
        <CardTitle>Review campaigns</CardTitle>
        <CardDescription>Groups of sites sent to their owners for certification together.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {campaigns.map((c) => {
          const pct = Math.round((c.completed / c.siteIds.length) * 100)
          return (
            <div key={c.id} className="flex flex-col gap-2 rounded-lg border border-border px-3 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{c.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {c.scope} · reviewers: {c.reviewers}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ToneBadge tone={c.status === 'Active' ? 'info' : 'neutral'}>{c.status}</ToneBadge>
                  <Button variant="outline" size="sm" disabled title={PREVIEW_ONLY}>
                    Manage
                  </Button>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Progress value={pct} aria-label={`${pct}% complete`} className="flex-1 gap-0" />
                <span className="w-40 text-right text-xs text-muted-foreground tabular-nums">
                  {c.completed} of {c.siteIds.length} sites certified
                </span>
              </div>
              <span className="text-xs text-muted-foreground">
                {formatDate(c.starts)} – {formatDate(c.ends)}
              </span>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
