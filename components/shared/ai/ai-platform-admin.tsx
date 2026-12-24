'use client'

/**
 * Administration → AI & Platform (read only).
 *
 * The AI and Power Platform counterpart of the workspace administration pages:
 * the rules RENORYS applies to agents and Copilot, the agent creation options,
 * recertification, the data policy RENORYS gives every environment it creates,
 * connected platforms and pricing. Rules and policy contents mirror the API
 * (`app/domain/agent_registry.py` RULES, `copilot_live.py`, `power_platform_admin.py`);
 * platforms and pricing are read live. Editing is a later step.
 */

import { useState } from 'react'
import { useApi } from '@/hooks/use-api'
import { Switch } from '@/components/ui/switch'
import { PLATFORMS } from '@/lib/api/agents'
import { getAiPlatformAdmin } from '@/lib/api/ai-governance'
import { Card, Frame, Loading, SEVERITY, Table, date, td } from '@/components/shared/ai/copilot-governance'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'

type Rule = [id: string, title: string, severity: 'High' | 'Medium' | 'Low', area: string]

const AGENT_RULES: Rule[] = [
  ['AG-001', 'Agent has no valid owner', 'High', 'Ownership'],
  ['AG-002', 'Agent has no accountable sponsor', 'Medium', 'Ownership'],
  ['AG-003', 'Agent has excessive permissions', 'High', 'Permissions'],
  ['AG-004', 'Knowledge source has unreviewed unique permissions', 'Medium', 'Knowledge'],
  ['AG-005', 'Sensitive knowledge source is shared outside the organisation', 'High', 'Knowledge'],
  ['AG-006', 'Agent uses an unapproved tool or connector', 'Medium', 'Tools'],
  ['AG-007', 'Agent classification is missing', 'Medium', 'Classification'],
  ['AG-008', 'Agent recertification is overdue', 'Medium', 'Recertification'],
  ['AG-009', 'Agent is still active after its approved expiry', 'High', 'Lifecycle'],
  ['AG-010', 'Agent is owned by a disabled account', 'High', 'Ownership'],
  ['AG-011', 'Agent identity holds privileged roles', 'High', 'Permissions'],
  ['AG-012', "Agent's audience exceeds its approved scope", 'High', 'Audience'],
  ['AG-013', 'Agent handling conflicts with its classification', 'Medium', 'Classification'],
  ['AG-014', "Restricted knowledge reachable through the agent's own identity", 'High', 'Permissions'],
  ['AG-015', "Agent isn't registered in RENORYS (unmanaged)", 'Medium', 'Lifecycle'],
  ['KS-001', 'Strictly Confidential knowledge in an agent shared beyond its owners', 'High', 'Knowledge'],
  ['KS-002', "Agent's knowledge is more sensitive than the agent's classification", 'High', 'Knowledge'],
]

const COPILOT_RULES: Rule[] = [
  ['CP-001', 'Sensitive site overshared and visible to Copilot', 'High', 'Oversharing'],
  ['CP-002', 'Unlabelled site open widely and visible to Copilot', 'Medium', 'Oversharing'],
  ['CP-003', 'Copilot surfaced Strictly Confidential content', 'Medium', 'Audit'],
  ['CP-004', 'Jailbreak or prompt-injection attempt', 'High', 'Audit'],
  ['CP-005', 'Copilot licence unused for 30 days, or on a disabled account', 'Low', 'Licences'],
  ['CP-006', 'DLP policy matched sensitive information (GDPR / PII)', 'High', 'Data protection'],
  ['CP-007', 'Workspace is internal-only but SharePoint allows guests', 'Medium', 'Oversharing'],
  ['CP-008', "Strictly Confidential site used as an agent's knowledge", 'High', 'Agents'],
  ['CP-009', 'Sensitive agent shared widely, or knowledge above its classification', 'High', 'Agents'],
]

const CLASSIFICATIONS: [name: string, audience: string, knowledge: string][] = [
  ['Internal', 'Selected people, or the whole organisation', 'Internal'],
  ['Confidential', 'Selected people and groups (not organisation-wide)', 'Internal, Confidential'],
  ['Strictly Confidential', 'Its owners and named people only', 'Any, including Strictly Confidential'],
  ['External Limited', 'Selected people, never guests', 'Internal'],
]

