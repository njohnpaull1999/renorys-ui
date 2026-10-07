'use client'

import type { ReactNode } from 'react'
import { ArrowRight, ChevronRight, MoreHorizontal, ShieldAlert, ShieldCheck, Users, BadgeCheck, ClipboardCheck, KeyRound } from 'lucide-react'

import { cn } from '@/lib/utils'
import { useApi } from '@/hooks/use-api'
import { useCurrentUser } from '@/hooks/use-current-user'
import { getMetrics, listMigrations, listMyWorkspaces, listPermissionScans, listWorkspaces } from '@/lib/api/client'
import type { ApiWorkspace, MigrationJob, MigrationStatus } from '@/lib/api/types'
import { listAgents } from '@/lib/api/agents'
import { getAccessReviews, getApprovals, getViolations } from '@/lib/api/governance'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { WorkspaceTypeChip, WorkspaceTypeMark } from '@/components/shared/product-marks'
import {
  AgentIcon,
  AzureStorageIcon,
  CopilotIcon,
  MigrationIcon,
  OneDriveIcon,
  PowerPlatformIcon,
  SharePointIcon,
  TeamsIcon,
} from '@/components/shared/m365-icons'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/* ------------------------------------------------------------------ banner */

/** "Welcome to RenOrisX" with the Microsoft 365 products it governs. */
export function WelcomeBanner() {
  const { user } = useCurrentUser()
  const first = user?.displayName?.split(/\s+/)[0]
  return (
    <section
      aria-label="Welcome"
      className="relative overflow-hidden rounded-xl border border-brand/15 bg-gradient-to-r from-card via-brand-muted/60 to-brand-muted px-6 py-6 shadow-xs md:px-8"
    >
      <div className="relative z-10 max-w-2xl">
        <h1 className="text-[28px] leading-9 font-bold tracking-tight text-foreground md:text-[32px]">
          Welcome to <span className="text-primary">RenOrisX</span>
          {first ? <span className="sr-only">, {first}</span> : null}
        </h1>
        <p className="mt-1 text-[15px] font-medium text-foreground/80">Microsoft 365 Governance &amp; Data Platform</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Govern workspaces, automate operations and protect your Microsoft 365 environment.
        </p>
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-4 hidden items-center gap-3 md:flex lg:right-8 lg:gap-5">
        <span className="inline-flex size-12 drop-shadow-sm lg:size-14"><SharePointIcon className="size-full" /></span>
        <span className="inline-flex size-12 -translate-y-3 drop-shadow-sm lg:size-14"><TeamsIcon className="size-full" /></span>
        <span className="inline-flex size-12 translate-y-2 drop-shadow-sm lg:size-14"><CopilotIcon className="size-full" /></span>
        <span className="inline-flex size-12 -translate-y-2 drop-shadow-sm lg:size-14"><PowerPlatformIcon className="size-full" /></span>
        <span className="inline-flex size-12 translate-y-3 drop-shadow-sm lg:size-14"><OneDriveIcon className="size-full" /></span>
      </div>
    </section>
  )
}

/* ----------------------------------------------------------- feature cards */

type Availability = 'Available' | 'Preview' | 'Planned'

const AVAILABILITY_TONE: Record<Availability, string> = {
  Available: 'bg-success-muted text-success ring-success/20',
  Preview: 'bg-governance-muted text-governance ring-governance/20',
  Planned: 'bg-muted text-muted-foreground ring-border',
}

interface Feature {
  id: string
  title: string
  description: string
  icon: ReactNode
  availability: Availability
  /** Why it isn't fully available, for the tooltip. */
  note?: string
  /** View to open; none for a planned feature. */
  view?: string
}

