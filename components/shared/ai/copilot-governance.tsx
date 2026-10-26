'use client'

/**
 * Copilot Governance: Overview, Access & Sharing, Copilot Notebooks, Data
 * Protection, Usage & Audit and Policy Violations. Live from the tenant when
 * the service is connected (synced hourly, or Sync now); figures Microsoft
 * doesn't expose are shown as unavailable, never as zero.
 */

import { useState, type ReactNode } from 'react'
import { ArrowRight, CircleAlert, CircleCheck, Eye, EyeOff, Loader2, RefreshCw } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useApi } from '@/hooks/use-api'
import {
  getCopilotAccess,
  getCopilotDataProtection,
  getCopilotNotebooks,
  getCopilotOverview,
  getCopilotUsage,
  getCopilotViolations,
  applyCopilotWorkspacePolicy,
  setCopilotSiteVisibility,
  syncCopilot,
} from '@/lib/api/copilot'
import { ApiError } from '@/lib/api/client'
import { BrandImage, type BrandArt } from '@/components/shared/brand-image'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

export function Frame({
  title,
  description,
  mark = 'copilot',
  children,
}: {
  title: string
  description: string
  /** The data source's note ("Test data: …"); no longer shown on the page. */
  note?: string
  mark?: BrandArt
  children: ReactNode
}) {
  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex items-start gap-3">
        <BrandImage name={mark} size={40} className="size-10" />
        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      {children}
    </div>
  )
}

export function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('flex min-w-0 flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs', className)}>
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  )
}

export function Stat({ value, label, sub, danger }: { value: ReactNode; label: string; sub?: string; danger?: boolean }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card px-4 py-3 shadow-xs">
      <p className="text-2xl font-semibold text-foreground tabular-nums">{value}</p>
      <p className="text-[13px] text-muted-foreground">{label}</p>
      {sub && <p className={cn('text-xs', danger ? 'text-destructive' : 'text-muted-foreground')}>{sub}</p>}
    </div>
  )
}

export function Bar({ value, max }: { value: number; max: number }) {
  return (
    <span className="block h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((value / Math.max(max, 1)) * 100)}%` }} />
    </span>
  )
}

export function Loading() {
  return <Skeleton className="h-40 w-full" />
}

export const n = (v: number) => v.toLocaleString('en-GB')
export const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
export const SEVERITY: Record<string, Tone> = { High: 'danger', Medium: 'warning', Low: 'neutral' }
const VSTATUS: Record<string, Tone> = { Open: 'danger', Investigating: 'warning', Resolved: 'success' }

