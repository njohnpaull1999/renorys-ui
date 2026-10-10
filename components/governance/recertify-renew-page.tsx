'use client'

/**
 * Recertify & renew — proof-of-concept preview.
 *
 * The owner's side of the lifecycle: a queue of sites whose certification is
 * due or whose lease is ending, and for the selected site, the attestation an
 * owner would give (recertification) and the decision on its future
 * (renewal). Before recertifying, the owner reviews who has access and can
 * change it. When the site is a Polaris workspace (matched on its site URL),
 * access is live: owners add and revoke people and groups through
 * `WorkspaceAccessPanel`, and the change reaches Microsoft 365 at once.
 * Otherwise removals are only staged (`site-access.tsx`). History is
 * illustrative and the review itself isn't submitted. Data:
 * `lib/mock/site-lifecycle.ts`.
 */

import { useEffect, useMemo, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  BarChart3,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  ExternalLink,
  MoreHorizontal,
  RefreshCcw,
  Settings2,
  ShieldCheck,
  Trash2,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { isApiConfigured, listWorkspaces } from '@/lib/api/client'
import type { ApiWorkspace } from '@/lib/api/types'
import { WorkspaceAccessPanel } from '@/components/workspace/workspace-access-panel'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ExportButton, ListPageHeader, SummaryCard } from '@/components/shared/list-page'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import { PrincipalIcon } from '@/components/workspace/principal-picker'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { ConceptIcon } from '@/lib/icons'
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
  type CertificationView,
  type RenewalView,
} from '@/lib/mock/site-lifecycle'
import { useLiveSites } from '@/components/governance/use-live-sites'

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

type QueueFilter = 'all' | 'soon'

/** Due within the renewal window: a lease ending soon, or certification due soon. */
const isDueSoon = (q: QueueItem) => q.renew.state === 'Renewal due' || q.cert.state === 'Due soon'

export function RecertifyRenewPage() {
  // The snapshot, minus sites since deleted in the tenant.
  const sites = useLiveSites()
  const queue = useMemo(
    () =>
      sites
        .map((s) => needsAttention(certification(s), renewal(s)))
        .filter((q): q is QueueItem => q !== null)
        .sort((a, b) => b.urgency - a.urgency || a.cert.site.name.localeCompare(b.cert.site.name)),
    [sites],
  )
  const certifiedCount = useMemo(() => sites.filter((s) => certification(s).state === 'Certified').length, [sites])
  const [filter, setFilter] = useState<QueueFilter>('all')
  const shown = filter === 'soon' ? queue.filter(isDueSoon) : queue
  const [selectedId, setSelectedId] = useState(queue[0]?.cert.site.id)
  const selected = shown.find((q) => q.cert.site.id === selectedId) ?? shown[0]
  const workspaces = useWorkspacesBySiteUrl()

  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <ListPageHeader
        icon={RefreshCcw}
        title="Recertify & Renew"
        description={`Sites waiting on their owners · as of ${formatDate(AS_OF)}`}
        actions={
          <ExportButton
            filename="recertify-renew.csv"
            header={['Site', 'URL', 'Division', 'Certification', 'Renewal', 'Why']}
            rows={shown.map((q) => [
              q.cert.site.name,
              q.cert.site.url,
              q.cert.site.division,
              q.cert.state,
              q.renew.state,
              q.reasons.join('; '),
            ])}
          />
        }
      />

      <PreviewNotice>
        Proof of concept. These are real sites from the tenant; which ones are due, and why, is illustrative. For
        sites that are RenOrisX workspaces, adding and revoking access is live and changes Microsoft 365 straight
        away. For other sites, removals are only staged. The review itself can’t be submitted yet.
      </PreviewNotice>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={CircleAlert}
          tone="danger"
          label="Needs attention"
          value={queue.length}
          hint="Overdue, lapsing or inactive sites"
          active={filter === 'all'}
          onClick={() => setFilter('all')}
        />
        <SummaryCard
          icon={CircleCheck}
          tone="info"
          label="Certified"
          value={certifiedCount}
          hint="Within their review cycle"
        />
        <SummaryCard
          icon={Clock3}
          tone="warning"
          label="Due soon"
          value={queue.filter(isDueSoon).length}
          hint={`Due within ${RENEWAL_WINDOW_DAYS} days`}
          active={filter === 'soon'}
          onClick={() => setFilter('soon')}
        />
        <SummaryCard icon={CalendarDays} tone="governance" label="Total sites" value={sites.length} hint="Across all divisions" />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <section aria-labelledby="queue-heading" className="flex min-w-0 flex-col rounded-xl border border-border/70 bg-card shadow-xs">
          <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
            <h2 id="queue-heading" className="flex items-center gap-2 text-base font-semibold text-foreground">
              Sites needing attention
              <span className="rounded-full bg-destructive-muted px-2 py-0.5 text-xs font-semibold text-destructive tabular-nums">
                {shown.length}
              </span>
            </h2>
            {filter !== 'all' && (
              <Button variant="ghost" size="sm" className="text-primary" onClick={() => setFilter('all')}>
                View all
              </Button>
            )}
          </div>
          <ul className="flex flex-col px-2 pb-2">
            {shown.map((q) => {
              const active = q.cert.site.id === selected?.cert.site.id
              const primary =
                q.cert.state !== 'Certified' && q.cert.state !== 'Not enrolled' ? (
                  <CertificationBadge state={q.cert.state} />
                ) : q.renew.state !== 'Healthy' && q.renew.state !== 'No lease' ? (
                  <RenewalBadge state={q.renew.state} />
                ) : null
              return (
                <li key={q.cert.site.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(q.cert.site.id)}
                    aria-pressed={active}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors duration-150',
                      active ? 'border-primary/35 bg-brand-muted/60' : 'border-transparent hover:bg-muted/50',
                    )}
                  >
                    <SharePointLogo className="size-8 shrink-0" aria-hidden /> {/* design-ok: site mark */}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-semibold text-foreground">{q.cert.site.name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {q.cert.site.division ?? 'No division'} · SharePoint
                      </span>
                    </span>
                    <span className="flex w-40 shrink-0 flex-col items-start gap-1">
                      {primary}
                      <span className="text-xs text-muted-foreground">{q.reasons[0]}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              )
            })}
            {shown.length === 0 && (
              <li className="px-3 py-8 text-center text-sm text-muted-foreground">Nothing due soon.</li>
            )}
          </ul>
        </section>

        {selected && (
          <ReviewPanel
            key={selected.cert.site.id}
            item={selected}
            workspace={workspaces.get(siteKey(selected.cert.site.url))}
          />
        )}
      </div>
    </div>
  )
}

