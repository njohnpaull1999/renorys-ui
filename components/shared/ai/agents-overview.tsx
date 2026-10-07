'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bot, ClipboardCheck, FileText, Loader2, Plus, Settings2, ShieldCheck, UserRound } from 'lucide-react'

import { listAgents, focusAgent, audienceLabel, type Agent } from '@/lib/api/agents'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { DataSourceBanner } from '@/components/shared/data-source'
import { MetricTile } from '@/components/shared/metric-tile'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { useCurrentUser } from '@/hooks/use-current-user'
import {
  CopilotStudioNotice,
  Page,
  STATUS_HINT,
  STATUS_TONE,
  errorText,
  formatDate,
  useDirectory,
} from '@/components/shared/ai/agents-common'

/** Loads agents and re-polls while any is still provisioning. */
export function useAgents(mine: boolean) {
  const [agents, setAgents] = useState<Agent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    listAgents(mine)
      .then((a) => {
        setAgents(a)
        setError(null)
      })
      .catch((e) => setError(errorText(e)))
  }, [mine])
  useEffect(load, [load])
  const provisioning = agents?.some((a) => a.status === 'Provisioning') ?? false
  useEffect(() => {
    if (!provisioning) return
    const t = setInterval(load, 2500)
    return () => clearInterval(t)
  }, [provisioning, load])
  return { agents, error, reload: load, setAgents }
}

const PRINCIPLES = [
  { title: 'Two accountable owners', detail: 'Every agent has a primary and a different secondary owner who manage it.' },
  {
    title: 'External sharing means External Limited',
    detail: 'An agent that serves external users must be classified External Limited, and only those agents may be.',
  },
  {
    title: 'No organisation-wide sensitive agents',
    detail: 'Strictly Confidential, GDPR or sensitive-information agents are limited to a division or named people.',
  },
  { title: 'Review every 180 days', detail: 'Owners confirm sources, audience and capabilities; overdue agents show Review Required.' },
  { title: 'Everything is audited', detail: 'Creation, ownership, knowledge, audience, capability and review changes are logged.' },
]