export function Table({ head, children, min = 720 }: { head: string[]; children: ReactNode; min?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <thead>
          <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium first:pl-0">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

export const td = 'px-3 py-2.5 first:pl-0'

/* ---------------------------------------------------------------- live data helpers */

const STATUS_LABEL: Record<string, string> = {
  live: 'Live',
  error: 'Error',
  'not-connected': 'Not connected',
  'not-synced': 'Not synced',
  unsupported: 'Unsupported',
  pending: 'Running',
}
const STATUS_TONE: Record<string, Tone> = {
  live: 'success',
  error: 'danger',
  'not-connected': 'neutral',
  'not-synced': 'neutral',
  unsupported: 'neutral',
  pending: 'info',
}
const SOURCE_NAMES: Record<string, string> = {
  licences: 'Licences',
  usage: 'Usage reports',
  sites: 'SharePoint sites',
  audit: 'Interaction audit',
  notebooks: 'Notebooks',
  dlp: 'DLP',
  retention: 'Retention',
}

/** A figure, or "Unavailable" when Microsoft doesn't expose it to apps. */
const val = (v: number | null | undefined, suffix = '') => (v === null || v === undefined ? 'Unavailable' : `${n(v)}${suffix}`)

/** Where the page's data came from: when it was synced, each source's state, and Sync now. */
function SyncBar({
  data,
  onSynced,
}: {
  data: {
    source: string
    syncedAt?: string | null
    availability?: Record<string, { status: string; detail: string }>
    sampleSections?: string[]
  }
  onSynced: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Sample data (demo mode or no Microsoft 365 connection): nothing to synchronise, no banner.
  if (data.source !== 'live') return null
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card px-4 py-3 shadow-xs" data-testid="copilot-sync">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">
          {data.syncedAt ? `Synced from your tenant ${time(data.syncedAt)}.` : 'Not synchronised yet.'} Refreshes hourly.
        </span>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await syncCopilot()
              onSynced()
            } catch (c) {
              setError(c instanceof ApiError ? c.message : "Couldn't synchronise just now.")
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
          Sync now
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.entries(data.availability ?? {}).map(([key, part]) => (
          <span key={key} title={part.detail || undefined}>
            <ToneBadge tone={STATUS_TONE[part.status] ?? 'neutral'}>
              {SOURCE_NAMES[key] ?? key}: {STATUS_LABEL[part.status] ?? part.status}
            </ToneBadge>
          </span>
        ))}
      </div>
      {Object.entries(data.availability ?? {})
        .filter(([, p]) => p.status === 'error' || p.status === 'not-connected' || p.status === 'pending')
        .map(([key, p]) => (
          <p key={key} className="text-xs text-muted-foreground">
            {SOURCE_NAMES[key] ?? key}: {p.detail}
          </p>
        ))}
      {error && <p className="text-xs text-destructive">{error}</p>}
      {data.sampleSections && data.sampleSections.length > 0 && (
        <p className="rounded-md border border-warning/30 bg-warning-muted/40 px-3 py-2 text-xs text-foreground" data-testid="copilot-sample-note">
          <strong>Sample data, not from your tenant:</strong> {data.sampleSections.join(', ')}. Shown because live data
          for these couldn&apos;t be read; everything else on this page is live. Violations are never sample data.
        </p>
      )}
    </div>
  )
}

/** Set the site's SharePoint sharing to its RENORYS workspace policy (no guests). */
function ApplyPolicyButton({ siteUrl, onDone }: { siteUrl: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <span className="flex flex-col items-start gap-1">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await applyCopilotWorkspacePolicy(siteUrl)
            onDone()
          } catch (c) {
            setError(c instanceof ApiError ? c.message : "Couldn't apply it just now.")
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy && <Loader2 className="animate-spin" aria-hidden />}
        Apply workspace policy
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  )
}

/** Hide a site from Copilot (Restricted Content Discovery), or show it again. */
function VisibilityButton({ siteUrl, hidden, onDone }: { siteUrl: string; hidden: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <span className="flex flex-col items-start gap-1">
      <Button
        size="sm"
        variant={hidden ? 'outline' : 'default'}
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await setCopilotSiteVisibility(siteUrl, !hidden)
            onDone()
          } catch (c) {
            setError(c instanceof ApiError ? c.message : "Couldn't change it just now.")
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : hidden ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        {hidden ? 'Show to Copilot' : 'Hide from Copilot'}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  )
}

/* ---------------------------------------------------------------- overview */

