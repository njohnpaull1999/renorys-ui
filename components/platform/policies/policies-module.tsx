'use client'

import { useState } from 'react'
import { ArrowRight, Info, MoreHorizontal, Plus, Search } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { PlatformChrome } from '@/components/platform/platform-chrome'
import { PolicyBuilder } from '@/components/platform/policies/policy-builder'
import { WorkspacePolicyWarning } from '@/components/platform/policies/policy-warning'
import {
  SAMPLE_POLICIES,
  SAMPLE_SCOPE_GROUPS,
  SAMPLE_VIOLATIONS,
  describeSource,
  isInherited,
  type PolicyStatus,
  type Violation,
} from '@/lib/platform/sample-policies'

/**
 * Policies & Compliance (proof of concept). UI over clearly labelled sample
 * data (`lib/platform/sample-policies.ts`): no policy engine, scanner or
 * remediation exists yet, and nothing here changes a tenant.
 */

type Tab = 'policies' | 'violations' | 'scopes' | 'activity'

const statusTint: Record<PolicyStatus, string> = {
  Active: 'bg-success-muted text-success',
  Monitor: 'bg-brand-muted text-primary',
  Draft: 'bg-muted text-muted-foreground',
}

export function PoliciesModule() {
  const [tab, setTab] = useState<Tab>('policies')
  const [building, setBuilding] = useState(false)
  const [query, setQuery] = useState('')

  const rows = SAMPLE_POLICIES.filter((p) =>
    [p.name, p.scope, p.rule].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const openViolations = SAMPLE_VIOLATIONS.filter((v) => v.status !== 'Resolved').length

  return (
    <PlatformChrome section="policies">
      <div className="flex w-full max-w-7xl flex-col gap-5 px-4 py-6 md:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
            <img src="/brand/renorisx/policies.png" alt="" width={48} height={48} className="size-12 object-contain" />
            <div>
              <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">Policies &amp; Compliance</h1>
              <p className="text-sm text-muted-foreground">
                Detect governance violations, enforce membership rules and remediate policy breaches.
              </p>
            </div>
          </div>
          {!building && (
            <Button size="lg" className="px-4" onClick={() => setBuilding(true)} data-testid="create-policy">
              <Plus aria-hidden />
              Create policy
            </Button>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-primary/15 bg-brand-muted/50 px-4 py-2.5 text-[13px] text-foreground/80">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <p>
            <b>Proof of concept.</b> Policies, violations and scope groups below are sample data to design against: no
            policy engine or scanner exists yet, and nothing here changes your tenant.
          </p>
        </div>

        {building ? (
          <PolicyBuilder onClose={() => setBuilding(false)} />
        ) : (
          <>
            <nav aria-label="Policies sections" className="flex gap-1 border-b border-border/70">
              {(
                [
                  ['policies', 'Policies'],
                  ['violations', 'Violations'],
                  ['scopes', 'Scope Groups'],
                  ['activity', 'Activity'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-current={tab === id ? 'page' : undefined}
                  onClick={() => setTab(id)}
                  className={cn(
                    'relative px-3.5 py-2.5 text-sm font-medium',
                    tab === id ? 'text-primary' : 'text-foreground/75 hover:text-foreground',
                  )}
                >
                  {label}
                  {tab === id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />}
                </button>
              ))}
            </nav>

            {tab === 'policies' && (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Kpi icon="/brand/renorisx/policies.png" value={SAMPLE_POLICIES.filter((p) => p.status === 'Active').length} label="Active policies" />
                  <Kpi icon="/brand/renorisx/workspaces.png" value={null} label="Protected workspaces" />
                  <Kpi icon="/brand/renorisx/insights.png" value={openViolations} label="Open violations" />
                  <Kpi icon="/brand/renorisx/migration.png" value={0} label="Automatically remediated" />
                </div>
                <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <h2 className="text-base font-semibold text-foreground">Policies</h2>
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search policies by name, scope or rule…"
                        aria-label="Search policies"
                        className="h-9 w-72 rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                      />
                    </div>
                  </div>
                  <div className="relative overflow-x-auto">
                    <table className="w-full text-sm" aria-label="Policies">
                      <thead>
                        <tr className="border-y border-border/70 bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                          <th className="px-4 py-2.5">Policy</th>
                          <th className="px-4 py-2.5">Scope</th>
                          <th className="px-4 py-2.5">Rule</th>
                          <th className="px-4 py-2.5 text-right">Open violations</th>
                          <th className="px-4 py-2.5">Auto-fix</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="w-12 px-4 py-2.5"><span className="sr-only">Actions</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((p) => (
                          <tr key={p.id} className="border-b border-border/60 last:border-b-0 hover:bg-muted/30" data-testid="policy-row">
                            <td className="px-4 py-3 font-semibold text-foreground">{p.name}</td>
                            <td className="px-4 py-3 text-foreground/80">{p.scope}</td>
                            <td className="px-4 py-3 text-foreground/80">{p.rule}</td>
                            <td className={cn('px-4 py-3 text-right font-semibold tabular-nums', p.openViolations ? 'text-destructive' : 'text-muted-foreground')}>
                              {p.openViolations}
                            </td>
                            <td className="px-4 py-3">
                              <Switch checked={p.autoFix} disabled aria-label={`Auto-fix for ${p.name}`} />
                            </td>
                            <td className="px-4 py-3">
                              <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', statusTint[p.status])}>{p.status}</span>
                            </td>
                            <td className="px-4 py-3">
                              <Button variant="ghost" size="icon-sm" disabled aria-label={`Actions for ${p.name}`} className="text-muted-foreground">
                                <MoreHorizontal />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
                    Sample data · {rows.length} of {SAMPLE_POLICIES.length} policies
                  </p>
                </section>
              </>
            )}

            {tab === 'violations' && <ViolationsView />}

            {tab === 'scopes' && (
              <div className="grid gap-4 md:grid-cols-3">
                {SAMPLE_SCOPE_GROUPS.map((g) => (
                  <section key={g.id} className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
                    <h3 className="text-base font-semibold text-foreground">{g.name}</h3>
                    <p className="text-[13px] text-muted-foreground">{g.description}</p>
                    <dl className="mt-1 flex flex-col gap-1 text-[13px]">
                      <div>
                        <dt className="inline text-muted-foreground">Include: </dt>
                        <dd className="inline font-medium text-foreground">
                          {g.include.map((c) => ('value' in c ? `${c.kind === 'siteNamePrefix' ? 'site name begins with' : c.kind} “${c.value}”` : c.kind)).join(', ')}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline text-muted-foreground">Exclude: </dt>
                        <dd className="inline font-medium text-foreground">
                          {g.excludeLocked.length ? `Locked sites (${g.excludeLocked.join(', ')})` : 'Nothing'}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-auto pt-2 text-xs text-muted-foreground">Matching sites: discovered once the scope engine exists.</p>
                  </section>
                ))}
              </div>
            )}

            {tab === 'activity' && (
              <section className="rounded-2xl border border-border/70 bg-card px-6 py-12 text-center text-sm text-muted-foreground shadow-xs">
                Policy runs, detections and remediation will be listed here once the policy engine runs.
              </section>
            )}
          </>
        )}
      </div>
    </PlatformChrome>
  )
}

function Kpi({ icon, value, label }: { icon: string; value: number | null; label: string }) {
  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-border/70 bg-card px-4 py-3.5 shadow-xs">
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
      <img src={icon} alt="" width={36} height={36} className="size-9 object-contain" />
      <div className="flex flex-col">
        <span className={cn('text-2xl font-bold tabular-nums', value === null ? 'text-muted-foreground' : 'text-foreground')}>
          {value ?? '—'}
        </span>
        <span className="text-xs text-muted-foreground">
          {label}
          {value === null ? ' · not reported' : ' · sample'}
        </span>
      </div>
    </div>
  )
}

/** Violations, with the access path made visible: direct access and group-derived access are handled differently. */
function ViolationsView() {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      <section className="flex flex-col gap-3">
        {SAMPLE_VIOLATIONS.map((v) => (
          <ViolationCard key={v.id} v={v} />
        ))}
        <p className="text-xs text-muted-foreground">Sample data · filters by policy, workspace, division, type, severity, status, access source and date come with the policy engine.</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-foreground">How it appears on the workspace</h2>
        <WorkspacePolicyWarning violations={SAMPLE_VIOLATIONS} lastDetected={SAMPLE_VIOLATIONS[0].detectedAt} />
      </section>
    </div>
  )
}

function ViolationCard({ v }: { v: Violation }) {
  const inherited = isInherited(v.source)
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-5 shadow-xs" data-testid="violation">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            {v.type}
            {inherited ? ' — inherited through Entra group' : ' — direct site membership'}
          </h3>
          <p className="text-[13px] text-muted-foreground">
            {v.policy} · detected {new Date(v.detectedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
        <span className="rounded-full bg-warning-muted px-2.5 py-1 text-xs font-semibold text-warning-foreground">{v.status}</span>
      </div>
      <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-3">
        <Fact label="User">{v.user}</Fact>
        <Fact label="Restricted division">{v.restrictedDivision}</Fact>
        <Fact label="Site">{v.workspace}</Fact>
        <Fact label="Permission">{v.permission}</Fact>
        <Fact label="Access source">{describeSource(v.source)}</Fact>
      </dl>
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-muted/50 px-3 py-2 text-[13px]" aria-label="Access path">
        <span className="font-semibold text-foreground">{v.user}</span>
        {v.source.kind !== 'direct' && (
          <>
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
            <span>member of {v.source.group}</span>
          </>
        )}
        <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
        <span>
          {v.permission} of {v.workspace}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {inherited ? (
          <>
            <Button size="sm" variant="outline" className="bg-card" disabled title="Preview">Review group</Button>
            <Button size="sm" variant="outline" className="bg-card" disabled title="Preview">Notify owner</Button>
            <span className="text-xs text-muted-foreground">
              Group access isn&apos;t removed automatically: the group is reviewed with its owner.
            </span>
          </>
        ) : (
          <>
            <Button size="sm" variant="outline" className="bg-card" disabled title="Preview">Notify owner</Button>
            <Button size="sm" variant="outline" className="bg-card" disabled title="Preview">Remove direct membership</Button>
          </>
        )}
      </div>
    </article>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground">{children}</dd>
    </div>
  )
}