export function AiOverviewPage({ navigate }: { navigate: Navigate }) {
  const { agents, error } = useAgents(false)
  const { user } = useCurrentUser()
  const me = user?.upn.toLowerCase()
  const mine = useMemo(
    () =>
      (agents ?? []).filter((a) => me && [a.primaryOwner, a.secondaryOwner].some((o) => o.toLowerCase() === me)),
    [agents, me],
  )
  const count = (status: Agent['status']) => (agents ? agents.filter((a) => a.status === status).length : null)
  const loading = agents === null && !error

  return (
    <Page
      title="AI & Agents"
      description="Create, govern and review the AI agents people use across the organisation."
      action={
        <Button onClick={() => navigate('ai-create-agent')} title="Start the six-step Create Agent wizard">
          <Plus data-icon="inline-start" />
          Create agent
        </Button>
      }
    >
      <DataSourceBanner error={error} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile
          icon={UserRound}
          tone="info"
          label="My agents"
          value={agents ? mine.length : null}
          hint="Agents you own"
          loading={loading}
          onSelect={() => navigate('ai-my-agents')}
        />
        <MetricTile
          icon={Bot}
          tone="success"
          label="Active"
          value={count('Active')}
          hint="Published and in use"
          loading={loading}
          onSelect={() => navigate('ai-manage-agents')}
        />
        <MetricTile
          icon={ClipboardCheck}
          tone="governance"
          label="Review required"
          value={count('Review Required')}
          hint="180-day review overdue"
          loading={loading}
          onSelect={() => navigate('ai-manage-agents')}
        />
        <MetricTile
          icon={Loader2}
          tone="warning"
          label="Provisioning"
          value={count('Provisioning')}
          hint="Being set up now"
          loading={loading}
          onSelect={() => navigate('ai-manage-agents')}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>What are agents?</CardTitle>
            <CardDescription>
              An agent is a Copilot assistant grounded in chosen knowledge — SharePoint sites, libraries, files,
              Dataverse, websites or Polaris workspaces — that answers, summarises or drafts for a defined audience.
              Polaris records who owns it, what it can reach and who can use it, and keeps that under review.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <ShieldCheck className="size-4 text-governance" aria-hidden />
              Governance principles
            </h2>
            <ul className="flex flex-col gap-2">
              {PRINCIPLES.map((p) => (
                <li key={p.title} className="text-sm">
                  <span className="font-medium text-foreground">{p.title}.</span>{' '}
                  <span className="text-muted-foreground">{p.detail}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-3">
          <QuickLink
            icon={Plus}
            title="Create agent"
            detail="Six steps: details, knowledge, audience, capabilities, governance, review."
            onClick={() => navigate('ai-create-agent')}
          />
          <QuickLink
            icon={Settings2}
            title="Manage agents"
            detail="Every agent, with search, filters, reviews and the audit trail."
            onClick={() => navigate('ai-manage-agents')}
          />
          <QuickLink
            icon={FileText}
            title="AI Document Generator"
            detail="Draft governed documents from approved templates."
            onClick={() => navigate('ai-document-generator')}
          />
          <CopilotStudioNotice />
        </div>
      </div>
    </Page>
  )
}

function QuickLink({
  icon: Icon,
  title,
  detail,
  onClick,
}: {
  icon: typeof Plus
  title: string
  detail: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={detail}
      className="flex items-start gap-3 rounded-xl border border-border/70 bg-card px-4 py-3 text-left shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
    >
      <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{title}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </button>
  )
}

export function MyAgentsPage({ navigate }: { navigate: Navigate }) {
  const { agents, error } = useAgents(true)
  const { nameOf, divisionName } = useDirectory()

  const open = (id: string) => {
    focusAgent(id)
    navigate('ai-manage-agents')
  }

  return (
    <Page
      title="My agents"
      description="Agents you own as primary or secondary owner. Open one to manage it."
      action={
        <Button onClick={() => navigate('ai-create-agent')} title="Start the Create Agent wizard">
          <Plus data-icon="inline-start" />
          Create agent
        </Button>
      }
    >
      <DataSourceBanner error={error} />
      {agents === null && !error && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      )}
      {agents?.length === 0 && (
        <Empty className="border border-dashed border-border">
          <EmptyHeader>
            <EmptyTitle>You don&apos;t own any agents yet</EmptyTitle>
            <EmptyDescription>Create one to give a team an assistant grounded in its own content.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => navigate('ai-create-agent')}>Create agent</Button>
          </EmptyContent>
        </Empty>
      )}
      {agents && agents.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="my-agents">
          {agents.map((a) => (
            <Card key={a.id} size="sm" className="gap-3">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="truncate">{a.name}</CardTitle>
                  <span title={STATUS_HINT[a.status]}>
                    <ToneBadge tone={STATUS_TONE[a.status]}>{a.status}</ToneBadge>
                  </span>
                </div>
                <CardDescription className="line-clamp-2">{a.description || a.businessPurpose}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  <Meta label="Division" value={divisionName(a.division)} />
                  <Meta label="Classification" value={a.classification} />
                  <Meta label="Audience" value={audienceLabel(a.audience.kind)} />
                  <Meta label="Knowledge sources" value={String(a.knowledgeSources.length)} />
                  <Meta label="Owners" value={`${nameOf(a.primaryOwner)}, ${nameOf(a.secondaryOwner)}`} />
                  <Meta label="Review due" value={formatDate(a.reviewDue)} />
                </dl>
                <div className="flex items-center justify-between gap-2">
                  {a.demo ? (
                    <span className="text-xs text-muted-foreground" title="Seeded so the screen isn't empty">
                      Demo agent
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Updated {formatDate(a.updatedAt)}</span>
                  )}
                  <Button size="sm" variant="outline" onClick={() => open(a.id)} title="Open in Manage Agents">
                    Manage
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </Page>
  )
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate text-foreground">{value}</dd>
    </div>
  )
}