const siteKey = (url: string) => url.trim().replace(/\/+$/, '').toLowerCase()

/** Polaris workspaces by site URL, so a site can use live access management. */
function useWorkspacesBySiteUrl() {
  const [byUrl, setByUrl] = useState<Map<string, ApiWorkspace>>(new Map())
  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    listWorkspaces(controller.signal)
      .then((all) =>
        setByUrl(new Map(all.filter((w) => w.siteUrl).map((w) => [siteKey(w.siteUrl!), w]))),
      )
      .catch(() => {
        // No match means the preview is shown, which is the right fallback.
      })
    return () => controller.abort()
  }, [])
  return byUrl
}

function ReviewPanel({ item, workspace }: { item: QueueItem; workspace?: ApiWorkspace }) {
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
      icon: ConceptIcon.archive,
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
  const [step, setStep] = useState<'access' | 'recertify' | 'renew'>('access')

  const renewNote =
    renew.state === 'Lease expired'
      ? `The lease ended ${-(renew.leaseDaysLeft ?? 0)} days ago — decide what happens to the site.`
      : renew.state === 'Renewal due'
        ? `The lease ends in ${renew.leaseDaysLeft} days (renewal window: ${RENEWAL_WINDOW_DAYS} days).`
        : renew.state === 'Inactive'
          ? `No activity for ${renew.inactiveDays} days — archiving is suggested.`
          : 'Choose how long to keep the site.'

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section className="flex flex-col rounded-xl border border-border/70 bg-card shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            <SharePointLogo className="size-10 shrink-0" aria-hidden /> {/* design-ok: site mark */}
            <div className="flex min-w-0 flex-col">
              <a
                href={site.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 text-lg font-semibold text-foreground hover:text-primary"
              >
                <span className="truncate">{site.name}</span>
                <ExternalLink className="size-4 shrink-0 text-primary" aria-hidden />
              </a>
              <span className="truncate text-xs text-muted-foreground">{site.url.replace('https://', '')}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {site.sensitivity && <SensitivityBadge sensitivity={site.sensitivity} />}
            <CertificationBadge state={cert.state} />
            <RenewalBadge state={renew.state} />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="outline" size="icon-sm" aria-label="Site actions" className="bg-card text-muted-foreground" />
                }
              >
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
                  <Settings2 />
                  Site settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => window.open(site.url, '_blank', 'noreferrer')}>
                  <ExternalLink />
                  Open site
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border/70 px-4 py-3 sm:grid-cols-4 2xl:grid-cols-7">
          <Fact label="Division" value={site.division ?? '—'} icon={Building2} />
          <Fact label="Owners" value={site.owners.join(', ')} avatar={site.owners[0]} />
          <Fact label="Created" value={formatDate(site.created)} icon={CalendarDays} />
          <Fact
            label="Last activity"
            value={`${formatDate(site.lastActivity)} · ${renew.inactiveDays}d ago`}
            icon={BarChart3}
            warn={renew.inactiveDays >= INACTIVE_DAYS}
          />
          <Fact
            label="Last certified"
            value={site.lastCertified ? formatDate(site.lastCertified) : 'Never'}
            icon={ShieldCheck}
          />
          <Fact
            label="Lease ends"
            value={site.leaseEnds ? formatDate(site.leaseEnds) : 'No lease'}
            icon={CalendarClock}
            warn={renew.state === 'Lease expired'}
          />
          <Fact
            label="Review cycle"
            value={cert.cadenceDays ? `Every ${cert.cadenceDays} days` : 'Not enrolled'}
            icon={Clock3}
          />
        </dl>
      </section>

      <section className="flex flex-col rounded-xl border border-border/70 bg-card shadow-xs">
        <nav aria-label="Review steps" className="flex gap-1 overflow-x-auto border-b border-border/70 px-3">
          {(
            [
              ['access', '1. Review access'],
              ['recertify', '2. Recertify'],
              ['renew', '3. Renew'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-current={step === id ? 'step' : undefined}
              onClick={() => setStep(id)}
              className={cn(
                'relative shrink-0 px-3.5 py-3 text-sm font-medium transition-colors duration-150',
                step === id ? 'text-primary' : 'text-foreground/75 hover:text-foreground',
              )}
            >
              {label}
              {step === id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />}
            </button>
          ))}
        </nav>

        <div className="flex flex-col gap-3 p-4">
          {step === 'access' && (
            <>
              <div className="flex flex-col gap-0.5">
                <h3 className="text-base font-semibold text-foreground">Who can reach this site</h3>
                <p className="text-[13px] text-muted-foreground">
                  {workspace
                    ? `Who can reach ${workspace.displayName}. Add anyone who needs access and revoke anyone who no longer does before you recertify. Changes apply straight away.`
                    : 'Review users and groups with access. Remove anyone who no longer needs access before you recertify.'}
                </p>
              </div>
              {workspace ? (
                <WorkspaceAccessPanel workspaceId={workspace.id} />
              ) : (
                <AccessReview site={site} staged={staged} onStage={stage} onUnstage={unstage} />
              )}
            </>
          )}

          {step === 'recertify' && (
            <>
              <div className="flex flex-col gap-0.5">
                <h3 className="text-base font-semibold text-foreground">Recertify</h3>
                <p className="text-[13px] text-muted-foreground">
                  Confirm each statement. Certifying resets the {cert.cadenceDays ?? 365}-day cycle.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {attestations.map((a) => {
                  const on = !!checks[a.id]
                  return (
                    <label
                      key={a.id}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                        on ? 'border-primary/35 bg-brand-muted/50' : 'border-border/80 hover:bg-muted/40',
                      )}
                    >
                      <Checkbox
                        checked={on}
                        onCheckedChange={(v) => setChecks((c) => ({ ...c, [a.id]: v === true }))}
                        className="mt-0.5"
                      />
                      <span className="flex flex-col gap-0.5">
                        <span className="text-sm font-medium text-foreground">{a.title}</span>
                        <span className="text-xs text-muted-foreground">{a.detail}</span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </>
          )}

          {step === 'renew' && (
            <>
              <div className="flex flex-col gap-0.5">
                <h3 className="text-base font-semibold text-foreground">Renew</h3>
                <p className="text-[13px] text-muted-foreground">{renewNote}</p>
              </div>
              <RadioGroup
                value={decision}
                onValueChange={(v) => setDecision(v as Decision)}
                aria-label="Renewal decision"
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {decisions.map((d) => {
                  const on = decision === d.id
                  return (
                    <label
                      key={d.id}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                        on ? 'border-primary/40 bg-brand-muted/50' : 'border-border/80 hover:bg-muted/40',
                      )}
                    >
                      <RadioGroupItem value={d.id} className="mt-0.5" />
                      <span className="flex flex-col gap-0.5">
                        <span className={cn('flex items-center gap-1.5 text-sm font-medium', d.tone ?? 'text-foreground')}>
                          <d.icon className="size-4" aria-hidden />
                          {d.title}
                        </span>
                        <span className="text-xs text-muted-foreground">{d.detail}</span>
                      </span>
                    </label>
                  )
                })}
              </RadioGroup>
            </>
          )}
        </div>
      </section>

      <StagedChanges site={site} staged={staged} onUnstage={unstage} onDiscard={() => setStaged(new Set())} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3 shadow-xs">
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
  avatar,
}: {
  label: string
  value: string
  warn?: boolean
  icon?: LucideIcon
  /** A person's name, shown as initials before the value. */
  avatar?: string
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('flex min-w-0 items-center gap-1.5 text-[13px]', warn ? 'font-semibold text-destructive' : 'font-medium text-foreground')}>
        {avatar ? (
          <PrincipalIcon kind="user" name={avatar} />
        ) : (
          Icon && <Icon className={cn('size-4 shrink-0', warn ? 'text-destructive' : 'text-muted-foreground')} aria-hidden />
        )}
        <span className="truncate">{value}</span>
      </dd>
    </div>
  )
}
