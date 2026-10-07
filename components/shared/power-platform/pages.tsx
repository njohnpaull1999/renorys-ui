'use client'

import { useMemo, useState } from 'react'
import { AppWindow, Boxes, ClipboardCheck, Hourglass, Plus, ShieldAlert, Workflow } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { ListSearch } from '@/components/shared/list-page'
import { MetricTile } from '@/components/shared/metric-tile'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  getPowerPlatformOverview,
  listPpApps,
  listPpFlows,
  type PpApp,
  type PpFlow,
} from '@/lib/api/power-platform'
import {
  DemoBadge,
  DlpBadge,
  HeaderHint,
  LoadProblem,
  PpPage,
  SimulatedNotice,
  formatDate,
  formatRelative,
  useLoad,
} from './common'

export { EnvironmentsPage } from './environments'
export { CreateEnvironmentPage } from './create-environment'

// --- Overview -------------------------------------------------------------------

export function PowerPlatformOverviewPage({ navigate }: { navigate: Navigate }) {
  const { data, error, loading } = useLoad((s) => getPowerPlatformOverview(s))
  const v = (n: number | undefined) => (data ? (n ?? null) : null)

  return (
    <PpPage
      title="Power Platform"
      description="Self-service Power Platform with guardrails: request environments, and keep your apps and flows within policy."
      actions={
        <Button onClick={() => navigate('pp-create-environment')}>
          <Plus className="size-4" /> Request environment
        </Button>
      }
    >
      <SimulatedNotice />
      <LoadProblem error={error} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <MetricTile icon={Boxes} tone="info" label="Environments" value={v(data?.environments)} loading={loading}
          hint="Yours or requested" onSelect={() => navigate('pp-environments')} testId="pp-kpi-environments" />
        <MetricTile icon={AppWindow} tone="info" label="Apps" value={v(data?.apps)} loading={loading}
          hint="Apps you own" onSelect={() => navigate('pp-apps')} testId="pp-kpi-apps" />
        <MetricTile icon={Workflow} tone="info" label="Flows" value={v(data?.flows)} loading={loading}
          hint="Flows you own" onSelect={() => navigate('pp-flows')} testId="pp-kpi-flows" />
        <MetricTile icon={Hourglass} tone="warning" label="Requests in progress" value={v(data?.requestsPending)}
          loading={loading} hint="Pending approval or provisioning" onSelect={() => navigate('pp-environments')} />
        <MetricTile icon={ClipboardCheck} tone="governance" label="Awaiting your approval"
          value={v(data?.awaitingYourApproval)} loading={loading} hint="Production requests from others"
          onSelect={() => navigate('pp-environments')} />
        <MetricTile icon={ShieldAlert} tone="danger" label="DLP violations" value={v(data?.dlpIssues)}
          loading={loading} hint="Apps and flows breaking policy" onSelect={() => navigate('pp-flows')} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>What Power Platform governance means here</CardTitle>
            <CardDescription>The rules every environment, app and flow follows.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm text-foreground">
            <p>
              <span className="font-medium">Environments are requested, not improvised.</span>{' '}
              <span className="text-muted-foreground">
                Developer and Sandbox environments are created straight away; Production environments need approval
                from someone other than the requester and must be restricted to a security group.
              </span>
            </p>
            <p>
              <span className="font-medium">Every environment has two owners.</span>{' '}
              <span className="text-muted-foreground">
                A primary and a different secondary owner, so nothing is orphaned when someone moves on.
              </span>
            </p>
            <p>
              <span className="font-medium">Data loss prevention applies everywhere.</span>{' '}
              <span className="text-muted-foreground">{data?.dlpNote ?? 'Each environment sits under a DLP policy.'}</span>
            </p>
            <p>
              <span className="font-medium">Everything is audited.</span>{' '}
              <span className="text-muted-foreground">Requests, approvals and rejections are recorded in the audit log.</span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Quick actions</CardTitle>
            <CardDescription>Common tasks.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Button variant="outline" className="justify-start" onClick={() => navigate('pp-create-environment')}>
              <Plus className="size-4" /> Request an environment
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => navigate('pp-environments')}>
              <Boxes className="size-4" /> View my environments
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => navigate('pp-apps')}>
              <AppWindow className="size-4" /> Review my apps
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => navigate('pp-flows')}>
              <Workflow className="size-4" /> Check my flows
            </Button>
          </CardContent>
        </Card>
      </div>
    </PpPage>
  )
}

// --- Apps -----------------------------------------------------------------------

const appTone: Record<PpApp['status'], Tone> = { Published: 'success', Draft: 'neutral', Suspended: 'danger' }

function matches(q: string, ...values: string[]) {
  const needle = q.trim().toLowerCase()
  return !needle || values.some((v) => v.toLowerCase().includes(needle))
}