const FEATURES: Feature[] = [
  {
    id: 'workspaces',
    title: 'Workspace Governance',
    description: 'Create, manage and govern SharePoint and Teams workspaces.',
    icon: (
      <span className="relative inline-flex size-12">
        <span className="size-10">
          <SharePointIcon className="size-full" />
        </span>
        <span className="absolute -right-1 bottom-0 size-7">
          <TeamsIcon className="size-full" />
        </span>
      </span>
    ),
    availability: 'Available',
    view: 'my-workspaces',
  },
  {
    id: 'migrations',
    title: 'Migrations',
    description: 'File share and SharePoint Online migrations, with pre-migration assessment.',
    icon: <span className="inline-flex size-11"><MigrationIcon className="size-full" /></span>,
    availability: 'Available',
    view: 'migrations',
  },
  {
    id: 'archive',
    title: 'Archive & Restore',
    description: 'Archive inactive Microsoft 365 content and restore it when required.',
    icon: <span className="inline-flex size-11"><AzureStorageIcon className="size-full" /></span>,
    availability: 'Available',
    view: 'archive-restore',
  },
  {
    id: 'power-platform',
    title: 'Power Platform Governance',
    description: 'Request environments and review your apps and flows against DLP policy.',
    icon: <span className="inline-flex size-11"><PowerPlatformIcon className="size-full" /></span>,
    availability: 'Preview',
    note: 'The Power Platform admin connection is not configured yet: environments, apps and flows are demo data and environment creation is simulated.',
    view: 'pp-overview',
  },
  {
    id: 'copilot',
    title: 'Copilot Governance',
    description: 'Govern Copilot access, notebooks and AI content with compliance controls.',
    icon: <span className="inline-flex size-11"><CopilotIcon className="size-full" /></span>,
    availability: 'Planned',
    note: 'Not built yet.',
  },
  {
    id: 'agents',
    title: 'AI Agent Governance',
    description: 'Create, review and manage AI agents with ownership, audience and data controls.',
    icon: <span className="inline-flex size-11"><AgentIcon className="size-full" /></span>,
    availability: 'Preview',
    note: 'Agents are RenOrisX-managed records; Copilot Studio publishing is simulated until it is connected.',
    view: 'ai-manage-agents',
  },
]

export function FeatureCards() {
  const navigate = useShellNavigation()
  return (
    <section aria-label="Platform capabilities" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
      {FEATURES.map((f) => {
        const enabled = Boolean(f.view)
        const body = (
          <>
            <div className="flex h-12 items-center">{f.icon}</div>
            <h3 className="mt-3 text-[15px] leading-5 font-semibold text-foreground">{f.title}</h3>
            <p className="mt-1.5 line-clamp-3 flex-1 text-[13px] leading-5 text-muted-foreground">{f.description}</p>
            <div className="mt-3 flex items-center justify-between">
              <span
                title={f.note}
                className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium ring-1 ring-inset', AVAILABILITY_TONE[f.availability])}
              >
                {f.availability}
              </span>
              {enabled && (
                <ArrowRight aria-hidden className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              )}
            </div>
          </>
        )
        const card =
          'group flex min-h-48 flex-col rounded-xl border border-border/70 bg-card p-4 text-left shadow-xs transition-all duration-200'
        return enabled ? (
          <button
            key={f.id}
            type="button"
            onClick={() => navigate(f.view!)}
            title={f.note ?? `Open ${f.title}`}
            data-testid={`feature-${f.id}`}
            className={cn(card, 'hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none')}
          >
            {body}
          </button>
        ) : (
          <div key={f.id} title={f.note} data-testid={`feature-${f.id}`} className={cn(card, 'opacity-90')}>
            {body}
          </div>
        )
      })}
    </section>
  )
}

/* -------------------------------------------------------- platform overview */

function OverviewStat({
  icon,
  value,
  label,
  sub,
  subTone,
  loading,
}: {
  icon: ReactNode
  value: string | null
  label: string
  sub?: string | null
  subTone?: 'danger' | 'muted'
  loading: boolean
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 px-4 py-3">
      <span className="shrink-0">{icon}</span>
      <div className="min-w-0">
        {loading ? (
          <Skeleton className="h-6 w-12" />
        ) : (
          <p className="text-xl leading-7 font-semibold text-foreground tabular-nums">{value ?? '—'}</p>
        )}
        <p className="truncate text-[13px] text-muted-foreground">{label}</p>
        {!loading && sub && (
          <p className={cn('truncate text-xs', subTone === 'danger' ? 'text-destructive' : 'text-muted-foreground')}>{sub}</p>
        )}
      </div>
    </div>
  )
}

