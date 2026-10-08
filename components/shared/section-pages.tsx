'use client'

/**
 * Pages added with the sectioned navigation (Workspaces / Environments /
 * Agents): a workspaces overview, Power Platform policy violations, agent
 * governance, and an honest "planned" page for entries not built yet.
 * Every figure comes from an existing API; nothing here is invented.
 */

import { useState, type ReactNode } from 'react'
import { ArrowRight, Info } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useApi } from '@/hooks/use-api'
import { listWorkspaces } from '@/lib/api/client'
import { listPpApps, listPpFlows } from '@/lib/api/power-platform'
import { focusAgent, listAgents, reviewAgent, type Agent } from '@/lib/api/agents'
import { NeedsAttentionPanel, RecentWorkspaces } from '@/components/dashboard/renorisx-home'
import { WorkspaceTypeChip } from '@/components/shared/product-marks'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

function Frame({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  )
}

function Stat({ value, label, hint, loading }: { value: number | null; label: string; hint?: string; loading: boolean }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card px-4 py-3 shadow-xs" title={hint}>
      {loading ? <Skeleton className="h-7 w-10" /> : <p className="text-2xl font-semibold text-foreground tabular-nums">{value ?? '—'}</p>}
      <p className="text-[13px] text-muted-foreground">{label}</p>
    </div>
  )
}

function fmt(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
}

/* -------------------------------------------------------- workspaces overview */

export function WorkspacesOverviewPage({ navigate }: { navigate: Navigate }) {
  const { data, loading } = useApi(listWorkspaces)
  const ws = data ?? []
  const by = (f: (w: (typeof ws)[number]) => boolean) => (data ? ws.filter(f).length : null)
  const types = Object.entries(
    ws.reduce<Record<string, number>>((acc, w) => ({ ...acc, [w.type]: (acc[w.type] ?? 0) + 1 }), {}),
  ).sort((a, b) => b[1] - a[1])

  return (
    <Frame title="Workspaces overview" description="SharePoint and Teams workspaces under governance: what exists, and what needs attention.">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat loading={loading} value={data ? ws.length : null} label="Managed workspaces" />
        <Stat loading={loading} value={by((w) => w.status === 'Active')} label="Active" />
        <Stat loading={loading} value={by((w) => /violation/i.test(w.status))} label="Policy violation" hint="Workspaces in Policy Violation status" />
        <Stat loading={loading} value={by((w) => /certification/i.test(w.status))} label="Certification due" />
        <Stat loading={loading} value={by((w) => w.externalGuestAccess === true)} label="With external guests" />
        <Stat loading={loading} value={by((w) => w.aiReady === true)} label="AI-ready" />
      </div>

      <section aria-label="By type" className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card px-4 py-3 shadow-xs">
        <span className="mr-1 text-sm font-semibold text-foreground">By type</span>
        {loading && <Skeleton className="h-6 w-60" />}
        {!loading &&
          types.map(([type, n]) => (
            <span key={type} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <WorkspaceTypeChip type={type} size="sm" />
              <span className="font-medium text-foreground tabular-nums">{n}</span>
            </span>
          ))}
        <Button variant="link" size="sm" className="ml-auto h-auto px-0" onClick={() => navigate('my-workspaces')}>
          All workspaces <ArrowRight data-icon="inline-end" />
        </Button>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <RecentWorkspaces />
        <NeedsAttentionPanel />
      </div>
    </Frame>
  )
}

/* --------------------------------------------- Power Platform policy violations */

