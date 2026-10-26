'use client'

/**
 * Agent Governance: one registry of AI agents across RENORYS, Microsoft
 * Foundry, Copilot Studio and Entra; their findings (AG-001 … AG-014);
 * recertification with drill-down into each audience group (nested groups
 * too) and adding or removing people; and how each platform is connected.
 *
 * Every page reads the live service; when a platform can't be read (no
 * permission, no licence), Connected Platforms says why rather than showing
 * invented data.
 */

import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react'

import { useApi } from '@/hooks/use-api'
import { ApiError } from '@/lib/api/client'
import {
  agentGroupApi,
  getAgentPricing,
  getRegistryAgent,
  listAgentFindings,
  listAgentSources,
  listRegistryAgents,
  recertifyAgent,
  syncAgentRegistry,
  updateAgentGovernance,
  updateAgentPricing,
  type AgentCost,
  type AgentDetail,
  type AgentSummary,
  type AudienceScope,
  type Pricing,
  type SourceHealth,
} from '@/lib/api/ai-governance'
import { Card, Frame, Loading, SEVERITY, Stat, Table, date, td } from '@/components/shared/ai/copilot-governance'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { GroupMembersDialog } from '@/components/workspace/group-members-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

const message = (cause: unknown, fallback: string) => (cause instanceof ApiError ? cause.message : fallback)

const SCOPE_LABEL: Record<AudienceScope, string> = {
  'owner-only': 'Owners only',
  selected: 'Selected people and groups',
  organisation: 'Whole organisation',
}
const SOURCE_TONE: Record<SourceHealth['status'], Tone> = {
  connected: 'success',
  'needs-permission': 'warning',
  'not-configured': 'neutral',
  'requires-licence': 'neutral',
  error: 'danger',
}
const SOURCE_LABEL: Record<SourceHealth['status'], string> = {
  connected: 'Connected',
  'needs-permission': 'Needs permission',
  'not-configured': 'Not connected',
  'requires-licence': 'Requires Agent 365',
  error: 'Error',
}
const CLASSIFICATIONS = ['Internal', 'Confidential', 'Strictly Confidential', 'External Limited']
const OUTCOMES = [
  { id: 'No changes needed', hint: 'The audience, owners and access are right.' },
  { id: 'Access removed', hint: 'You removed people or groups that no longer need it.' },
  { id: 'Changes requested', hint: 'Something must change first; say what.' },
  { id: 'Escalated', hint: 'Raise it with governance or security.' },
]
const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none'

function FindingsBadge({ total, high }: { total: number; high: number }) {
  if (!total) return <ToneBadge tone="success">None</ToneBadge>
  return <ToneBadge tone={high ? 'danger' : 'warning'}>{high ? `${high} high · ${total}` : total}</ToneBadge>
}

const BILLING_LABEL: Record<string, string> = {
  'pay-as-you-go': 'Pay-as-you-go',
  prepaid: 'Prepaid credits',
  included: 'Included in licence',
  licence: 'Licence',
  none: 'No Microsoft cost',
}

export function money(value: number | null | undefined, currency = 'GBP') {
  if (value === null || value === undefined) return '—'
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value)
}

function CostCell({ cost }: { cost: AgentCost | null }) {
  if (!cost || cost.total === null) return <span className="text-muted-foreground">—</span>
  return (
    <span title={cost.basis}>
      {money(cost.total, cost.currency)}
      {cost.estimated && <span className="text-xs text-muted-foreground"> est.</span>}
      <div className="text-xs text-muted-foreground">{BILLING_LABEL[cost.billing] ?? cost.billing}</div>
    </span>
  )
}

function SyncButton({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await syncAgentRegistry()
            // Discovery runs in the background; follow it (up to 10 minutes) and refresh when it ends.
            for (let i = 0; i < 120; i++) {
              await new Promise((r) => setTimeout(r, 5000))
              if (!(await listAgentSources()).running) break
            }
            onDone()
          } catch (c) {
            setError(message(c, "Discovery couldn't run just now."))
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
        Discover now
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  )
}