/** A product mark at overview size (marks are not interface icons). */
function MarkBox({ children }: { children: ReactNode }) {
  return <span className="inline-flex size-9">{children}</span>
}

/** An interface icon in the same slot as a product mark, for figures without one. */
function StatTile({ tone, children }: { tone: 'success' | 'brand'; children: ReactNode }) {
  return (
    <span className={cn('inline-flex size-9 items-center justify-center', tone === 'success' ? 'text-success' : 'text-primary')}>
      {children}
    </span>
  )
}

/** Platform-wide figures, each from the governance service; "Not reported" where none exists yet. */
export function PlatformOverview() {
  const workspaces = useApi(listWorkspaces)
  const violations = useApi(getViolations)
  const agents = useApi((signal) => listAgents(false, signal))
  const migrations = useApi((signal) => listMigrations(undefined, signal))

  const violatingWorkspaces = violations.data ? new Set(violations.data.map((v) => v.workspaceId)).size : null
  const activeAgents = agents.data?.filter((a) => a.status === 'Active') ?? null
  const atRisk = agents.data?.filter((a) => a.status === 'Review Required').length ?? 0
  const demoAgents = activeAgents?.every((a) => a.demo) && (activeAgents?.length ?? 0) > 0
  const running = migrations.data?.filter((m) => !m.isTerminal).length ?? null

  return (
    <section aria-label="Platform overview" className="rounded-xl border border-border/70 bg-card shadow-xs">
      <h2 className="px-4 pt-3 text-base font-semibold text-foreground">Platform overview</h2>
      <div className="grid grid-cols-1 divide-border/70 sm:grid-cols-2 lg:grid-cols-5 lg:divide-x">
        <OverviewStat
          loading={workspaces.loading}
          icon={<StatTile tone="success"><Users className="size-5" aria-hidden /></StatTile>}
          value={workspaces.data ? String(workspaces.data.length) : null}
          label="Managed workspaces"
        />
        <OverviewStat
          loading={violations.loading}
          icon={<StatTile tone="brand"><ShieldAlert className="size-5" aria-hidden /></StatTile>}
          value={violatingWorkspaces != null ? String(violatingWorkspaces) : null}
          label="Workspaces with violations"
          sub={violations.data ? `${violations.data.length} failing rule${violations.data.length === 1 ? '' : 's'}` : null}
          subTone={violations.data?.length ? 'danger' : 'muted'}
        />
        <OverviewStat
          loading={agents.loading}
          icon={<MarkBox><AgentIcon className="size-full" /></MarkBox>}
          value={activeAgents ? String(activeAgents.length) : null}
          label={demoAgents ? 'Active agents · demo' : 'Active agents'}
          sub={atRisk ? `${atRisk} need review` : null}
          subTone="danger"
        />
        <OverviewStat
          loading={migrations.loading}
          icon={<MarkBox><MigrationIcon className="size-full" /></MarkBox>}
          value={running != null ? String(running) : null}
          label="Active migrations"
          sub={migrations.data ? `${migrations.data.length} in history` : null}
        />
        <OverviewStat
          loading={false}
          icon={<MarkBox><AzureStorageIcon className="size-full" /></MarkBox>}
          value={null}
          label="Archived data"
          sub="Not reported yet"
        />
      </div>
    </section>
  )
}

/* ------------------------------------------------------------- lists */

function ListPanel({
  title,
  onViewAll,
  children,
  testId,
}: {
  title: string
  onViewAll?: () => void
  children: ReactNode
  testId?: string
}) {
  return (
    <section aria-label={title} data-testid={testId} className="flex min-w-0 flex-col rounded-xl border border-border/70 bg-card shadow-xs">
      <header className="flex items-center justify-between px-4 pt-3 pb-2">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {onViewAll && (
          <Button variant="link" size="sm" className="h-auto px-0" onClick={onViewAll}>
            View all
          </Button>
        )}
      </header>
      <div className="flex-1 px-4 pb-3">{children}</div>
    </section>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>
}

function Rows({ loading, count }: { loading: boolean; count: number }) {
  if (!loading) return null
  return (
    <div className="flex flex-col gap-2 py-1">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-7 w-full" />
      ))}
    </div>
  )
}

