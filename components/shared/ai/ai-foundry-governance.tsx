'use client'

/**
 * AI Foundry Governance: Agent Inventory, Agent Approvals, Knowledge Sources,
 * Connectors & Permissions, Security Policies, Monitoring & Lifecycle.
 * Test data until the Azure AI Foundry connection exists; every page says so.
 */

import { CircleAlert, CircleCheck } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useApi } from '@/hooks/use-api'
import { request, v1 } from '@/lib/api/client'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { Card, Frame, Loading, SEVERITY, Stat, Table, date, n, td } from '@/components/shared/ai/copilot-governance'

interface Foundry {
  source: string
  note: string
  summary: {
    projects: number
    deployments: number
    unapprovedDeployments: number
    agents: number
    pendingApprovals: number
    unapprovedConnectors: number
    monthToDate: number
    budget: number
    violations: number
  }
  projects: { name: string; hub: string; owner: string; division: string; region: string; network: string; classification: string }[]
  deployments: { project: string; name: string; model: string; version: string; region: string; sku: string; quotaTpm: number | null; contentFilter: string; approved: boolean }[]
  agents: { id: string; name: string; project: string; model: string; tools: string[]; owner: string; status: string; stage: string; lastRun: string | null; classification: string }[]
  approvals: { id: string; request: string; subject: string; requester: string; approver: string; risk: 'High' | 'Medium' | 'Low'; requested: string; status: 'Pending' | 'Approved' | 'Rejected' }[]
  connectors: { agent: string; connector: string; permission: string; identity: string; scope: string; approved: boolean }[]
  monitoring: { agent: string; stage: string; runs7d: number; errorRate: number; p95LatencySeconds: number | null; lastEvaluation: string | null; groundedness: number | null; reviewDue: string }[]
  dataConnections: { project: string; connection: string; kind: string; sensitivity: string | null; approved: boolean }[]
  safety: { control: string; state: string; ok: boolean; detail: string }[]
  cost: { project: string; monthToDate: number; budget: number }[]
  violations: { rule: string; subject: string; severity: 'High' | 'Medium' | 'Low'; detected: string }[]
}

const getFoundry = (signal?: AbortSignal) => request<Foundry>(v1('/ai-foundry/governance'), { signal })
const useFoundry = () => useApi(getFoundry).data