/* ---------------------------------------------------------------- registry */

function AgentTable({ agents, onOpen, action }: { agents: AgentSummary[]; onOpen: (id: string) => void; action?: string }) {
  return (
    <Table
      head={['Agent', 'Platform', 'Owners', 'Audience', 'Classification', 'Findings', 'Cost (month)', 'Next review', ...(action ? [''] : [])]}
      min={action ? 1100 : 1000}
    >
      {agents.map((a) => (
        <tr key={a.id} className="border-b border-border/50 last:border-0">
          <td className={td}>
            <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => onOpen(a.id)}>
              {a.name}
            </button>
            {a.status !== 'active' && <span className="ml-2 text-xs text-muted-foreground">({a.status})</span>}
            {a.pendingRequest && (
              <span className="ml-2" title={`Waiting in Microsoft: ${a.pendingRequest}`}>
                <ToneBadge tone="info">Pending approval</ToneBadge>
              </span>
            )}
            {a.managed === false && (
              <span className="ml-2" title="Found in Microsoft but not registered or approved in RENORYS">
                <ToneBadge tone="warning">Unmanaged</ToneBadge>
              </span>
            )}
          </td>
          <td className={td}>
            {a.platform}
            {a.origin && a.origin !== 'Organisation' && (
              <div className="text-xs text-muted-foreground">Built by {a.origin}</div>
            )}
          </td>
          <td className={td}>
            {a.owners.length ? a.owners.join(', ') : <span className="text-destructive">No owner</span>}
          </td>
          <td className={td}>{SCOPE_LABEL[a.audienceScope]}</td>
          <td className={td}>{a.classification ?? <span className="text-muted-foreground">—</span>}</td>
          <td className={td}>
            <FindingsBadge total={a.findings} high={a.highFindings} />
          </td>
          <td className={td}>
            <CostCell cost={a.cost} />
          </td>
          <td className={td}>
            {a.nextReview ? (
              <span className={a.reviewOverdue ? 'text-destructive' : undefined}>
                {date(a.nextReview)}
                {a.reviewOverdue && ' (overdue)'}
              </span>
            ) : (
              '—'
            )}
          </td>
          {action && (
            <td className={td}>
              <Button size="sm" variant="outline" onClick={() => onOpen(a.id)}>
                {action}
              </Button>
            </td>
          )}
        </tr>
      ))}
    </Table>
  )
}

