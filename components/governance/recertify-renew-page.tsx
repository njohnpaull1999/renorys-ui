'use client'

/**
 * Recertify & renew — proof-of-concept preview.
 *
 * The owner's side of the lifecycle: a queue of sites whose certification is
 * due or whose lease is ending, and for the selected site, the attestation an
 * owner would give (recertification) and the decision on its future
 * (renewal). Before recertifying, the owner reviews who has access and can
 * stage removals (`site-access.tsx`). Sites and access are real; history is
 * illustrative; nothing is submitted. Data: `lib/mock/site-lifecycle.ts`.
 */

import { useMemo, useState } from 'react'
import {
  Archive,
  CalendarPlus,
  Check,
  ExternalLink,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { SectionHeader } from '@/components/shared/section-header'
import { SensitivityBadge } from '@/components/shared/status-badge'
import {
  AccessReview,
  SiteSettingsSheet,
  StagedChanges,
} from '@/components/governance/site-access'
import {
  CertificationBadge,
  PREVIEW_ONLY,
  PreviewNotice,
  RenewalBadge,
} from '@/components/governance/lifecycle-badges'
import {
  AS_OF,
  INACTIVE_DAYS,
  RENEWAL_WINDOW_DAYS,
  certification,
  formatDate,
  renewal,
  sites,
  type CertificationView,
  type RenewalView,
} from '@/lib/mock/site-lifecycle'

interface QueueItem {
  cert: CertificationView
  renew: RenewalView
  reasons: string[]
  urgency: number
}

function needsAttention(cert: CertificationView, renew: RenewalView): QueueItem | null {
  const reasons: string[] = []
  let urgency = 0
  if (cert.state === 'Overdue') {
    reasons.push(`Certification lapsed ${-(cert.daysLeft ?? 0)} days ago`)
    urgency += 3
  } else if (cert.state === 'Due soon') {
    reasons.push(`Certification due in ${cert.daysLeft} days`)
    urgency += 2
  } else if (cert.state === 'Not certified') {
    reasons.push('Never certified')
    urgency += 2
  }
  if (renew.state === 'Lease expired') {
    reasons.push(`Lease ended ${-(renew.leaseDaysLeft ?? 0)} days ago`)
    urgency += 3
  } else if (renew.state === 'Renewal due') {
    reasons.push(`Lease ends in ${renew.leaseDaysLeft} days`)
    urgency += 2
  } else if (renew.state === 'Inactive') {
    reasons.push(`No activity for ${renew.inactiveDays} days`)
    urgency += 1
  }
  return reasons.length ? { cert, renew, reasons, urgency } : null
}

type Decision = 'renew-6' | 'renew-12' | 'archive' | 'delete'

export function RecertifyRenewPage() {
  const queue = useMemo(
    () =>
      sites
        .map((s) => needsAttention(certification(s), renewal(s)))
        .filter((q): q is QueueItem => q !== null)
        .sort((a, b) => b.urgency - a.urgency || a.cert.site.name.localeCompare(b.cert.site.name)),
    [],
  )
  const [selectedId, setSelectedId] = useState(queue[0]?.cert.site.id)
  const selected = queue.find((q) => q.cert.site.id === selectedId) ?? queue[0]

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <SectionHeader
        title="Recertify & renew"
        description={`Sites waiting on their owners · as of ${formatDate(AS_OF)}`}
      />

      <PreviewNotice>
        Proof of concept. These are real sites from the tenant; which ones are due, and
        why, is illustrative. People and groups with access are read from the tenant.
        Removals are only staged on this page — nothing is changed in Microsoft 365 and
        the review can’t be submitted.
      </PreviewNotice>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Needs attention</CardTitle>
            <CardDescription>
              {queue.length} sites · most urgent first
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-1.5 px-2">
            {queue.map((q) => {
              const active = q.cert.site.id === selected?.cert.site.id
              return (
                <button
                  key={q.cert.site.id}
                  onClick={() => setSelectedId(q.cert.site.id)}
                  aria-pressed={active}
                  className={cn(
                    'flex flex-col gap-1.5 rounded-lg border px-3 py-2.5 text-left transition-colors',
                    active
                      ? 'border-primary/30 bg-brand-muted/60'
                      : 'border-transparent hover:border-border hover:bg-muted/50',
                  )}
                >
                  <span className="truncate text-sm font-medium text-foreground">{q.cert.site.name}</span>
                  <span className="flex flex-wrap gap-1.5">
                    {q.cert.state !== 'Certified' && <CertificationBadge state={q.cert.state} />}
                    {q.renew.state !== 'Healthy' && q.renew.state !== 'No lease' && (
                      <RenewalBadge state={q.renew.state} />
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">{q.reasons.join(' · ')}</span>
                </button>
              )
            })}
          </CardContent>
        </Card>

        {selected && <ReviewPanel key={selected.cert.site.id} item={selected} />}
      </div>
    </div>
  )
}

function ReviewPanel({ item }: { item: QueueItem }) {
  const { cert, renew } = item
  const site = cert.site
  // Owner answers are held locally so the form can be explored; nothing is sent.
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  // Removals the owner has staged; applied with the review (never, here).
  const [staged, setStaged] = useState<Set<string>>(new Set())
  const [settingsOpen, setSettingsOpen] = useState(false)

  function stage(upn: string) {
    setStaged((prev) => new Set(prev).add(upn))
  }
  function unstage(upn: string) {
    setStaged((prev) => {
      const next = new Set(prev)
      next.delete(upn)
      return next
    })
  }
  const [decision, setDecision] = useState<Decision>(
    renew.state === 'Inactive' || renew.inactiveDays >= INACTIVE_DAYS ? 'archive' : 'renew-12',
  )

  const attestations = [
    {
      id: 'owners',
      title: 'Owners are correct',
      detail:
        site.owners.length === 1
          ? `${site.owners[0]} is the right person to own this site.`
          : `${site.owners.join(' and ')} are the right people to own this site.`,
    },
    {
      id: 'members',
      title: 'Members and guests reviewed',
      detail:
        staged.size > 0
          ? `Everyone left with access still needs it — ${staged.size} ${staged.size === 1 ? 'person is' : 'people are'} being removed (step 1).`
          : 'Everyone with access still needs it; leavers and finished guests are removed.',
    },
    {
      id: 'sensitivity',
      title: 'Classification still fits',
      detail: site.sensitivity
        ? `The content is still ${site.sensitivity}.`
        : 'This site has no classification yet — one must be chosen to enrol it.',
    },
    {
      id: 'sharing',
      title: 'Sharing is appropriate',
      detail: 'No anonymous links; external sharing only with approved domains.',
    },
  ]

  const decisions: { id: Decision; title: string; detail: string; icon: typeof CalendarPlus; tone?: string }[] = [
    { id: 'renew-6', title: 'Renew for 6 months', detail: 'Keep the site; ask again in 6 months.', icon: CalendarPlus },
    { id: 'renew-12', title: 'Renew for 12 months', detail: 'Keep the site; ask again in a year.', icon: CalendarPlus },
    {
      id: 'archive',
      title: 'Archive',
      detail: 'Make read-only and move out of everyday search. Can be restored.',
      icon: Archive,
    },
    {
      id: 'delete',
      title: 'Delete',
      detail: 'Remove after the retention period. Recoverable for 93 days.',
      icon: Trash2,
      tone: 'text-destructive',
    },
  ]

  const allChecked = attestations.every((a) => checks[a.id])

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="text-base">{site.name}</CardTitle>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                {site.url.replace('https://', '')}
                <ExternalLink className="size-3" aria-hidden />
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {site.sensitivity && <SensitivityBadge sensitivity={site.sensitivity} />}
              <CertificationBadge state={cert.state} />
              <RenewalBadge state={renew.state} />
              <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
                <Settings2 className="size-3.5" />
                Site settings
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <Fact label="Division" value={site.division ?? '—'} />
            <Fact label="Created" value={formatDate(site.created)} />
            <Fact
              label="Last certified"
              value={site.lastCertified ? formatDate(site.lastCertified) : 'Never'}
            />
            <Fact
              label="Certified until"
              value={cert.certifiedUntil ? formatDate(cert.certifiedUntil) : '—'}
              warn={cert.state === 'Overdue'}
            />
            <Fact label="Owners" value={site.owners.join(', ')} icon={Users} />
            <Fact label="Last activity" value={`${formatDate(site.lastActivity)} · ${renew.inactiveDays}d ago`} warn={renew.inactiveDays >= INACTIVE_DAYS} />
            <Fact
              label="Lease ends"
              value={site.leaseEnds ? formatDate(site.leaseEnds) : 'No lease'}
              warn={renew.state === 'Lease expired'}
            />
            <Fact
              label="Review cycle"
              value={cert.cadenceDays ? `Every ${cert.cadenceDays} days` : 'Not enrolled'}
            />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>1 · Review access</CardTitle>
          <CardDescription>
            Who can reach this site, and through which group. Remove anyone who no longer
            needs access before you recertify.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AccessReview site={site} staged={staged} onStage={stage} onUnstage={unstage} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2 · Recertify</CardTitle>
          <CardDescription>
            Confirm each statement. Certifying resets the {cert.cadenceDays ?? 365}-day cycle.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {attestations.map((a) => {
            const on = !!checks[a.id]
            return (
              <button
                key={a.id}
                role="checkbox"
                aria-checked={on}
                onClick={() => setChecks((c) => ({ ...c, [a.id]: !c[a.id] }))}
                className={cn(
                  'flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
                  on ? 'border-success-muted bg-success-muted/40' : 'border-border hover:bg-muted/50',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border',
                    on ? 'border-success bg-success text-success-foreground' : 'border-input bg-background',
                  )}
                >
                  {on && <Check className="size-3" />}
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{a.title}</span>
                  <span className="text-xs text-muted-foreground">{a.detail}</span>
                </span>
              </button>
            )
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3 · Renew</CardTitle>
          <CardDescription>
            {renew.state === 'Lease expired'
              ? `The lease ended ${-(renew.leaseDaysLeft ?? 0)} days ago — decide what happens to the site.`
              : renew.state === 'Renewal due'
                ? `The lease ends in ${renew.leaseDaysLeft} days (renewal window: ${RENEWAL_WINDOW_DAYS} days).`
                : renew.state === 'Inactive'
                  ? `No activity for ${renew.inactiveDays} days — archiving is suggested.`
                  : 'Choose how long to keep the site.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div role="radiogroup" aria-label="Renewal decision" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {decisions.map((d) => {
              const on = decision === d.id
              return (
                <button
                  key={d.id}
                  role="radio"
                  aria-checked={on}
                  onClick={() => setDecision(d.id)}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
                    on ? 'border-primary/40 bg-brand-muted/50' : 'border-border hover:bg-muted/50',
                  )}
                >
                  <d.icon className={cn('mt-0.5 size-4 shrink-0', d.tone ?? 'text-primary')} />
                  <span className="flex flex-col gap-0.5">
                    <span className={cn('text-sm font-medium', d.tone ?? 'text-foreground')}>{d.title}</span>
                    <span className="text-xs text-muted-foreground">{d.detail}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <StagedChanges
        site={site}
        staged={staged}
        onUnstage={unstage}
        onDiscard={() => setStaged(new Set())}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <p className="text-sm text-muted-foreground">
          {allChecked
            ? 'All statements confirmed.'
            : `${attestations.filter((a) => checks[a.id]).length} of ${attestations.length} statements confirmed.`}
          {staged.size > 0 && ` · ${staged.size} access ${staged.size === 1 ? 'change' : 'changes'} staged.`}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" disabled title={PREVIEW_ONLY}>
            Delegate to co-owner
          </Button>
          <Button disabled title={PREVIEW_ONLY}>
            Submit review
          </Button>
        </div>
      </div>

      <SiteSettingsSheet site={site} open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}

function Fact({
  label,
  value,
  warn,
  icon: Icon,
}: {
  label: string
  value: string
  warn?: boolean
  icon?: React.ComponentType<{ className?: string }>
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('flex items-center gap-1 text-sm', warn ? 'font-medium text-destructive' : 'text-foreground')}>
        {Icon && <Icon className="size-3.5 text-muted-foreground" />}
        {value}
      </dd>
    </div>
  )
}