export function PpPolicyViolationsPage({ navigate }: { navigate: Navigate }) {
  const apps = useApi(listPpApps)
  const flows = useApi(listPpFlows)
  const loading = apps.loading || flows.loading
  const rows = [
    ...(apps.data ?? []).filter((a) => !a.dlpCompliant).map((a) => ({ kind: 'App', id: a.id, name: a.name, env: a.environmentName, owner: a.owner, problem: a.dlpProblem, connectors: a.connectors, demo: a.source === 'demo' })),
    ...(flows.data ?? []).filter((f) => !f.dlpCompliant).map((f) => ({ kind: 'Flow', id: f.id, name: f.name, env: f.environmentName, owner: f.owner, problem: f.dlpProblem, connectors: f.connectors, demo: f.source === 'demo' })),
  ]
  const anyDemo = rows.some((r) => r.demo) || [...(apps.data ?? []), ...(flows.data ?? [])].some((x) => x.source === 'demo')

  return (
    <Frame title="Power Platform policy violations" description="Apps and flows that break their environment's data loss prevention (DLP) policy.">
      {anyDemo && (
        <p className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <Info aria-hidden className="size-4" />
          The Power Platform admin connection isn&apos;t configured: these apps and flows are demo data. The DLP check itself is real.
        </p>
      )}
      <section className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-xs">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium">Environment</th>
              <th className="px-3 py-2 font-medium">Owner</th>
              <th className="px-3 py-2 font-medium">Problem</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={5} className="px-4 py-3"><Skeleton className="h-6 w-full" /></td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No apps or flows break DLP policy.</td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={`${r.kind}-${r.id}`} className="border-b border-border/60 last:border-0">
                <td className="px-4 py-2.5 font-medium text-foreground">{r.name}</td>
                <td className="px-3 py-2.5"><ToneBadge tone="neutral">{r.kind}</ToneBadge></td>
                <td className="px-3 py-2.5 text-muted-foreground">{r.env}</td>
                <td className="px-3 py-2.5 text-muted-foreground">{r.owner}</td>
                <td className="px-3 py-2.5 text-destructive">{r.problem ?? 'Breaks DLP policy'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="flex gap-2">
        <Button variant="outline" onClick={() => navigate('pp-apps')}>My Apps</Button>
        <Button variant="outline" onClick={() => navigate('pp-flows')}>My Flows</Button>
      </div>
    </Frame>
  )
}

/* ------------------------------------------------------------ agent governance */

const STATUS_TONE: Record<string, Tone> = {
  Active: 'success',
  'Review Required': 'warning',
  Provisioning: 'info',
  Draft: 'neutral',
  Disabled: 'neutral',
}

export function AgentGovernancePage({ navigate }: { navigate: Navigate }) {
  const { data, loading, error, refresh } = useApi((signal) => listAgents(false, signal))
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const agents = [...(data ?? [])].sort((a, b) => a.reviewDue.localeCompare(b.reviewDue))
  const now = Date.now()
  const overdue = agents.filter((a) => new Date(a.reviewDue).getTime() < now).length

  const review = async (a: Agent) => {
    setBusy(a.id)
    setMessage(null)
    try {
      await reviewAgent(a.id)
      setMessage(`Governance review recorded for ${a.name}.`)
      refresh()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'The review could not be recorded.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Frame title="Agent governance" description="Every agent's classification, data answers and review cycle. Reviews are due every 180 days.">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat loading={loading} value={data ? agents.length : null} label="Agents" />
        <Stat loading={loading} value={data ? overdue : null} label="Review overdue" />
        <Stat loading={loading} value={data ? agents.filter((a) => a.externalSharing).length : null} label="Shared externally" />
        <Stat loading={loading} value={data ? agents.filter((a) => a.gdpr || a.sensitiveInformation).length : null} label="GDPR or sensitive data" />
      </div>
      {message && <p className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-sm text-foreground">{message}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <section className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-xs">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-medium">Agent</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Classification</th>
              <th className="px-3 py-2 font-medium">Data</th>
              <th className="px-3 py-2 font-medium">Last reviewed</th>
              <th className="px-3 py-2 font-medium">Review due</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={7} className="px-4 py-3"><Skeleton className="h-6 w-full" /></td>
              </tr>
            )}
            {agents.map((a) => {
              const late = new Date(a.reviewDue).getTime() < now
              const data = [a.gdpr && 'GDPR', a.sensitiveInformation && 'Sensitive', a.externalSharing && 'External'].filter(Boolean).join(' · ')
              return (
                <tr key={a.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      className="font-medium text-foreground hover:text-primary"
                      onClick={() => {
                        focusAgent(a.id)
                        navigate('ai-manage-agents')
                      }}
                      title="Open in Manage Agents"
                    >
                      {a.name}
                    </button>
                    {a.demo && <span className="ml-2 text-xs text-muted-foreground">demo</span>}
                  </td>
                  <td className="px-3 py-2.5"><ToneBadge tone={STATUS_TONE[a.status] ?? 'neutral'}>{a.status}</ToneBadge></td>
                  <td className="px-3 py-2.5 text-muted-foreground">{a.classification}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{data || 'None declared'}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{fmt(a.lastReviewedAt)}</td>
                  <td className={cn('px-3 py-2.5', late ? 'font-medium text-destructive' : 'text-muted-foreground')}>{fmt(a.reviewDue)}</td>
                  <td className="px-3 py-2.5 text-right">
                    {a.canManage && (
                      <Button size="sm" variant="outline" disabled={busy === a.id} onClick={() => review(a)}>
                        {busy === a.id ? 'Recording…' : 'Run governance review'}
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </Frame>
  )
}

/* ------------------------------------------------------------- planned pages */

const PLANNED: Record<string, { title: string; what: string; now?: { label: string; view: string } }> = {
  'pp-access-reviews': {
    title: 'Power Platform access reviews',
    what: 'Periodic sign-off of who can use and administer each environment, app and flow.',
    now: { label: 'See your environments and their owners', view: 'pp-environments' },
  },
  'pp-certifications': {
    title: 'Power Platform certifications',
    what: 'Owners certify that each environment is still needed and correctly governed.',
    now: { label: 'See your environments', view: 'pp-environments' },
  },
  'pp-recertify-renew': {
    title: 'Power Platform recertify & renew',
    what: 'Renew or retire environments when their certification falls due.',
    now: { label: 'See your environments', view: 'pp-environments' },
  },
  'copilot-governance': {
    title: 'Copilot governance',
    what: 'Govern Copilot access, notebooks and AI content with compliance controls.',
    now: { label: 'Govern your agents', view: 'agent-governance' },
  },
}

export function PlannedPage({ id, navigate }: { id: string; navigate: Navigate }) {
  const p = PLANNED[id]
  return (
    <Frame title={p.title} description={p.what}>
      <section className="flex max-w-2xl flex-col gap-3 rounded-xl border border-border/70 bg-card p-5 shadow-xs">
        <ToneBadge tone="neutral" className="w-fit">Planned</ToneBadge>
        <p className="text-sm text-foreground">
          This capability isn&apos;t built yet, so there is nothing to show here. It is listed so the navigation reflects the
          full governance model.
        </p>
        {p.now && (
          <Button variant="outline" className="w-fit" onClick={() => navigate(p.now!.view)}>
            {p.now.label} <ArrowRight data-icon="inline-end" />
          </Button>
        )}
      </section>
    </Frame>
  )
}
