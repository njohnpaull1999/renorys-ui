'use client'

/**
 * Copilot Governance: Overview, Access & Sharing, Copilot Notebooks, Data
 * Protection, Usage & Audit and Policy Violations. Test data until the
 * Microsoft 365 connections exist; every page says so.
 */

import type { ReactNode } from 'react'
import { ArrowRight, CircleAlert, CircleCheck, FlaskConical } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useApi } from '@/hooks/use-api'
import {
  getCopilotAccess,
  getCopilotDataProtection,
  getCopilotNotebooks,
  getCopilotOverview,
  getCopilotUsage,
  getCopilotViolations,
} from '@/lib/api/copilot'
import { BrandImage, type BrandArt } from '@/components/shared/brand-image'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

export function Frame({
  title,
  description,
  note,
  mark = 'copilot',
  children,
}: {
  title: string
  description: string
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
      {note && (
        <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-muted/50 px-3 py-2 text-sm text-foreground" data-testid="copilot-test-data">
          <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          {note}
        </p>
      )}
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

/* ---------------------------------------------------------------- overview */

export function CopilotOverviewPage({ navigate }: { navigate: Navigate }) {
  const { data } = useApi(getCopilotOverview)
  return (
    <Frame title="Copilot governance" description="Who uses Microsoft 365 Copilot, what it can reach, and whether its use stays within policy." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat value={n(data.licensedUsers)} label="Licensed users" />
            <Stat value={n(data.activeUsers30d)} label="Active (30 days)" sub={`${data.adoptionPercent}% adoption`} />
            <Stat value={data.notebooks} label="Copilot Notebooks" sub={`${data.sharedNotebooks} shared`} />
            <Stat value={`${data.labelCoveragePercent}%`} label="Label coverage" sub="of content Copilot referenced" />
            <Stat value={data.oversharedSites} label="High-risk overshared sites" danger={data.oversharedSites > 0} sub={data.oversharedSites ? 'Copilot can reach them' : undefined} />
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
                        <ToneBadge tone={r.ok ? 'success' : 'warning'}>{r.state}</ToneBadge>
                      </span>
                      <span className="text-xs text-muted-foreground">{r.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="Most used apps (30 days)">
              <ul className="flex flex-col gap-3">
                {data.topApps.map((a) => (
                  <li key={a.app} className="flex flex-col gap-1 text-sm">
                    <span className="flex justify-between"><span className="text-foreground">{a.app}</span><span className="text-muted-foreground tabular-nums">{n(a.interactions)}</span></span>
                    <Bar value={a.interactions} max={data.topApps[0].interactions} />
                  </li>
                ))}
              </ul>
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
  const { data } = useApi(getCopilotAccess)
  return (
    <Frame title="Access & sharing" description="Copilot licences, adoption by division, and the content Copilot can reach through oversharing." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={n(data.licences.assigned)} label="Licences assigned" sub={data.licences.sku} />
            <Stat value={n(data.licences.available)} label="Licences available" />
            <Stat value={data.restrictedSearch.enabled ? 'On' : 'Off'} label="Restricted SharePoint Search" sub={data.restrictedSearch.enabled ? `${data.restrictedSearch.allowedSites} allowed sites` : 'All reachable sites'} danger={!data.restrictedSearch.enabled} />
            <Stat value={data.excludedSites.length} label="Sites excluded from Copilot" />
          </div>
          <Card title="Licences and adoption by division">
            <Table head={['Division', 'Licensed', 'Active (30 days)', 'Adoption']} min={560}>
              {data.byDivision.map((d) => (
                <tr key={d.code} className="border-b border-border/60 last:border-0">
                  <td className={td}>{d.division} <span className="text-muted-foreground">({d.code})</span></td>
                  <td className={cn(td, 'tabular-nums')}>{d.licensed}</td>
                  <td className={cn(td, 'tabular-nums')}>{d.active30d}</td>
                  <td className={cn(td, 'w-48')}>
                    <span className="flex items-center gap-2"><Bar value={d.adoptionPercent} max={100} /><span className="w-10 text-right tabular-nums">{d.adoptionPercent}%</span></span>
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Overshared sites Copilot can reach">
            <p className="text-xs text-muted-foreground">{data.restrictedSearch.detail}</p>
            <Table head={['Site', 'Shared with', 'Files', 'Sensitive files', 'Risk', 'Owner']}>
              {data.oversharedSites.map((s) => (
                <tr key={s.site} className="border-b border-border/60 last:border-0">
                  <td className={cn(td, 'font-medium text-foreground')}>{s.site}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{s.audience}</td>
                  <td className={cn(td, 'tabular-nums')}>{n(s.files)}</td>
                  <td className={cn(td, 'tabular-nums', s.sensitiveFiles && 'text-destructive')}>{s.sensitiveFiles}</td>
                  <td className={td}><ToneBadge tone={SEVERITY[s.risk]}>{s.risk}</ToneBadge></td>
                  <td className={cn(td, 'text-muted-foreground')}>{s.owner}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Excluded from Copilot">
            <ul className="flex flex-col gap-1.5 text-sm">
              {data.excludedSites.map((s) => (
                <li key={s.site} className="flex flex-wrap justify-between gap-2"><span className="font-medium text-foreground">{s.site}</span><span className="text-muted-foreground">{s.reason} · since {date(s.since)}</span></li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </Frame>
  )
}

/* -------------------------------------------------------------- notebooks */

export function CopilotNotebooksPage(_: { navigate: Navigate }) {
  const { data } = useApi(getCopilotNotebooks)
  const rows = data?.notebooks ?? []
  return (
    <Frame title="Copilot Notebooks" description="Notebooks people build with Copilot: what they reference, who they're shared with, and how they're labelled." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={rows.length} label="Notebooks" />
            <Stat value={rows.filter((r) => r.sharedWith > 0).length} label="Shared" />
            <Stat value={rows.filter((r) => r.externalShared).length} label="Shared externally" danger={rows.some((r) => r.externalShared)} />
            <Stat value={rows.filter((r) => !r.sensitivity).length} label="Unlabelled" danger={rows.some((r) => !r.sensitivity)} />
          </div>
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
        </>
      )}
    </Frame>
  )
}

/* -------------------------------------------------------- data protection */

export function CopilotDataProtectionPage(_: { navigate: Navigate }) {
  const { data } = useApi(getCopilotDataProtection)
  return (
    <Frame title="Data protection" description="Sensitivity labels, DLP for Copilot, retention and audit for Copilot interactions." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={`${data.labelCoveragePercent}%`} label="Label coverage" sub={`${n(data.referencedFiles.unlabelled)} unlabelled files referenced`} danger />
            <Stat value={data.dlpPolicy.mode} label="DLP for Copilot" sub={`${data.dlpPolicy.matches30d} matches · ${data.dlpPolicy.blocked30d} blocked (30 days)`} danger={data.dlpPolicy.mode !== 'On'} />
            <Stat value={data.retention.enabled ? 'On' : 'Off'} label="Interaction retention" sub={data.retention.policy} />
            <Stat value={data.audit.enabled ? 'On' : 'Off'} label="Interaction audit" sub={`${data.audit.retentionDays}-day retention`} />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Labels and Copilot">
              <Table head={['Label', 'Files', 'Copilot use']} min={420}>
                {data.labels.map((l) => (
                  <tr key={l.label} className="border-b border-border/60 last:border-0">
                    <td className={td}><ToneBadge tone="governance">{l.label}</ToneBadge></td>
                    <td className={cn(td, 'tabular-nums')}>{n(l.files)}</td>
                    <td className={cn(td, 'text-muted-foreground')}>{l.copilotUse}</td>
                  </tr>
                ))}
              </Table>
              <p className="text-xs text-muted-foreground">DLP policy: {data.dlpPolicy.name}</p>
            </Card>
            <Card title="Recommendations">
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-foreground">
                {data.recommendations.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
            </Card>
          </div>
        </>
      )}
    </Frame>
  )
}

/* ------------------------------------------------------------ usage & audit */

export function CopilotUsagePage(_: { navigate: Navigate }) {
  const { data } = useApi(getCopilotUsage)
  const max = Math.max(1, ...(data?.activeUsersDaily.map((d) => d.activeUsers) ?? [1]))
  return (
    <Frame title="Usage & audit" description="Daily Copilot activity, use by app, and the Copilot interaction audit trail." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card title="Active users per day (14 days)">
              <div className="flex h-40 items-end gap-1.5" role="img" aria-label="Active users per day">
                {data.activeUsersDaily.map((d) => (
                  <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${date(d.date)}: ${d.activeUsers} active users`}>
                    <span className="w-full rounded-t-md bg-primary/80" style={{ height: `${(d.activeUsers / max) * 100}%` }} />
                    <span className="text-[10px] text-muted-foreground">{d.date.slice(8, 10)}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Card title="Interactions by app (30 days)">
              <ul className="flex flex-col gap-3">
                {data.byApp.map((a) => (
                  <li key={a.app} className="flex flex-col gap-1 text-sm">
                    <span className="flex justify-between"><span>{a.app}</span><span className="text-muted-foreground tabular-nums">{n(a.interactions)}</span></span>
                    <Bar value={a.interactions} max={data.byApp[0].interactions} />
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <Card title="Audit trail">
            <Table head={['Time', 'User', 'App', 'Action', 'Resources', 'Sensitivity']} min={820}>
              {data.auditEvents.map((e, i) => (
                <tr key={i} className="border-b border-border/60 last:border-0">
                  <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{time(e.time)}</td>
                  <td className={td}>{e.user}</td>
                  <td className={td}>{e.app}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{e.action}</td>
                  <td className={td}>{e.resources}</td>
                  <td className={td}>{e.sensitivity ? <ToneBadge tone="governance">{e.sensitivity}</ToneBadge> : '—'}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}

/* ---------------------------------------------------------- policy violations */

export function CopilotViolationsPage(_: { navigate: Navigate }) {
  const { data } = useApi(getCopilotViolations)
  const rows = data?.violations ?? []
  return (
    <Frame title="Copilot policy violations" description="Copilot and notebook activity that broke a governance or data protection rule." note={data?.note}>
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Stat value={rows.filter((r) => r.status === 'Open').length} label="Open" danger />
            <Stat value={rows.filter((r) => r.status === 'Investigating').length} label="Investigating" />
            <Stat value={rows.filter((r) => r.status === 'Resolved').length} label="Resolved" />
          </div>
          <Card title="Violations">
            <Table head={['Rule', 'Subject', 'Owner', 'Severity', 'Detected', 'Status']} min={880}>
              {rows.map((v) => (
                <tr key={v.id} className="border-b border-border/60 last:border-0">
                  <td className={cn(td, 'font-medium text-foreground')}>{v.rule}</td>
                  <td className={td}>{v.subject}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{v.owner}</td>
                  <td className={td}><ToneBadge tone={SEVERITY[v.severity]}>{v.severity}</ToneBadge></td>
                  <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{date(v.detected)}</td>
                  <td className={td}><ToneBadge tone={VSTATUS[v.status]}>{v.status}</ToneBadge></td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}