export function AgentRegistryPage({ navigate }: { navigate: Navigate }) {
  const { data, error, refresh } = useApi(listRegistryAgents)
  const [selected, setSelected] = useState<string | null>(null)
  const [platform, setPlatform] = useState('')
  const [query, setQuery] = useState('')
  const [onlyFindings, setOnlyFindings] = useState(false)
  const [onlyUnmanaged, setOnlyUnmanaged] = useState(false)
  const [view, setView] = useState<'all' | 'organisation' | 'pending'>('organisation')

  const shown = useMemo(
    () =>
      (data ?? []).filter(
        (a) =>
          (!platform || a.platform === platform) &&
          (!onlyFindings || a.findings > 0) &&
          (!onlyUnmanaged || a.managed === false) &&
          (view === 'all' || (view === 'pending' ? Boolean(a.pendingRequest) : (a.origin ?? 'Organisation') === 'Organisation')) &&
          (!query || `${a.name} ${a.owners.join(' ')}`.toLowerCase().includes(query.toLowerCase())),
      ),
    [data, platform, query, onlyFindings, onlyUnmanaged, view],
  )

  if (selected) {
    return <AgentDetailView agentId={selected} onBack={() => (setSelected(null), refresh())} navigate={navigate} />
  }
  const platforms = Array.from(new Set((data ?? []).map((a) => a.platform))).sort()
  return (
    <Frame mark="ai-agent" title="Agent registry" description="Every AI agent in the organisation, whichever platform it runs on: who owns it, who can use it, and what's wrong with it.">
      {error && <ErrorAlert text={error} />}
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat
              value={data.length}
              label="Agents"
              sub={`${platforms.length} platform(s) · ${data.filter((a) => a.status === 'active').length} active`}
            />
            <Stat
              value={data.filter((a) => a.managed === false).length}
              label="Unmanaged"
              sub="Found in Microsoft, not registered"
              danger={data.some((a) => a.managed === false)}
            />
            <Stat value={data.filter((a) => !a.owners.length).length} label="Without an owner" danger={data.some((a) => !a.owners.length)} />
            <Stat value={data.filter((a) => a.highFindings).length} label="High risk" danger={data.some((a) => a.highFindings)} />
            <Stat value={data.filter((a) => a.reviewOverdue).length} label="Recertification overdue" danger={data.some((a) => a.reviewOverdue)} />
            <Stat
              value={money(data.reduce((sum, a) => sum + (a.cost?.metered ?? 0), 0))}
              label="Pay-as-you-go this month"
              sub={`${money(data.reduce((sum, a) => sum + (a.cost?.licence ?? 0), 0))} covered by licences`}
            />
          </div>
          <Card title="Agents">
            <div className="flex flex-wrap items-end gap-3">
              <Input className="max-w-xs" placeholder="Search name or owner" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search agents" />
              <select
                className={`${selectClass} max-w-56`}
                value={view}
                onChange={(e) => setView(e.target.value as typeof view)}
                aria-label="Which agents"
              >
                <option value="organisation">Our organisation&apos;s agents</option>
                <option value="pending">Pending approval in Microsoft</option>
                <option value="all">All, including Microsoft and partner agents</option>
              </select>
              <select className={`${selectClass} max-w-56`} value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Platform">
                <option value="">All platforms</option>
                {platforms.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={onlyFindings} onChange={(e) => setOnlyFindings(e.target.checked)} />
                With findings only
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={onlyUnmanaged} onChange={(e) => setOnlyUnmanaged(e.target.checked)} />
                Unmanaged only
              </label>
              <div className="ml-auto">
                <SyncButton onDone={refresh} />
              </div>
            </div>
            {shown.length ? (
              <AgentTable agents={shown} onOpen={setSelected} />
            ) : (
              <p className="text-sm text-muted-foreground">No agents match.</p>
            )}
          </Card>
        </>
      )}
    </Frame>
  )
}

/* ---------------------------------------------------------------- detail */

function ErrorAlert({ text }: { text: string }) {
  return (
    <Alert variant="destructive" role="alert">
      <CircleAlert aria-hidden />
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  )
}