const POLICY: [group: string, tone: 'success' | 'neutral' | 'danger', items: string][] = [
  [
    'Business',
    'success',
    'SharePoint, OneDrive for Business, Outlook, Teams, Dataverse, Excel, Planner, Forms, Approvals, Azure OpenAI, ' +
      'Microsoft Copilot Studio, Work IQ SharePoint MCP; Copilot Studio SharePoint and document knowledge, ' +
      'Teams + Microsoft 365 and SharePoint channels, Direct Line',
  ],
  ['Non-business', 'neutral', 'Everything else (Standard policy only); public-website knowledge under Standard'],
  [
    'Blocked',
    'danger',
    'Dropbox, Gmail, Google Drive, Box, X, Facebook, Slack, Twilio; Copilot Studio chat without sign-in, ' +
      'Facebook and WhatsApp channels, skills, HTTP; public-website knowledge under Business data only',
  ],
]

function RuleTable({ rules }: { rules: Rule[] }) {
  // On/off per rule, on this page only (enforcement isn't switchable yet).
  const [off, setOff] = useState<Record<string, boolean>>({})
  return (
    <Table head={['Rule', 'What it detects', 'Area', 'Severity', 'Status']} min={640}>
      {rules.map(([id, title, severity, area]) => (
        <tr key={id} className="border-b border-border/50 last:border-0">
          <td className={`${td} font-medium whitespace-nowrap`}>{id}</td>
          <td className={td}>{title}</td>
          <td className={`${td} text-muted-foreground`}>{area}</td>
          <td className={td}>
            <ToneBadge tone={SEVERITY[severity]}>{severity}</ToneBadge>
          </td>
          <td className={td}>
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={!off[id]}
                onCheckedChange={(on) => setOff((cur) => ({ ...cur, [id]: !on }))}
                aria-label={`${id} ${off[id] ? 'off' : 'on'}`}
              />
              <span className={off[id] ? 'text-muted-foreground' : 'text-foreground'}>{off[id] ? 'Off' : 'On'}</span>
            </label>
          </td>
        </tr>
      ))}
    </Table>
  )
}