export function CopilotOverviewPage({ navigate }: { navigate: Navigate }) {
  const { data, refresh } = useApi(getCopilotOverview)
  return (
    <Frame title="Copilot governance" description="Who uses Microsoft 365 Copilot, what it can reach, and whether its use stays within policy." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <SyncBar data={data} onSynced={refresh} />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Stat value={val(data.licensedUsers)} label="Licensed users" />
            <Stat value={val(data.activeUsers30d)} label="Active (30 days)" sub={data.adoptionPercent === null ? undefined : `${data.adoptionPercent}% adoption`} />
            <Stat value={val(data.labelCoveragePercent, '%')} label="Label coverage" sub="of SharePoint sites" />
            <Stat value={val(data.oversharedSites)} label="Overshared sites" danger={(data.oversharedSites ?? 0) > 0} sub={data.oversharedSites ? 'Copilot can reach them' : undefined} />
            <Stat value={data.openViolations} label="Open violations" sub={`${data.highViolations} high`} danger={data.highViolations > 0} />
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Card title="Readiness">
              <ul className="flex flex-col divide-y divide-border/60">
                {data.readiness.map((r) => (
                  <li key={r.check} className="flex items-start gap-3 py-2.5">
                    {r.ok ? (
                      <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
                    ) : (
                      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                        {r.check}
                        <ToneBadge tone={r.ok ? 'success' : 'warning'}>{STATUS_LABEL[r.state] ?? r.state}</ToneBadge>
                      </span>
                      <span className="text-xs text-muted-foreground">{r.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Copilot users by app (30 days)">
              {data.topApps.length === 0 ? (
                <p className="text-sm text-muted-foreground">No Copilot activity reported yet.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {data.topApps.map((a) => (
                    <li key={a.app} className="flex flex-col gap-1 text-sm">
                      <span className="flex justify-between"><span className="text-foreground">{a.app}</span><span className="text-muted-foreground tabular-nums">{n(a.interactions)}</span></span>
                      <Bar value={a.interactions} max={data.topApps[0].interactions} />
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                <Button size="sm" variant="outline" onClick={() => navigate('copilot-violations')}>Policy violations <ArrowRight data-icon="inline-end" /></Button>
                <Button size="sm" variant="outline" onClick={() => navigate('copilot-access')}>Access &amp; sharing <ArrowRight data-icon="inline-end" /></Button>
              </div>
            </Card>
          </div>
        </>
      )}
    </Frame>
  )
}

/* -------------------------------------------------------- access & sharing */

export function CopilotAccessPage(_: { navigate: Navigate }) {
  const { data, refresh } = useApi(getCopilotAccess)
  const live = data?.source === 'live'
  return (
    <Frame title="Access & sharing" description="Copilot licences, adoption by department, and the SharePoint content Copilot can reach through oversharing." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <SyncBar data={data} onSynced={refresh} />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={val(data.licences?.assigned)} label="Licences assigned" sub={data.licences?.sku} />
            <Stat value={val(data.licences?.available)} label="Licences available" />
            <Stat value={data.oversharedSites.length} label="Overshared sites" danger={data.oversharedSites.some((s) => s.risk === 'High')} />
            <Stat value={data.excludedSites.length} label="Hidden from Copilot" />
          </div>
          <Card title="Licences and adoption by department">
            {data.byDivision.length === 0 ? (
              <p className="text-sm text-muted-foreground">No licensed users reported.</p>
            ) : (
              <Table head={['Department', 'Licensed', 'Active (30 days)', 'Adoption']} min={560}>
                {data.byDivision.map((d) => (
                  <tr key={d.code} className="border-b border-border/60 last:border-0">
                    <td className={td}>{d.division}</td>
                    <td className={cn(td, 'tabular-nums')}>{d.licensed}</td>
                    <td className={cn(td, 'tabular-nums')}>{d.active30d}</td>
                    <td className={cn(td, 'w-48')}>
                      <span className="flex items-center gap-2"><Bar value={d.adoptionPercent} max={100} /><span className="w-10 text-right tabular-nums">{d.adoptionPercent}%</span></span>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card title="Overshared sites Copilot can reach">
            <p className="text-xs text-muted-foreground">
              Sites open to Everyone, guests or external sharing. Hiding a site from Copilot keeps it working for its members but
              stops Copilot and organisation-wide search surfacing it (Restricted Content Discovery).
            </p>
            {data.oversharedSites.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-foreground"><CircleCheck className="size-4 text-success" aria-hidden />No overshared sites found.</p>
            ) : (
              <Table head={['Site', 'Label', 'Open to', 'Risk', 'Owner', '']} min={900}>
                {data.oversharedSites.map((s) => (
                  <tr key={s.site} className="border-b border-border/60 last:border-0">
                    <td className={cn(td, 'font-medium text-foreground')}>
                      {s.title ?? s.site}
                      <div className="text-xs font-normal break-all text-muted-foreground">{s.site}</div>
                    </td>
                    <td className={td}>{s.label ? <ToneBadge tone="governance">{s.label}</ToneBadge> : <ToneBadge tone="warning">No label</ToneBadge>}</td>
                    <td className={cn(td, 'text-muted-foreground')}>
                      {s.audience}
                      {s.policyMismatch && (
                        <div className="mt-1">
                          <ToneBadge tone="danger">Workspace policy: no external sharing</ToneBadge>
                        </div>
                      )}
                    </td>
                    <td className={td}><ToneBadge tone={SEVERITY[s.risk]}>{s.risk}</ToneBadge></td>
                    <td className={cn(td, 'text-muted-foreground')}>{s.owner}</td>
                    <td className={td}>
                      {live && (
                        <span className="flex flex-col gap-2">
                          {s.policyMismatch && <ApplyPolicyButton siteUrl={s.site} onDone={refresh} />}
                          <VisibilityButton siteUrl={s.site} hidden={false} onDone={refresh} />
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card title="Hidden from Copilot">
            {data.excludedSites.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sites are hidden from Copilot.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {data.excludedSites.map((s) => (
                  <li key={s.site} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium break-all text-foreground">{s.site}</span>
                    <span className="flex items-center gap-3">
                      <span className="text-muted-foreground">{s.reason}{s.since ? ` · since ${date(s.since)}` : ''}</span>
                      {live && <VisibilityButton siteUrl={s.site} hidden onDone={refresh} />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </Frame>
  )
}

/* -------------------------------------------------------------- notebooks */

export function CopilotNotebooksPage(_: { navigate: Navigate }) {
  const { data, refresh } = useApi(getCopilotNotebooks)
  const rows = data?.notebooks ?? []
  const notice = data?.availability?.notebooks
  return (
    <Frame title="Copilot Notebooks" description="Notebooks people build with Copilot: what they reference, who they're shared with, and how they're labelled." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <SyncBar data={data} onSynced={refresh} />
          {notice?.status === 'unsupported' && rows.length === 0 ? (
            <Card title="Not available from Microsoft yet">
              <p className="text-sm text-foreground">{notice.detail}</p>
              <p className="text-xs text-muted-foreground">
                RENORYS won&apos;t show notebooks it can&apos;t verify, and won&apos;t report them as compliant.
              </p>
            </Card>
          ) : (
            <Card title="Notebooks">
              <Table head={['Notebook', 'Owner', 'Pages', 'References', 'Shared with', 'Sensitivity', 'Last modified']} min={860}>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-border/60 last:border-0">
                    <td className={cn(td, 'font-medium text-foreground')}>
                      {r.name}
                      {r.externalShared && <ToneBadge tone="danger" className="ml-2">External</ToneBadge>}
                    </td>
                    <td className={cn(td, 'text-muted-foreground')}>{r.owner}</td>
                    <td className={cn(td, 'tabular-nums')}>{r.pages}</td>
                    <td className={cn(td, 'tabular-nums')}>{r.references}</td>
                    <td className={cn(td, 'tabular-nums')}>{r.sharedWith || '—'}</td>
                    <td className={td}>{r.sensitivity ? <ToneBadge tone="governance">{r.sensitivity}</ToneBadge> : <ToneBadge tone="warning">Unlabelled</ToneBadge>}</td>
                    <td className={cn(td, 'text-muted-foreground')}>{date(r.lastModified)}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
        </>
      )}
    </Frame>
  )
}

/* -------------------------------------------------------- data protection */

export function CopilotDataProtectionPage(_: { navigate: Navigate }) {
  const { data, refresh } = useApi(getCopilotDataProtection)
  return (
    <Frame title="Data protection" description="Sensitivity labels, DLP for Copilot, retention and audit for Copilot interactions." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <SyncBar data={data} onSynced={refresh} />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={val(data.labelCoveragePercent, '%')} label="Label coverage" sub="of SharePoint sites" />
            <Stat
              value={data.dlpPolicy ? data.dlpPolicy.mode : 'Unable to verify'}
              label="DLP for Copilot"
              sub={data.dlpPolicy ? `${data.dlpPolicy.matches30d} matches · ${data.dlpPolicy.blocked30d} blocked (7 days)` : 'Not read yet: Sync now'}
            />
            <Stat
              value={data.referencedFiles ? n(data.referencedFiles.labelled + data.referencedFiles.unlabelled) : 'Unavailable'}
              label="Files Copilot referenced (7 days)"
              sub={data.referencedFiles ? `${n(data.referencedFiles.unlabelled)} unlabelled` : undefined}
              danger={(data.referencedFiles?.unlabelled ?? 0) > 0}
            />
            <Stat value={data.audit.enabled ? 'On' : 'Not read'} label="Interaction audit" sub={data.audit.retentionDays ? `${data.audit.retentionDays}-day retention` : undefined} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Sensitivity labels on sites">
              <Table head={['Label', 'Sites']} min={320}>
                {data.labels.map((l) => (
                  <tr key={l.label} className="border-b border-border/60 last:border-0">
                    <td className={td}>{l.label === 'No label' ? <ToneBadge tone="warning">No label</ToneBadge> : <ToneBadge tone="governance">{l.label}</ToneBadge>}</td>
                    <td className={cn(td, 'tabular-nums')}>{n(l.files)}</td>
                  </tr>
                ))}
              </Table>
            </Card>
            <Card title="DLP matches (7 days, from the audit log)" className="xl:col-span-2">
              {!data.dlpMatches || data.dlpMatches.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No DLP matches recorded. Policy settings can&apos;t be read by apps; this shows what your policies actually caught.
                  Audit can take up to an hour to show a new match.
                </p>
              ) : (
                <Table head={['Time', 'User', 'Where', 'Sensitive information', 'Policy', 'Outcome']} min={880}>
                  {data.dlpMatches.map((m, i) => (
                    <tr key={i} className="border-b border-border/60 last:border-0">
                      <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{time(m.time)}</td>
                      <td className={td}>{m.user}</td>
                      <td className={td}>{m.workload ?? '—'}</td>
                      <td className={td}>{m.types.join(', ') || '—'}</td>
                      <td className={cn(td, 'text-muted-foreground')}>{m.policies.join(', ') || '—'}</td>
                      <td className={td}><ToneBadge tone={m.blocked ? 'danger' : 'warning'}>{m.blocked ? 'Blocked' : 'Matched'}</ToneBadge></td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
            <Card title="Recommendations">
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-foreground">
                {data.recommendations.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
              <a className="text-sm text-primary hover:underline" href="https://purview.microsoft.com/datalossprevention/policies" target="_blank" rel="noreferrer">
                Open DLP policies in Microsoft Purview
              </a>
            </Card>
          </div>
        </>
      )}
    </Frame>
  )
}

/* ------------------------------------------------------------ usage & audit */

export function CopilotUsagePage(_: { navigate: Navigate }) {
  const { data, refresh } = useApi(getCopilotUsage)
  const max = Math.max(1, ...(data?.activeUsersDaily.map((d) => d.activeUsers) ?? [1]))
  return (
    <Frame title="Usage & audit" description="Daily Copilot activity, use by app, and the Copilot interaction audit trail (who, when, which app and which files: never prompt text)." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <SyncBar data={data} onSynced={refresh} />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card title="Active users per day">
              {data.activeUsersDaily.length === 0 ? (
                <p className="text-sm text-muted-foreground">No daily activity reported yet.</p>
              ) : (
                <div className="flex h-40 items-end gap-1.5" role="img" aria-label="Active users per day">
                  {data.activeUsersDaily.map((d) => (
                    <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${date(d.date)}: ${d.activeUsers} active users`}>
                      <span className="w-full rounded-t-md bg-primary/80" style={{ height: `${(d.activeUsers / max) * 100}%` }} />
                      <span className="text-[10px] text-muted-foreground">{d.date.slice(8, 10)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card title="Copilot users by app (30 days)">
              {data.byApp.length === 0 ? (
                <p className="text-sm text-muted-foreground">No Copilot activity reported yet.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {data.byApp.map((a) => (
                    <li key={a.app} className="flex flex-col gap-1 text-sm">
                      <span className="flex justify-between"><span>{a.app}</span><span className="text-muted-foreground tabular-nums">{n(a.interactions)}</span></span>
                      <Bar value={a.interactions} max={data.byApp[0].interactions} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <Card title="Audit trail (7 days)">
            {data.auditEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">No Copilot interactions recorded yet, or the audit query is still running.</p>
            ) : (
              <Table head={['Time', 'User', 'App', 'Action', 'Resources', 'Sensitivity']} min={820}>
                {data.auditEvents.map((e, i) => (
                  <tr key={i} className="border-b border-border/60 last:border-0">
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{time(e.time)}</td>
                    <td className={td}>{e.user}</td>
                    <td className={td}>{e.app}</td>
                    <td className={cn(td, e.action === 'Jailbreak attempt' ? 'text-destructive' : 'text-muted-foreground')}>{e.action}</td>
                    <td className={td}>{e.resources}</td>
                    <td className={td}>{e.sensitivity ? <ToneBadge tone="governance">{e.sensitivity}</ToneBadge> : '—'}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}
    </Frame>
  )
}

/* ---------------------------------------------------------- policy violations */

export function CopilotViolationsPage({ navigate }: { navigate: Navigate }) {
  const { data, refresh } = useApi(getCopilotViolations)
  const rows = data?.violations ?? []
  const live = data?.source === 'live'
  return (
    <Frame title="Copilot policy violations" description="Copilot oversharing, sensitive-content use, jailbreak attempts and unused licences (rules CP-001 to CP-005)." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <SyncBar data={data} onSynced={refresh} />
          <div className="grid grid-cols-3 gap-3">
            <Stat value={rows.filter((r) => r.severity === 'High').length} label="High" danger={rows.some((r) => r.severity === 'High')} />
            <Stat value={rows.filter((r) => r.severity === 'Medium').length} label="Medium" />
            <Stat value={rows.filter((r) => r.severity === 'Low').length} label="Low" />
          </div>
          <Card title="Violations">
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {live ? 'No violations in what RENORYS could read. Sources marked unavailable above are not checked.' : 'No violations.'}
              </p>
            ) : (
              <Table head={['Rule', 'Subject', 'Owner', 'Severity', 'Detected', 'Fix', '']} min={1060}>
                {rows.map((v) => (
                  <tr key={v.id} className="border-b border-border/60 last:border-0">
                    <td className={cn(td, 'font-medium text-foreground')}>{v.rule}</td>
                    <td className={td}>{v.subject}</td>
                    <td className={cn(td, 'text-muted-foreground')}>{v.owner}</td>
                    <td className={td}><ToneBadge tone={SEVERITY[v.severity]}>{v.severity}</ToneBadge></td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{date(v.detected)}</td>
                    <td className={td}>
                      {/* Where to remove the violation: the agent, or the site in Access & Sharing. */}
                      {v.id.startsWith('CP-008') || v.id.startsWith('CP-009') || v.subject.startsWith('Agent:') ? (
                        <Button size="sm" variant="outline" onClick={() => navigate('agent-findings')}>
                          Open agent
                        </Button>
                      ) : v.subject.startsWith('Site:') || v.siteUrl ? (
                        <Button size="sm" variant="outline" onClick={() => navigate('copilot-access')}>
                          Open site
                        </Button>
                      ) : v.subject.startsWith('User:') ? (
                        <Button size="sm" variant="outline" onClick={() => navigate('copilot-access')}>
                          Open licences
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => navigate('copilot-usage')}>
                          Open audit
                        </Button>
                      )}
                    </td>
                    <td className={td}>
                      {live && v.siteUrl && v.rule.startsWith('CP-007') ? (
                        <ApplyPolicyButton siteUrl={v.siteUrl} onDone={refresh} />
                      ) : live && v.siteUrl ? (
                        <VisibilityButton siteUrl={v.siteUrl} hidden={false} onDone={refresh} />
                      ) : (
                        <ToneBadge tone={VSTATUS[v.status]}>{v.status}</ToneBadge>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}
    </Frame>
  )
}