export function AppsPage({ navigate }: { navigate: Navigate }) {
  const { data, error, loading } = useLoad((s) => listPpApps(s))
  const [query, setQuery] = useState('')
  const rows = (data ?? []).filter((a) => matches(query, a.name, a.environmentName, a.type))

  const columns = useMemo<DataTableColumn<PpApp>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        sortValue: (a) => a.name.toLowerCase(),
        cell: (a) => (
          <span className="flex items-center gap-2">
            <span className="font-medium text-foreground">{a.name}</span>
            {a.source === 'demo' && <DemoBadge />}
          </span>
        ),
      },
      { id: 'env', header: 'Environment', sortValue: (a) => a.environmentName, cell: (a) => a.environmentName },
      {
        id: 'type',
        header: <HeaderHint label="Type" hint="Canvas apps are designed screen by screen; model-driven apps are generated from Dataverse tables." />,
        sortValue: (a) => a.type,
        cell: (a) => a.type,
      },
      {
        id: 'shared',
        header: <HeaderHint label="Shared with" hint="How many people or groups the app is shared with." />,
        align: 'end',
        sortValue: (a) => a.sharedWith,
        cell: (a) => <span className="tabular-nums">{a.sharedWith}</span>,
      },
      {
        id: 'modified',
        header: 'Last modified',
        className: 'hidden md:table-cell',
        sortValue: (a) => a.lastModified,
        cell: (a) => formatDate(a.lastModified),
      },
      { id: 'status', header: 'Status', sortValue: (a) => a.status, cell: (a) => <ToneBadge tone={appTone[a.status]}>{a.status}</ToneBadge> },
      {
        id: 'dlp',
        header: <HeaderHint label="DLP" hint="Whether the app's connectors comply with its environment's data policy." />,
        className: 'hidden lg:table-cell',
        sortValue: (a) => (a.dlpCompliant ? 1 : 0),
        cell: (a) => <DlpBadge compliant={a.dlpCompliant} problem={a.dlpProblem} />,
      },
    ],
    [],
  )

  return (
    <PpPage
      title="My Apps"
      description="Power Apps you own, where they live, who they're shared with and whether they're within policy."
      actions={<Button variant="outline" onClick={() => navigate('pp-environments')}>My environments</Button>}
    >
      <SimulatedNotice compact />
      <LoadProblem error={error} />
      <div className="flex flex-wrap items-center gap-2">
        <ListSearch value={query} onChange={setQuery} label="Search apps" placeholder="Search apps" />
      </div>
      <Card className="py-0">
        <DataTable
          ariaLabel="My Power Apps"
          columns={columns}
          rows={rows}
          rowKey={(a) => a.id}
          loading={loading && !data}
          empty={query ? 'No apps match your search.' : "You don't own any Power Apps."}
          countNoun="apps"
          initialSort={{ id: 'modified', dir: 'desc' }}
        />
      </Card>
    </PpPage>
  )
}

// --- Flows ----------------------------------------------------------------------

const flowTone: Record<PpFlow['state'], Tone> = { On: 'success', Off: 'neutral', Suspended: 'danger' }
const flowHint: Record<PpFlow['state'], string> = {
  On: 'Running: it starts whenever its trigger fires.',
  Off: 'Turned off by its owner; it will not run.',
  Suspended: 'Suspended by policy — usually a data (DLP) policy violation. Fix its connectors to turn it back on.',
}

export function FlowsPage({ navigate }: { navigate: Navigate }) {
  const { data, error, loading } = useLoad((s) => listPpFlows(s))
  const [query, setQuery] = useState('')
  const rows = (data ?? []).filter((f) => matches(query, f.name, f.environmentName, f.trigger, ...f.connectors))

  const columns = useMemo<DataTableColumn<PpFlow>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        sortValue: (f) => f.name.toLowerCase(),
        cell: (f) => (
          <span className="flex items-center gap-2">
            <span className="font-medium text-foreground">{f.name}</span>
            {f.source === 'demo' && <DemoBadge />}
          </span>
        ),
      },
      { id: 'env', header: 'Environment', className: 'hidden md:table-cell', sortValue: (f) => f.environmentName, cell: (f) => f.environmentName },
      {
        id: 'state',
        header: 'State',
        sortValue: (f) => f.state,
        cell: (f) => (
          <Tooltip>
            <TooltipTrigger render={<span className="inline-flex" />}>
              <ToneBadge tone={flowTone[f.state]}>{f.state}</ToneBadge>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">{flowHint[f.state]}</TooltipContent>
          </Tooltip>
        ),
      },
      { id: 'trigger', header: 'Trigger', className: 'hidden lg:table-cell', cell: (f) => f.trigger },
      {
        id: 'run',
        header: 'Last run',
        sortValue: (f) => f.lastRun ?? '',
        cell: (f) => formatRelative(f.lastRun),
      },
      {
        id: 'connectors',
        header: <HeaderHint label="Connectors" hint="The services the flow connects to." />,
        className: 'hidden xl:table-cell',
        cell: (f) => <span className="text-muted-foreground">{f.connectors.join(', ')}</span>,
      },
      {
        id: 'dlp',
        header: <HeaderHint label="DLP" hint="Whether the flow's connectors comply with its environment's data policy." />,
        sortValue: (f) => (f.dlpCompliant ? 1 : 0),
        cell: (f) => <DlpBadge compliant={f.dlpCompliant} problem={f.dlpProblem} />,
      },
    ],
    [],
  )

  return (
    <PpPage
      title="My Flows"
      description="Power Automate flows you own: their state, last run, connectors and data policy compliance."
      actions={<Button variant="outline" onClick={() => navigate('pp-environments')}>My environments</Button>}
    >
      <SimulatedNotice compact />
      <LoadProblem error={error} />
      <div className="flex flex-wrap items-center gap-2">
        <ListSearch value={query} onChange={setQuery} label="Search flows" placeholder="Search flows or connectors" />
      </div>
      <Card className="py-0">
        <DataTable
          ariaLabel="My Power Automate flows"
          columns={columns}
          rows={rows}
          rowKey={(f) => f.id}
          loading={loading && !data}
          empty={query ? 'No flows match your search.' : "You don't own any flows."}
          countNoun="flows"
          initialSort={{ id: 'dlp', dir: 'asc' }}
        />
      </Card>
    </PpPage>
  )
}