export function AgentDetailView({
  agentId,
  onBack,
  initialTab = 'overview',
}: {
  agentId: string
  onBack: () => void
  initialTab?: string
  navigate?: Navigate
}) {
  const { data: agent, error, refresh } = useApi((signal) => getRegistryAgent(agentId, signal), [agentId])
  const [tab, setTab] = useState(initialTab)
  const [openGroup, setOpenGroup] = useState<{ id: string; name: string } | null>(null)
  const groupApi = useMemo(() => agentGroupApi(agentId), [agentId])

  return (
    <Frame mark="ai-agent" title={agent?.name ?? 'Agent'} description={agent ? `${agent.platform} · ${agent.description || 'No description'}` : 'Loading…'}>
      <div>
        <Button size="sm" variant="ghost" onClick={onBack}>
          <ArrowLeft aria-hidden />
          Back
        </Button>
      </div>
      {error && <ErrorAlert text={error} />}
      {!agent ? (
        <Loading />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList className="w-full overflow-x-auto">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="users">Users &amp; groups</TabsTrigger>
            <TabsTrigger value="data">Data &amp; tools</TabsTrigger>
            <TabsTrigger value="governance">Governance</TabsTrigger>
            <TabsTrigger value="findings">Findings ({agent.findingsList.length})</TabsTrigger>
            <TabsTrigger value="cost">Cost</TabsTrigger>
            <TabsTrigger value="recertify">Recertification</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="pt-4">
            <Card title="Overview">
              <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <Fact label="Platform">{agent.platform}</Fact>
                <Fact label="Status">{agent.status}</Fact>
                <Fact label="Owners">{agent.owners.length ? agent.owners.join(', ') : <span className="text-destructive">None</span>}</Fact>
                <Fact label="Sponsor">{agent.sponsor ?? '—'}</Fact>
                <Fact label="Classification">{agent.classification ?? '—'}</Fact>
                <Fact label="Reaches data as">{agent.runsAs === 'application' ? 'Its own identity (application)' : 'The person using it (delegated)'}</Fact>
                <Fact label="Model">{agent.model ?? '—'}</Fact>
                <Fact label="Created">{agent.createdAt ? date(agent.createdAt) : '—'}</Fact>
                <Fact label="Last activity">{agent.lastActivity ? date(agent.lastActivity) : 'Not reported'}</Fact>
                <Fact label="Source id">
                  <span className="font-mono text-xs break-all">{agent.sourceId}</span>
                </Fact>
              </dl>
              {agent.sourceUrl && (
                <a href={agent.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                  Open in {agent.platform}
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              )}
            </Card>
          </TabsContent>

          <TabsContent value="users" className="pt-4">
            <Card title="Who can use this agent">
              {agent.audience.length === 0 && <p className="text-sm text-muted-foreground">The platform didn&apos;t report an audience.</p>}
              <ul className="flex flex-col divide-y divide-border/60">
                {agent.audience.map((e) => (
                  <li key={`${e.kind}:${e.id || e.displayName}`} className="flex flex-wrap items-center gap-3 py-2.5">
                    <Users className="size-4 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="font-medium text-foreground">{e.displayName}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {e.kind === 'group' ? 'Group' : e.kind === 'user' ? 'Person' : e.kind === 'everyone' ? 'Everyone' : 'Owners only'}
                      </span>
                    </span>
                    {e.kind === 'group' && e.id && (
                      <Button size="sm" variant="outline" onClick={() => setOpenGroup({ id: e.id, name: e.displayName })}>
                        Review members
                      </Button>
                    )}
                    {e.kind === 'everyone' && <span className="text-xs text-muted-foreground">Can&apos;t be narrowed here: change it on the platform.</span>}
                  </li>
                ))}
              </ul>
            </Card>
          </TabsContent>

          <TabsContent value="data" className="pt-4">
            <div className="grid gap-4 xl:grid-cols-2">
              <Card title="Knowledge sources">
                {agent.knowledge.length === 0 ? (
                  <p className="text-sm text-muted-foreground">None reported.</p>
                ) : (
                  <ul className="flex flex-col gap-2 text-sm">
                    {agent.knowledge.map((k, i) => (
                      <li key={i}>
                        <span className="font-medium text-foreground">{k.label}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{k.kind}</span>
                        {k.url && <div className="text-xs break-all text-muted-foreground">{k.url}</div>}
                        {k.workspaceId && <div className="text-xs text-primary">Governed RENORYS workspace: permissions scanned</div>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card title="Tools and connectors">
                {agent.tools.length === 0 ? (
                  <p className="text-sm text-muted-foreground">None reported.</p>
                ) : (
                  <ul className="flex flex-col gap-2 text-sm">
                    {agent.tools.map((t) => (
                      <li key={t.name} className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{t.name}</span>
                        <span className="text-xs text-muted-foreground">{t.kind}</span>
                        {t.writes && <ToneBadge tone="warning">Changes data</ToneBadge>}
                        {t.external && <ToneBadge tone="warning">Sends outside</ToneBadge>}
                        {agent.governance.approvedTools.includes(t.name) && <ToneBadge tone="success">Approved</ToneBadge>}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="governance" className="pt-4">
            <GovernanceForm agent={agent} onSaved={refresh} />
          </TabsContent>

          <TabsContent value="findings" className="pt-4">
            <FindingsCard agent={agent} />
          </TabsContent>

          <TabsContent value="cost" className="pt-4">
            <CostCard agent={agent} />
          </TabsContent>

          <TabsContent value="recertify" className="pt-4">
            <RecertifyCard agent={agent} onDone={refresh} onReviewGroups={() => setTab('users')} />
          </TabsContent>
        </Tabs>
      )}
      <GroupMembersDialog
        api={groupApi}
        groupRef={openGroup?.id ?? null}
        fallbackName={openGroup?.name}
        onOpenChange={(open) => !open && setOpenGroup(null)}
      />
    </Frame>
  )
}

function CostCard({ agent }: { agent: AgentDetail }) {
  const c = agent.cost
  return (
    <Card title={`Cost${c?.period ? ` · ${c.period}` : ''}`}>
      {!c ? (
        <p className="text-sm text-muted-foreground">No cost information.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={money(c.total, c.currency)} label="This month" sub={c.estimated ? 'Estimate' : undefined} />
            <Stat value={money(c.metered, c.currency)} label="Pay-as-you-go" sub="New spend this agent caused" />
            <Stat value={money(c.licence, c.currency)} label="Covered by licences" sub="Its share of what's already paid" />
            <Stat value={BILLING_LABEL[c.billing] ?? c.billing} label="How it's paid for" />
          </div>
          <p className="text-sm text-foreground">{c.basis}</p>
          {agent.usage && (
            <dl className="grid gap-3 sm:grid-cols-3">
              {Object.entries(agent.usage)
                .filter(([k, v]) => v !== null && v !== '' && k !== 'period')
                .map(([k, v]) => (
                  <Fact key={k} label={k.replace(/_/g, ' ')}>
                    {typeof v === 'number' ? v.toLocaleString('en-GB') : String(v)}
                  </Fact>
                ))}
            </dl>
          )}
          <p className="text-xs text-muted-foreground">
            Prices are set under Connected Platforms, Pricing. Microsoft&apos;s invoice is the final figure; this splits it
            agent by agent.
          </p>
        </>
      )}
    </Card>
  )
}

const PRICE_FIELDS: { key: keyof Pricing; label: string }[] = [
  { key: 'copilot_licence_per_user', label: 'Microsoft 365 Copilot licence (per user / month)' },
  { key: 'credit_payg', label: 'Copilot Credit, pay-as-you-go (per credit)' },
  { key: 'credit_pack_price', label: 'Prepaid credit pack price' },
  { key: 'credit_pack_size', label: 'Credits in a pack' },
  { key: 'credits_per_message', label: 'Credits per Copilot Studio message' },
  { key: 'messages_per_conversation', label: 'Messages per conversation' },
]

function PricingCard() {
  const { data, error, refresh } = useApi(getAgentPricing)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const save = async () => {
    setBusy(true)
    setSaveError(null)
    try {
      await updateAgentPricing(
        Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v)])) as Partial<Pricing>,
      )
      setDraft({})
      refresh()
    } catch (c) {
      setSaveError(message(c, "Couldn't save the prices."))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card title="Pricing">
      {error && <ErrorAlert text={error} />}
      {!data ? (
        <Loading />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {data.list_prices
              ? 'List prices in GBP. Enter your contract prices so costs match your invoices.'
              : 'Your organisation\u2019s prices.'}{' '}
            Pay-as-you-go is billed to Azure; prepaid packs and Copilot licences are shared across the agents that use
            them.
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {PRICE_FIELDS.map((f) => (
              <label key={f.key} className="flex flex-col gap-1 text-sm">
                <span className="text-foreground">{f.label}</span>
                <Input
                  type="number"
                  step="any"
                  disabled={!data.canEdit}
                  value={draft[f.key] ?? String(data[f.key] ?? '')}
                  onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                />
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Foundry models (per million tokens, input / output):{' '}
            {Object.entries(data.models)
              .map(([m, [i, o]]) => `${m} ${money(i, data.currency)} / ${money(o, data.currency)}`)
              .join(' · ')}
          </p>
          {saveError && <ErrorAlert text={saveError} />}
          {data.canEdit && (
            <div className="flex justify-end">
              <Button onClick={() => void save()} disabled={busy || Object.keys(draft).length === 0}>
                {busy && <Loader2 className="animate-spin" aria-hidden />}
                Save prices
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  )
}

function FindingsCard({ agent }: { agent: AgentDetail }) {
  return (
    <Card title="Findings">
      {agent.findingsList.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-foreground">
          <CircleCheck className="size-4 text-success" aria-hidden />
          No open findings.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/60">
          {agent.findingsList.map((f) => (
            <li key={f.ruleId} className="flex flex-col gap-1 py-2.5">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                <ToneBadge tone={SEVERITY[f.severity]}>{f.severity}</ToneBadge>
                {f.ruleId} · {f.title}
                {f.blocksSignOff && <span className="text-xs text-destructive">Blocks a clean sign-off</span>}
              </span>
              <span className="text-sm text-muted-foreground">{f.detail}</span>
              <span className="text-xs text-foreground/80">What to do: {f.remedy}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function GovernanceForm({ agent, onSaved }: { agent: AgentDetail; onSaved: () => void }) {
  const g = agent.governance
  const [sponsor, setSponsor] = useState(g.sponsor ?? '')
  const [owners, setOwners] = useState(g.owners.join(', '))
  const [classification, setClassification] = useState(g.classification ?? '')
  const [approvedAudience, setApprovedAudience] = useState<string>(g.approvedAudience ?? '')
  const [interval, setReviewInterval] = useState(String(g.reviewIntervalMonths))
  const [expires, setExpires] = useState(g.expiresAt ? g.expiresAt.slice(0, 10) : '')
  const [approvedTools, setApprovedTools] = useState<string[]>(g.approvedTools)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const save = async () => {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      await updateAgentGovernance(agent.id, {
        sponsor: sponsor.trim() || null,
        owners: owners.split(',').map((o) => o.trim()).filter(Boolean),
        classification: classification || null,
        approvedAudience: (approvedAudience || null) as AudienceScope | null,
        reviewIntervalMonths: Number(interval) as 3 | 6 | 12,
        expiresAt: expires ? new Date(`${expires}T00:00:00Z`).toISOString() : null,
        approvedTools,
      })
      setSaved(true)
      onSaved()
    } catch (c) {
      setError(message(c, "Couldn't save the governance details."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Governance">
      <p className="text-sm text-muted-foreground">
        Kept by RENORYS alongside what {agent.platform} reports, and used by the findings and recertification.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-foreground">Accountable sponsor</span>
          <Input value={sponsor} onChange={(e) => setSponsor(e.target.value)} placeholder="name@cloudaventa.onmicrosoft.com" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-foreground">Owners {agent.platformOwners.length ? '(in addition to the platform’s)' : '(the platform records none)'}</span>
          <Input value={owners} onChange={(e) => setOwners(e.target.value)} placeholder="Up to two, separated by commas" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-foreground">Classification</span>
          <select className={selectClass} value={classification} onChange={(e) => setClassification(e.target.value)}>
            <option value="">Not classified</option>
            {CLASSIFICATIONS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-foreground">Approved audience</span>
          <select className={selectClass} value={approvedAudience} onChange={(e) => setApprovedAudience(e.target.value)}>
            <option value="">Not set</option>
            {(Object.keys(SCOPE_LABEL) as AudienceScope[]).map((s) => (
              <option key={s} value={s}>
                {SCOPE_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-foreground">Recertify every</span>
          <select className={selectClass} value={interval} onChange={(e) => setReviewInterval(e.target.value)}>
            <option value="3">3 months</option>
            <option value="6">6 months</option>
            <option value="12">12 months</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-foreground">Approved until (optional)</span>
          <Input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </label>
      </div>
      {agent.tools.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-foreground">Approved tools for this agent</legend>
          {agent.tools.map((t) => (
            <label key={t.name} className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={approvedTools.includes(t.name)}
                onChange={(e) =>
                  setApprovedTools((list) => (e.target.checked ? [...list, t.name] : list.filter((x) => x !== t.name)))
                }
              />
              {t.name}
            </label>
          ))}
        </fieldset>
      )}
      {error && <ErrorAlert text={error} />}
      <div className="flex items-center justify-end gap-3">
        {saved && <span className="text-sm text-success">Saved.</span>}
        <Button onClick={() => void save()} disabled={busy}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Save
        </Button>
      </div>
    </Card>
  )
}

function RecertifyCard({ agent, onDone, onReviewGroups }: { agent: AgentDetail; onDone: () => void; onReviewGroups: () => void }) {
  const blocked = Boolean(agent.signOffBlock)
  const [chosen, setOutcome] = useState(OUTCOMES[0].id)
  const outcome = blocked && (chosen === 'No changes needed' || chosen === 'Access removed') ? 'Changes requested' : chosen
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await recertifyAgent(agent.id, outcome, notes || undefined)
      setNotes('')
      onDone()
    } catch (c) {
      setError(message(c, "Couldn't record the recertification."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <Card title="Recertify">
        <p className="text-sm text-muted-foreground">
          Last reviewed {agent.governance.lastReviewedAt ? `${date(agent.governance.lastReviewedAt)} by ${agent.governance.lastReviewedBy}` : 'never'}
          {agent.nextReview && ` · next due ${date(agent.nextReview)}`}.
        </p>
        <ol className="list-decimal pl-5 text-sm text-foreground">
          <li>
            Review who can use it in{' '}
            <button type="button" className="text-primary hover:underline" onClick={onReviewGroups}>
              Users &amp; groups
            </button>
            : open each group, check nested groups, and remove anyone who shouldn&apos;t have it.
          </li>
          <li>Check its knowledge sources, tools and findings.</li>
          <li>Record the outcome.</li>
        </ol>
        {agent.signOffBlock && (
          <p className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive" data-testid="agent-signoff-blocked">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {agent.signOffBlock} Fix it or record an approved exception before a clean sign-off.
          </p>
        )}
        <RadioGroup value={outcome} onValueChange={(v) => setOutcome(v as string)} aria-label="Outcome">
          {OUTCOMES.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-start gap-2.5 rounded-md px-1 py-1">
              <RadioGroupItem value={o.id} className="mt-0.5" disabled={blocked && (o.id === 'No changes needed' || o.id === 'Access removed')} />
              <span className="flex flex-col">
                <span className="text-sm font-medium text-foreground">{o.id}</span>
                <span className="text-xs text-muted-foreground">{o.hint}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What you changed, or why (required unless no changes were needed)" aria-label="Notes" />
        {error && <ErrorAlert text={error} />}
        <div className="flex justify-end">
          <Button onClick={() => void submit()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Complete recertification
          </Button>
        </div>
      </Card>
      <Card title="History">
        {agent.reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not recertified yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border/60 text-sm">
            {agent.reviews.map((r) => (
              <li key={r.id} className="flex flex-col gap-0.5 py-2">
                <span className="font-medium text-foreground">{r.outcome}</span>
                <span className="text-xs text-muted-foreground">
                  {date(r.at)} · {r.by}
                </span>
                {r.notes && <span className="text-xs text-foreground/80">{r.notes}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

/* ---------------------------------------------------------------- findings, recertification, platforms */

export function AgentFindingsPage({ navigate }: { navigate: Navigate }) {
  const { data, error, refresh } = useApi(listAgentFindings)
  const [selected, setSelected] = useState<string | null>(null)
  if (selected) {
    return <AgentDetailView agentId={selected} initialTab="findings" onBack={() => (setSelected(null), refresh())} navigate={navigate} />
  }
  return (
    <Frame mark="security" title="Agent policy violations" description="Open violations across every agent, worst first: rules AG-001 to AG-015, KS-001 and KS-002.">
      {error && <ErrorAlert text={error} />}
      {!data ? (
        <Loading />
      ) : (
        <Card title={`${data.length} open finding(s)`}>
          <Table head={['Severity', 'Rule', 'Agent', 'Detail', 'What to do', '']} min={1000}>
            {data.map((f) => (
              <tr key={`${f.agentId}:${f.ruleId}`} className="border-b border-border/50 align-top last:border-0">
                <td className={td}>
                  <ToneBadge tone={SEVERITY[f.severity]}>{f.severity}</ToneBadge>
                </td>
                <td className={td}>
                  {f.ruleId} · {f.title}
                </td>
                <td className={td}>
                  <button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setSelected(f.agentId)}>
                    {f.agentName}
                  </button>
                  <div className="text-xs text-muted-foreground">{f.platform}</div>
                </td>
                <td className={td}>{f.detail}</td>
                <td className={td}>{f.remedy}</td>
                <td className={td}>
                  <Button size="sm" variant="outline" onClick={() => setSelected(f.agentId)}>
                    Fix
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </Frame>
  )
}

export function AgentRecertificationPage({ navigate }: { navigate: Navigate }) {
  const { data, error, refresh } = useApi(listRegistryAgents)
  const [selected, setSelected] = useState<string | null>(null)
  if (selected) {
    return <AgentDetailView agentId={selected} initialTab="recertify" onBack={() => (setSelected(null), refresh())} navigate={navigate} />
  }
  const due = (data ?? [])
    .filter((a) => a.status === 'active')
    .sort((a, b) => Number(b.reviewOverdue) - Number(a.reviewOverdue) || (a.nextReview ?? '').localeCompare(b.nextReview ?? ''))
  return (
    <Frame mark="approvals" title="Agent recertification" description="Confirm each agent is still needed, owned and used by the right people. Open an agent to review its groups and sign off.">
      {error && <ErrorAlert text={error} />}
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={due.filter((a) => a.reviewOverdue).length} label="Overdue" danger={due.some((a) => a.reviewOverdue)} />
            <Stat value={due.filter((a) => !a.reviewOverdue && a.nextReview && new Date(a.nextReview).getTime() < Date.now() + 30 * 864e5).length} label="Due in 30 days" />
            <Stat value={due.filter((a) => a.highFindings).length} label="With high findings" sub="Can't be signed off clean" />
            <Stat value={due.length} label="Active agents" />
          </div>
          <Card title="Agents to recertify">
            <AgentTable agents={due} onOpen={setSelected} action="Recertify" />
          </Card>
        </>
      )}
    </Frame>
  )
}

export function ConnectedPlatformsPage() {
  const { data, error, refresh } = useApi(listAgentSources)
  return (
    <Frame mark="entra-id" title="Connected platforms" description="Where RENORYS discovers agents, and what each connection can and can't see.">
      {error && <ErrorAlert text={error} />}
      {!data ? (
        <Loading />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {data.lastSync ? `Last discovery ${date(data.lastSync.at)} by ${data.lastSync.by}. Runs with the tenant sync every 10 minutes.` : 'Not discovered yet.'}
            </p>
            <SyncButton onDone={refresh} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {data.sources.map((s) => (
              <Card key={s.key} title={s.platform}>
                <div className="flex flex-wrap items-center gap-2">
                  <ToneBadge tone={SOURCE_TONE[s.status]}>{SOURCE_LABEL[s.status]}</ToneBadge>
                  <span className="text-sm text-muted-foreground">{s.agents} agent(s)</span>
                </div>
                <p className="text-sm text-foreground">{s.detail}</p>
                {s.remedy && <p className="text-xs text-foreground/80">To connect: {s.remedy}</p>}
                {s.unsupported.length > 0 && (
                  <p className="text-xs text-muted-foreground">Not available from this source: {s.unsupported.join('; ')}.</p>
                )}
              </Card>
            ))}
          </div>
          <PricingCard />
        </>
      )}
    </Frame>
  )
}