export function AiPlatformAdminPage({ navigate }: { navigate: Navigate }) {
  // One Service Administrator read; the Agent Governance pages keep their own endpoints.
  const admin = useApi(getAiPlatformAdmin)
  const sources = { ...admin, data: admin.data?.sources }
  const pricing = { ...admin, data: admin.data?.pricing }
  const money = (v: number) =>
    v.toLocaleString('en-GB', { style: 'currency', currency: pricing.data?.currency || 'GBP', maximumFractionDigits: 4 })

  return (
    <Frame
      title="AI & Platform administration"
      description="The rules, defaults and connections RENORYS applies to Copilot, agents and Power Platform environments. Read only."
    >
      <Card title="Agent rules">
        <p className="text-sm text-muted-foreground">
          Applied to every agent in the registry. High findings block a clean recertification until fixed or excepted.
          See them in <button className="text-primary hover:underline" onClick={() => navigate('agent-findings')}>Agent Policy Violations</button>.
        </p>
        <RuleTable rules={AGENT_RULES} />
      </Card>

      <Card title="Copilot rules">
        <p className="text-sm text-muted-foreground">
          Applied to Microsoft 365 Copilot: oversharing, audit, licences, DLP and agents. See them in{' '}
          <button className="text-primary hover:underline" onClick={() => navigate('copilot-violations')}>Copilot Policy Violations</button>.
        </p>
        <RuleTable rules={COPILOT_RULES} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Agent creation">
          <Table head={['Where it runs', 'What RENORYS does']} min={360}>
            {PLATFORMS.map((p) => (
              <tr key={p.id} className="border-b border-border/50 last:border-0">
                <td className={`${td} font-medium whitespace-nowrap`}>{p.label}</td>
                <td className={`${td} text-muted-foreground`}>{p.hint}</td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Classification and audience">
          <Table head={['Classification', 'Audience allowed', 'Knowledge allowed']} min={420}>
            {CLASSIFICATIONS.map(([name, audience, knowledge]) => (
              <tr key={name} className="border-b border-border/50 last:border-0">
                <td className={`${td} font-medium whitespace-nowrap`}>{name}</td>
                <td className={td}>{audience}</td>
                <td className={`${td} text-muted-foreground`}>{knowledge}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Recertification">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Cadence</dt>
            <dd>Every 6 months from creation or the last review</dd>
            <dt className="text-muted-foreground">Overdue</dt>
            <dd>Raises AG-008; reviewers see it in Agent Recertification</dd>
            <dt className="text-muted-foreground">Sign-off</dt>
            <dd>Blocked while High findings are open, unless an exception is approved with a reason</dd>
            <dt className="text-muted-foreground">Expiry</dt>
            <dd>An agent active after its approved expiry raises AG-009</dd>
          </dl>
        </Card>

        <Card title="Power Platform environments">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Types</dt>
            <dd>Sandbox and Trial without approval; Production needs a second approver and a security group</dd>
            <dt className="text-muted-foreground">Region</dt>
            <dd>Europe &amp; UK macro region</dd>
            <dt className="text-muted-foreground">Access</dt>
            <dd>Limited to an Entra security group; Dataverse is added for it</dd>
            <dt className="text-muted-foreground">Data policy</dt>
            <dd>One RENORYS policy per environment, applied when it becomes active</dd>
          </dl>
        </Card>
      </div>

      <Card title="Data policy RENORYS applies">
        <Table head={['Group', 'Connectors']} min={480}>
          {POLICY.map(([group, tone, items]) => (
            <tr key={group} className="border-b border-border/50 last:border-0">
              <td className={`${td} whitespace-nowrap`}>
                <ToneBadge tone={tone}>{group}</ToneBadge>
              </td>
              <td className={td}>{items}</td>
            </tr>
          ))}
        </Table>
        <p className="text-xs text-muted-foreground">
          Business data only blocks every connector not listed as Business; Standard treats them as Non-business, which
          can&apos;t be mixed with Business in one app, flow or agent.
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Connected platforms">
          {sources.loading ? (
            <Loading />
          ) : sources.error ? (
            <p className="text-sm text-destructive">{sources.error}</p>
          ) : (
            <>
              <Table head={['Platform', 'Status', 'Agents']} min={360}>
                {(sources.data?.sources ?? []).map((s) => (
                  <tr key={s.key} className="border-b border-border/50 last:border-0">
                    <td className={`${td} font-medium`}>{s.platform}</td>
                    <td className={td}>
                      <ToneBadge tone={s.status === 'connected' ? 'success' : 'warning'}>{s.status}</ToneBadge>
                    </td>
                    <td className={`${td} tabular-nums`}>{s.agents}</td>
                  </tr>
                ))}
              </Table>
              <p className="text-xs text-muted-foreground">
                {sources.data?.lastSync
                  ? `Last discovery ${date(sources.data.lastSync.at)}. Runs with the tenant sync every 10 minutes.`
                  : 'Not discovered yet.'}
              </p>
            </>
          )}
        </Card>

        <Card title="Pricing used for agent cost">
          {pricing.loading ? (
            <Loading />
          ) : pricing.error || !pricing.data ? (
            <p className="text-sm text-destructive">{pricing.error ?? 'Pricing unavailable.'}</p>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Copilot licence</dt>
              <dd>{money(pricing.data.copilot_licence_per_user)} per user per month</dd>
              <dt className="text-muted-foreground">Copilot Studio credits</dt>
              <dd>
                {money(pricing.data.credit_payg)} each pay-as-you-go; {pricing.data.credits_per_message} per message
              </dd>
              <dt className="text-muted-foreground">Credit pack</dt>
              <dd>
                {money(pricing.data.credit_pack_price)} for {pricing.data.credit_pack_size.toLocaleString('en-GB')} credits
              </dd>
              <dt className="text-muted-foreground">Models</dt>
              <dd>{Object.keys(pricing.data.models).join(', ') || '—'}</dd>
            </dl>
          )}
        </Card>
      </div>
    </Frame>
  )
}