function ago(iso: string | null | undefined): string {
  if (!iso) return '—'
  const ms = Date.now() - new Date(iso).getTime()
  const min = Math.round(ms / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** The signed-in user's workspaces, most recently active first. */
export function RecentWorkspaces() {
  const navigate = useShellNavigation()
  const openWorkspace = useOpenWorkspace()
  const { data, loading, error } = useApi(listMyWorkspaces)
  const rows = [...(data ?? [])]
    .sort((a: ApiWorkspace, b: ApiWorkspace) =>
      (b.lastActivityAt ?? b.createdAt).localeCompare(a.lastActivityAt ?? a.createdAt),
    )
    .slice(0, 5)
  return (
    <ListPanel title="Recent workspaces" onViewAll={() => navigate('my-workspaces')} testId="home-recent-workspaces">
      <Rows loading={loading} count={5} />
      {!loading && error && <Empty>Workspaces couldn&apos;t be loaded.</Empty>}
      {!loading && !error && rows.length === 0 && <Empty>You don&apos;t own or belong to a workspace yet.</Empty>}
      {!loading && rows.length > 0 && (
        <table className="w-full table-fixed text-[13px]">
          <colgroup>
            <col />
            <col className="w-28" />
            <col className="hidden w-28 sm:table-column" />
            <col className="w-9" />
          </colgroup>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="pb-1.5 font-medium">Name</th>
              <th className="pb-1.5 font-medium">Type</th>
              <th className="hidden pb-1.5 font-medium sm:table-cell">Last activity</th>
              <th className="pb-1.5" />
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.id} className="border-t border-border/60">
                <td className="py-1.5 pr-2">
                  <button
                    type="button"
                    onClick={() => openWorkspace(w.id)}
                    className="flex w-full min-w-0 items-center gap-2 text-left font-medium text-foreground hover:text-primary"
                    title={`Manage ${w.displayName}`}
                  >
                    <WorkspaceTypeMark type={w.type} className="size-5 shrink-0" />
                    <span className="truncate">{w.displayName}</span>
                  </button>
                </td>
                <td className="py-1.5 pr-2">
                  <WorkspaceTypeChip type={w.type} size="sm" />
                </td>
                <td
                  className="hidden py-1.5 whitespace-nowrap text-muted-foreground sm:table-cell"
                  title={w.lastActivityAt ? 'Last activity in Microsoft 365' : 'No activity read yet: shows when it was created'}
                >
                  {ago(w.lastActivityAt ?? w.createdAt)}
                </td>
                <td className="py-1.5 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${w.displayName}`} />}
                    >
                      <MoreHorizontal />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => openWorkspace(w.id)}>Manage workspace</DropdownMenuItem>
                      {w.siteUrl && (
                        <DropdownMenuItem onClick={() => window.open(w.siteUrl!, '_blank', 'noopener')}>
                          Open site
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ListPanel>
  )
}

const MIGRATION_TONE: Partial<Record<MigrationStatus, Tone>> = {
  Succeeded: 'success',
  PartiallySucceeded: 'warning',
  Failed: 'danger',
  PolicyBlocked: 'danger',
  Cancelled: 'neutral',
  AwaitingApproval: 'governance',
}

const MIGRATION_LABEL: Partial<Record<MigrationStatus, string>> = {
  PartiallySucceeded: 'Partly succeeded',
  AwaitingApproval: 'Awaiting approval',
  PolicyBlocked: 'Policy blocked',
}

function place(kind: MigrationJob['sourceKind']) {
  return kind === 'azureFiles' ? 'File Share' : 'SPO'
}

/** The latest migrations, running ones first. */
export function ActiveMigrations() {
  const navigate = useShellNavigation()
  const { data, loading, error } = useApi((signal) => listMigrations(undefined, signal))
  const rows = [...(data ?? [])]
    .sort((a, b) => Number(a.isTerminal) - Number(b.isTerminal) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5)
  return (
    <ListPanel title="Active migrations" onViewAll={() => navigate('migration-history')} testId="home-active-migrations">
      <Rows loading={loading} count={5} />
      {!loading && error && <Empty>Migrations couldn&apos;t be loaded.</Empty>}
      {!loading && !error && rows.length === 0 && <Empty>No migrations yet.</Empty>}
      {!loading && rows.length > 0 && (
        <table className="w-full table-fixed text-[13px]">
          <colgroup>
            <col />
            <col className="w-32" />
            <col className="w-36" />
          </colgroup>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="pb-1.5 font-medium">Name</th>
              <th className="pb-1.5 font-medium">Source → Target</th>
              <th className="pb-1.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const tone: Tone = MIGRATION_TONE[m.status] ?? (m.isTerminal ? 'neutral' : 'info')
              return (
                <tr key={m.id} className="border-t border-border/60">
                  <td className="py-1.5 pr-2">
                    <button
                      type="button"
                      onClick={() => navigate('migration-history')}
                      className="block w-full truncate text-left font-medium text-foreground hover:text-primary"
                      title={m.displayName}
                    >
                      {m.displayName}
                    </button>
                  </td>
                  <td className="py-1.5 pr-2 whitespace-nowrap text-muted-foreground">
                    {place(m.sourceKind)} → {place(m.destinationKind)}
                  </td>
                  <td className="py-1.5">
                    <ToneBadge tone={tone}>{MIGRATION_LABEL[m.status] ?? m.status}</ToneBadge>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </ListPanel>
  )
}

/** What needs someone's attention, each count from its governance source. */
export function NeedsAttentionPanel() {
  const navigate = useShellNavigation()
  const violations = useApi(getViolations)
  const scans = useApi(listPermissionScans)
  const reviews = useApi(getAccessReviews)
  const approvals = useApi(getApprovals)
  const metrics = useApi(getMetrics)

  const items: { id: string; icon: ReactNode; count: number | null; label: string; view: string; loading: boolean; tone: string }[] = [
    {
      id: 'violations',
      icon: <ShieldAlert className="size-5 text-destructive" aria-hidden />,
      count: violations.data?.length ?? null,
      // Failing rules (the sidebar badge counts workspaces in Policy Violation status).
      label: 'Failing policy rules',
      view: 'policy-violations',
      loading: violations.loading,
      tone: 'text-destructive',
    },
    {
      id: 'unique',
      icon: <KeyRound className="size-5 text-warning" aria-hidden />,
      count: scans.data ? scans.data.filter((s) => s.uniqueCount > 0).length : null,
      label: 'Workspaces with unique permissions',
      view: 'access-reviews',
      loading: scans.loading,
      tone: 'text-warning',
    },
    {
      id: 'reviews',
      icon: <ShieldCheck className="size-5 text-primary" aria-hidden />,
      count: reviews.data ? reviews.data.filter((r) => r.state === 'Due' && r.canReview).length : null,
      label: 'Access reviews pending',
      view: 'access-reviews',
      loading: reviews.loading,
      tone: 'text-primary',
    },
    {
      id: 'certifications',
      icon: <BadgeCheck className="size-5 text-governance" aria-hidden />,
      count: metrics.data?.find((m) => m.id === 'm-cert')?.value ?? null,
      label: 'Certifications due',
      view: 'certifications',
      loading: metrics.loading,
      tone: 'text-governance',
    },
    {
      id: 'approvals',
      icon: <ClipboardCheck className="size-5 text-primary" aria-hidden />,
      count: approvals.data?.pending.length ?? null,
      label: 'Approvals pending',
      view: 'approvals',
      loading: approvals.loading,
      tone: 'text-primary',
    },
  ]

  return (
    <ListPanel title="Needs attention" onViewAll={() => navigate('policy-violations')} testId="home-needs-attention">
      <ul className="flex flex-col">
        {items.map((i) => (
          <li key={i.id} className="border-t border-border/60 first:border-t-0">
            <button
              type="button"
              onClick={() => navigate(i.view)}
              className="flex w-full items-center gap-3 py-2 text-left text-[13px] hover:text-primary"
            >
              {i.icon}
              {i.loading ? (
                <Skeleton className="h-5 w-6" />
              ) : (
                <span className={cn('w-7 text-base font-semibold tabular-nums', i.count ? i.tone : 'text-muted-foreground')}>
                  {i.count ?? '—'}
                </span>
              )}
              <span className="flex-1 truncate text-foreground">{i.label}</span>
              <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
    </ListPanel>
  )
}