const STATUS: Record<string, Tone> = {
  Active: 'success',
  Testing: 'info',
  Draft: 'neutral',
  'Pending approval': 'warning',
  Pending: 'warning',
  Approved: 'success',
  Rejected: 'danger',
}
const gbp = (v: number) => v.toLocaleString('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 })
const row = 'border-b border-border/60 last:border-0'
const Approved = ({ ok }: { ok: boolean }) => <ToneBadge tone={ok ? 'success' : 'danger'}>{ok ? 'Approved' : 'Not approved'}</ToneBadge>

/* ------------------------------------------------------------ agent inventory */

export function FoundryInventoryPage(_: { navigate: Navigate }) {
  const d = useFoundry()
  return (
    <Frame mark="ai-agent" title="Agent inventory" description="Every Azure AI Foundry agent: its project, model, tools, owner and stage." note={d?.note}>
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={d.summary.agents} label="Agents" />
            <Stat value={d.agents.filter((a) => a.stage === 'Production').length} label="In production" />
            <Stat value={d.summary.projects} label="Foundry projects" />
            <Stat value={d.summary.deployments} label="Model deployments" sub={`${d.summary.unapprovedDeployments} not approved`} danger={d.summary.unapprovedDeployments > 0} />
          </div>
          <Card title="Agents">
            <Table head={['Agent', 'Project', 'Model', 'Tools', 'Owner', 'Stage', 'Status', 'Last run']} min={1000}>
              {d.agents.map((a) => (
                <tr key={a.id} className={row}>
                  <td className={cn(td, 'font-medium text-foreground')}>{a.name}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{a.project}</td>
                  <td className={td}>{a.model}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{a.tools.join(', ')}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{a.owner}</td>
                  <td className={td}>{a.stage}</td>
                  <td className={td}><ToneBadge tone={STATUS[a.status] ?? 'neutral'}>{a.status}</ToneBadge></td>
                  <td className={cn(td, 'text-muted-foreground')}>{a.lastRun ? date(a.lastRun) : '—'}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Projects">
            <Table head={['Project', 'Hub', 'Division', 'Region', 'Network', 'Classification', 'Owner']} min={900}>
              {d.projects.map((p) => (
                <tr key={p.name} className={row}>
                  <td className={cn(td, 'font-medium text-foreground')}>{p.name}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{p.hub}</td>
                  <td className={td}>{p.division}</td>
                  <td className={td}>{p.region}</td>
                  <td className={cn(td, p.network === 'Public network' && 'text-destructive')}>{p.network}</td>
                  <td className={td}><ToneBadge tone="governance">{p.classification}</ToneBadge></td>
                  <td className={cn(td, 'text-muted-foreground')}>{p.owner}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}

/* ------------------------------------------------------------ agent approvals */

export function FoundryApprovalsPage(_: { navigate: Navigate }) {
  const d = useFoundry()
  return (
    <Frame mark="approvals" title="Agent approvals" description="Requests to publish agents, deploy models and add connectors, with their risk and decision." note={d?.note}>
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Stat value={d.approvals.filter((a) => a.status === 'Pending').length} label="Pending" danger />
            <Stat value={d.approvals.filter((a) => a.status === 'Approved').length} label="Approved" />
            <Stat value={d.approvals.filter((a) => a.status === 'Rejected').length} label="Rejected" />
          </div>
          <Card title="Requests">
            <Table head={['Request', 'Subject', 'Requested by', 'Approver', 'Risk', 'Requested', 'Status']} min={980}>
              {d.approvals.map((a) => (
                <tr key={a.id} className={row}>
                  <td className={cn(td, 'font-medium text-foreground')}>{a.request}</td>
                  <td className={td}>{a.subject}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{a.requester}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{a.approver}</td>
                  <td className={td}><ToneBadge tone={SEVERITY[a.risk]}>{a.risk}</ToneBadge></td>
                  <td className={cn(td, 'text-muted-foreground')}>{date(a.requested)}</td>
                  <td className={td}><ToneBadge tone={STATUS[a.status]}>{a.status}</ToneBadge></td>
                </tr>
              ))}
            </Table>
            <p className="text-xs text-muted-foreground">Decisions are made in Azure AI Foundry today; approving from here comes with the Foundry connection.</p>
          </Card>
        </>
      )}
    </Frame>
  )
}

/* ------------------------------------------------------------ knowledge sources */

export function FoundryKnowledgePage(_: { navigate: Navigate }) {
  const d = useFoundry()
  return (
    <Frame mark="knowledge" title="Knowledge sources" description="The data Foundry agents ground on: indexes, sites, storage and web search." note={d?.note}>
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Stat value={d.dataConnections.length} label="Connected sources" />
            <Stat value={d.dataConnections.filter((c) => c.sensitivity === 'Strictly Confidential' || c.sensitivity === 'Confidential').length} label="Confidential or above" />
            <Stat value={d.dataConnections.filter((c) => !c.approved).length} label="Not approved" danger={d.dataConnections.some((c) => !c.approved)} />
          </div>
          <Card title="Sources">
            <Table head={['Source', 'Kind', 'Project', 'Sensitivity', 'Approval']} min={760}>
              {d.dataConnections.map((c) => (
                <tr key={c.connection} className={row}>
                  <td className={cn(td, 'font-medium text-foreground')}>{c.connection}</td>
                  <td className={td}>{c.kind}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{c.project}</td>
                  <td className={td}>{c.sensitivity ? <ToneBadge tone="governance">{c.sensitivity}</ToneBadge> : '—'}</td>
                  <td className={td}><Approved ok={c.approved} /></td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}

/* ------------------------------------------------------ connectors & permissions */

export function FoundryConnectorsPage(_: { navigate: Navigate }) {
  const d = useFoundry()
  return (
    <Frame mark="entra-id" title="Connectors & permissions" description="What each agent can call, with which identity and permission, and whether that was approved." note={d?.note}>
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Stat value={d.connectors.length} label="Connector grants" />
            <Stat value={d.connectors.filter((c) => c.identity === 'Managed identity').length} label="Using managed identity" />
            <Stat value={d.summary.unapprovedConnectors} label="Not approved" danger={d.summary.unapprovedConnectors > 0} />
          </div>
          <Card title="Grants">
            <Table head={['Agent', 'Connector', 'Permission', 'Identity', 'Scope', 'Approval']} min={900}>
              {d.connectors.map((c, i) => (
                <tr key={i} className={row}>
                  <td className={cn(td, 'font-medium text-foreground')}>{c.agent}</td>
                  <td className={td}>{c.connector}</td>
                  <td className={td}>{c.permission}</td>
                  <td className={cn(td, c.identity === 'Account key' && 'text-destructive')}>{c.identity}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{c.scope}</td>
                  <td className={td}><Approved ok={c.approved} /></td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}

/* ------------------------------------------------------------ security policies */

export function FoundrySecurityPage(_: { navigate: Navigate }) {
  const d = useFoundry()
  return (
    <Frame mark="security" title="Security policies" description="Content filters, prompt protection, evaluations, networking and logging across Foundry." note={d?.note}>
      {!d ? (
        <Loading />
      ) : (
        <>
          <Card title="Controls">
            <ul className="flex flex-col divide-y divide-border/60">
              {d.safety.map((c) => (
                <li key={c.control} className="flex items-start gap-3 py-2.5">
                  {c.ok ? <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" /> : <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                      {c.control}
                      <ToneBadge tone={c.ok ? 'success' : 'warning'}>{c.state}</ToneBadge>
                    </span>
                    <span className="text-xs text-muted-foreground">{c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Model deployments">
            <Table head={['Deployment', 'Model', 'Project', 'Region', 'SKU', 'Quota (TPM)', 'Content filter', 'Approval']} min={1000}>
              {d.deployments.map((x) => (
                <tr key={x.name} className={row}>
                  <td className={cn(td, 'font-medium text-foreground')}>{x.name}</td>
                  <td className={td}>{x.model} <span className="text-muted-foreground">{x.version}</span></td>
                  <td className={cn(td, 'text-muted-foreground')}>{x.project}</td>
                  <td className={td}>{x.region}</td>
                  <td className={td}>{x.sku}</td>
                  <td className={cn(td, 'tabular-nums')}>{x.quotaTpm ? n(x.quotaTpm) : '—'}</td>
                  <td className={cn(td, /off/i.test(x.contentFilter) && 'text-destructive')}>{x.contentFilter}</td>
                  <td className={td}><Approved ok={x.approved} /></td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Policy violations">
            <Table head={['Rule', 'Subject', 'Severity', 'Detected']} min={760}>
              {d.violations.map((v) => (
                <tr key={v.rule + v.subject} className={row}>
                  <td className={cn(td, 'font-medium text-foreground')}>{v.rule}</td>
                  <td className={td}>{v.subject}</td>
                  <td className={td}><ToneBadge tone={SEVERITY[v.severity]}>{v.severity}</ToneBadge></td>
                  <td className={cn(td, 'text-muted-foreground')}>{date(v.detected)}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}

/* ------------------------------------------------------ monitoring & lifecycle */

export function FoundryMonitoringPage(_: { navigate: Navigate }) {
  const d = useFoundry()
  return (
    <Frame mark="insights" title="Monitoring & lifecycle" description="Runs, errors, latency, evaluations and review dates for each agent, and spend against budget." note={d?.note}>
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={n(d.monitoring.reduce((s, m) => s + m.runs7d, 0))} label="Runs (7 days)" />
            <Stat value={d.monitoring.filter((m) => !m.lastEvaluation).length} label="Never evaluated" danger={d.monitoring.some((m) => !m.lastEvaluation)} />
            <Stat value={gbp(d.summary.monthToDate)} label="Spend this month" sub={`of ${gbp(d.summary.budget)} budget`} danger={d.summary.monthToDate > d.summary.budget} />
            <Stat value={d.summary.violations} label="Policy violations" danger={d.summary.violations > 0} />
          </div>
          <Card title="Agents">
            <Table head={['Agent', 'Stage', 'Runs (7 days)', 'Error rate', 'p95 latency', 'Last evaluation', 'Groundedness', 'Review due']} min={1000}>
              {d.monitoring.map((m) => (
                <tr key={m.agent} className={row}>
                  <td className={cn(td, 'font-medium text-foreground')}>{m.agent}</td>
                  <td className={td}>{m.stage}</td>
                  <td className={cn(td, 'tabular-nums')}>{n(m.runs7d)}</td>
                  <td className={cn(td, 'tabular-nums', m.errorRate > 5 && 'text-destructive')}>{m.errorRate.toFixed(1)}%</td>
                  <td className={cn(td, 'tabular-nums')}>{m.p95LatencySeconds != null ? `${m.p95LatencySeconds.toFixed(1)} s` : '—'}</td>
                  <td className={cn(td, !m.lastEvaluation && 'text-destructive')}>{m.lastEvaluation ? date(m.lastEvaluation) : 'Never'}</td>
                  <td className={cn(td, 'tabular-nums')}>{m.groundedness != null ? `${m.groundedness.toFixed(1)} / 5` : '—'}</td>
                  <td className={cn(td, 'text-muted-foreground')}>{date(m.reviewDue)}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Spend by project (month to date)">
            <Table head={['Project', 'Spend', 'Budget', 'Used']} min={560}>
              {d.cost.map((c) => {
                const pct = Math.round((c.monthToDate / c.budget) * 100)
                return (
                  <tr key={c.project} className={row}>
                    <td className={cn(td, 'font-medium text-foreground')}>{c.project}</td>
                    <td className={cn(td, 'tabular-nums')}>{gbp(c.monthToDate)}</td>
                    <td className={cn(td, 'tabular-nums text-muted-foreground')}>{gbp(c.budget)}</td>
                    <td className={cn(td, 'tabular-nums', pct > 100 && 'font-medium text-destructive')}>{pct}%</td>
                  </tr>
                )
              })}
            </Table>
          </Card>
        </>
      )}
    </Frame>
  )
}
