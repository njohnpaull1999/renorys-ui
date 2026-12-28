'use client'

import { useEffect, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

import { ConceptIcon as I, StatusIcon } from '@/lib/icons'
import { setViewFilter } from '@/lib/view-filter'
import { ApiError } from '@/lib/api/client'
import type { ModuleId } from '@/lib/api/entitlements'
import { getPersonalHome, type HomeItem, type HomeSection, type PersonalHome as Home } from '@/lib/api/home'
import { useEntitlementsState } from '@/hooks/use-entitlements'
import { RENSPACE, RENSPACE_HOME, customerServiceLabel } from '@/lib/renspace'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { MetricTile } from '@/components/shared/metric-tile'
import { Panel } from '@/components/shared/panel'
import { ToneBadge, type Tone } from '@/components/shared/status'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

interface Kpi {
  key: string
  label: string
  icon: LucideIcon
  tone: Tone
  view: string
  /** Opens Manage Workspaces on this site and Team view instead of `view`. */
  inventoryView?: string
  /** The filter `view` opens on, so the list shows exactly the figure (and not a tab remembered from before). */
  filter?: string
}

interface Action {
  label: string
  icon: LucideIcon
  view: string
}

interface ModuleHome {
  title: string
  /** Where "My Licensed Services" opens the module. */
  view: string
  icon: LucideIcon
  kpis: Kpi[]
  itemsTitle: string
  actions: Action[]
}

/**
 * What each module shows on Home. Only the KPIs the server returns appear:
 * a key it leaves out (not licensed, or not authorised, such as failed jobs)
 * is not drawn at all.
 */
const MODULE_HOME: Record<ModuleId, ModuleHome> = {
  workspace: {
    title: RENSPACE.name,
    // The service's own landing page.
    view: RENSPACE_HOME,
    icon: I.workspaces,
    kpis: [
      { key: 'sitesOwned', label: 'Sites I own or manage', icon: I.workspaces, tone: 'info', view: 'my-workspaces', inventoryView: 'sites-owned' },
      { key: 'teamsOwned', label: 'Teams I own or manage', icon: I.people, tone: 'info', view: 'my-workspaces', inventoryView: 'teams-owned' },
      { key: 'accessible', label: 'Workspaces I can access', icon: I.workspaces, tone: 'neutral', view: 'my-workspaces', inventoryView: 'all' },
      { key: 'pendingApprovals', label: 'Pending approvals', icon: I.approval, tone: 'warning', view: 'approvals' },
      { key: 'myRequests', label: 'My requests', icon: I.approval, tone: 'neutral', view: 'my-requests' },
      { key: 'certificationsDue', label: 'Certifications due', icon: I.certification, tone: 'governance', view: 'certifications' },
      // Renewals due or overdue: exactly the Access Reviews "Due or overdue" filter.
      { key: 'reviewsDue', label: 'Access reviews due', icon: I.accessReview, tone: 'governance', view: 'access-reviews', filter: 'renewal' },
      { key: 'violations', label: 'Policy violations', icon: I.violation, tone: 'danger', view: 'policy-violations' },
    ],
    itemsTitle: 'My workspaces',
    actions: [
      { label: 'Create workspace', icon: I.create, view: 'create-workspace' },
      { label: 'Manage workspaces', icon: I.manage, view: 'manage-workspace' },
      { label: 'Review access', icon: I.accessReview, view: 'access-reviews' },
    ],
  },
  migration: {
    title: 'Migration',
    view: 'migration-history',
    icon: I.migration,
    kpis: [
      { key: 'myRequests', label: 'My migrations', icon: I.migration, tone: 'info', view: 'migration-history' },
      { key: 'active', label: 'Active jobs', icon: I.migration, tone: 'info', view: 'migration-history' },
      { key: 'completed', label: 'Completed', icon: StatusIcon.success, tone: 'success', view: 'migration-history' },
      { key: 'pendingApprovals', label: 'Pending approvals', icon: I.approval, tone: 'warning', view: 'approvals' },
      { key: 'failed', label: 'Failed jobs', icon: StatusIcon.danger, tone: 'danger', view: 'migration-history' },
    ],
    itemsTitle: 'Migration progress',
    actions: [
      { label: 'New migration', icon: I.create, view: 'migrations' },
      { label: 'Pre-migration assessment', icon: I.assessment, view: 'migration-assessment' },
      { label: 'Migration history', icon: I.audit, view: 'migration-history' },
    ],
  },
  archive: {
    title: 'Archive & Restore',
    view: 'archive-restore',
    icon: I.archive,
    kpis: [
      { key: 'eligible', label: 'Eligible to archive', icon: I.archive, tone: 'neutral', view: 'archive-restore' },
      { key: 'archived', label: 'Archived workspaces', icon: I.archive, tone: 'info', view: 'archive-restore' },
      { key: 'archiveRequests', label: 'Archive requests', icon: I.archive, tone: 'neutral', view: 'archive-restore' },
      { key: 'restoreRequests', label: 'Restore requests', icon: I.restore, tone: 'neutral', view: 'archive-restore' },
      { key: 'pendingApprovals', label: 'Pending approvals', icon: I.approval, tone: 'warning', view: 'approvals' },
    ],
    itemsTitle: 'Archive and restore status',
    actions: [{ label: 'Archive & Restore', icon: I.archive, view: 'archive-restore' }],
  },
  copilot: {
    title: 'Copilot Governance',
    view: 'copilot-overview',
    icon: I.ai,
    kpis: [
      { key: 'reviewsDue', label: 'Reviews due', icon: I.accessReview, tone: 'governance', view: 'copilot-access' },
      { key: 'oversharedItems', label: 'Overshared content', icon: I.sensitivity, tone: 'warning', view: 'copilot-access' },
      { key: 'violations', label: 'Policy violations', icon: I.violation, tone: 'danger', view: 'copilot-violations' },
    ],
    itemsTitle: 'Copilot findings',
    actions: [{ label: 'Copilot overview', icon: I.ai, view: 'copilot-overview' }],
  },
  agents: {
    title: 'Agent Governance',
    view: 'ai-my-agents',
    icon: I.agent,
    kpis: [
      { key: 'myAgents', label: 'My agents', icon: I.agent, tone: 'info', view: 'ai-my-agents' },
      { key: 'pendingApprovals', label: 'Pending approvals', icon: I.approval, tone: 'warning', view: 'foundry-approvals' },
      { key: 'recertificationsDue', label: 'Recertifications due', icon: I.recertify, tone: 'governance', view: 'agent-recertification' },
      { key: 'violations', label: 'Policy violations', icon: I.violation, tone: 'danger', view: 'agent-findings' },
    ],
    itemsTitle: 'My agents',
    actions: [
      { label: 'Create agent', icon: I.createAgent, view: 'ai-create-agent' },
      { label: 'My agents', icon: I.agent, view: 'ai-my-agents' },
    ],
  },
  environments: {
    title: 'Environment Governance',
    view: 'pp-environments',
    icon: I.powerPlatform,
    kpis: [
      { key: 'myEnvironments', label: 'My environments', icon: I.environment, tone: 'info', view: 'pp-environments' },
      { key: 'apps', label: 'My apps', icon: I.app, tone: 'neutral', view: 'pp-apps' },
      { key: 'flows', label: 'My flows', icon: I.flow, tone: 'neutral', view: 'pp-flows' },
      { key: 'reviewsDue', label: 'Reviews due', icon: I.accessReview, tone: 'governance', view: 'pp-access-reviews' },
      { key: 'violations', label: 'Policy violations', icon: I.violation, tone: 'danger', view: 'pp-policy-violations' },
    ],
    itemsTitle: 'My environments',
    actions: [
      { label: 'Create environment', icon: I.create, view: 'pp-create-environment' },
      { label: 'My environments', icon: I.environment, view: 'pp-environments' },
    ],
  },
}

const TONES: ReadonlySet<string> = new Set(['success', 'warning', 'danger', 'info', 'governance', 'neutral'])
const asTone = (t: string): Tone => (TONES.has(t) ? (t as Tone) : 'neutral')

/**
 * Home for a person whose modules are enforced: only what their licensed
 * services hold, built by the server in one call, so the browser never asks
 * an unlicensed module's API for anything. Platform administrators, and
 * everyone while entitlements aren't enforced, keep the full command centre
 * (`fallback`). Nothing is drawn until entitlements are known, so the full
 * Home never starts its module calls for someone who isn't entitled to them.
 */
export function PersonalHomeOr({ fallback, banner }: { fallback: ReactNode; banner?: ReactNode }) {
  const { value: e, loaded } = useEntitlementsState()
  if (!loaded) {
    return (
      <div className="mx-auto w-full max-w-[1600px] px-4 pt-4 md:px-6 lg:px-8">
        <HomeSkeleton />
      </div>
    )
  }
  // Everyone but a platform administrator gets their own Home, enforced or not: the
  // tenant Home's figures (`/dashboard/metrics`) are an administrator's view (Section 10.1).
  const personal = !!e && !e.platformAdmin
  if (!personal) return <>{fallback}</>
  return <PersonalHome banner={banner} />
}

function PersonalHome({ banner }: { banner?: ReactNode }) {
  const [home, setHome] = useState<Home | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    getPersonalHome(controller.signal)
      .then(setHome)
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(err instanceof ApiError ? err.message : 'Home could not be loaded.')
      })
    return () => controller.abort()
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 pt-4 pb-6 md:px-6 lg:px-8" data-testid="personal-home">
      {banner}
      {error && <p className="rounded-lg border border-destructive/40 px-4 py-3 text-sm text-destructive" role="alert">{error}</p>}
      {!home && !error && <HomeSkeleton />}
      {home && (
        <>
          <LicensedServices home={home} />
          {home.approvals.length > 0 && <ApprovalsPanel items={home.approvals} />}
          {home.sections.map((s) => <ModuleSection key={s.module} section={s} />)}
        </>
      )}
    </div>
  )
}

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy>
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  )
}

/** "My Licensed Services": compact, one chip per module, each opening it. */
function LicensedServices({ home }: { home: Home }) {
  const navigate = useShellNavigation()
  return (
    <Panel title="My licensed services" testId="licensed-services">
      <div className="flex flex-wrap gap-2">
        {home.services.map((s) => {
          const m = MODULE_HOME[s.id]
          const Icon = m.icon
          return (
            <Button key={s.id} variant="outline" size="sm" onClick={() => navigate(m.view)} data-testid={`service-${s.id}`}>
              <Icon />
              {customerServiceLabel(s.id, s.label)}
              {s.role === 'administrator' && <ToneBadge tone="info" className="ml-1">Administrator</ToneBadge>}
            </Button>
          )
        })}
      </div>
    </Panel>
  )
}

function ModuleSection({ section }: { section: HomeSection }) {
  const navigate = useShellNavigation()
  const openWorkspace = useOpenWorkspace()
  const m = MODULE_HOME[section.module]
  const kpis = m.kpis.filter((k) => k.key in section.kpis)
  return (
    <Panel
      title={m.title}
      description={section.note ?? undefined}
      testId={`home-section-${section.module}`}
      action={m.actions.map((a) => (
        <Button key={a.view} variant="ghost" size="sm" onClick={() => navigate(a.view)}>
          <a.icon />
          {a.label}
        </Button>
      ))}
    >
      {kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4 min-[1800px]:grid-cols-6">
          {kpis.map((k) => (
            <MetricTile
              key={k.key}
              icon={k.icon}
              tone={k.tone}
              label={k.label}
              value={section.kpis[k.key] ?? null}
              onSelect={() => {
                if (k.inventoryView) return openWorkspace(null, k.inventoryView)
                if (k.filter) setViewFilter(k.view, k.filter)
                navigate(k.view)
              }}
              testId={`kpi-${section.module}-${k.key}`}
            />
          ))}
        </div>
      )}
      {section.items.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1 text-sm font-medium text-muted-foreground">{m.itemsTitle}</h3>
          <ItemList items={section.items} />
        </div>
      )}
    </Panel>
  )
}

function ApprovalsPanel({ items }: { items: HomeItem[] }) {
  return (
    <Panel title="My approvals" description="Requests waiting for your decision." flush testId="home-approvals">
      <ItemList items={items} />
    </Panel>
  )
}

function ItemList({ items }: { items: HomeItem[] }) {
  const navigate = useShellNavigation()
  const openWorkspace = useOpenWorkspace()
  return (
    <ul className="divide-y divide-border/60">
      {items.map((it) => (
        <li key={it.id}>
          <button
            type="button"
            className="flex w-full items-center gap-3 px-1 py-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() => (it.workspaceId ? openWorkspace(it.workspaceId) : navigate(it.view))}
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium text-foreground">{it.title}</span>
              {it.subtitle && <span className="truncate text-xs text-muted-foreground">{it.subtitle}</span>}
            </span>
            {it.progress != null && (
              <span className="hidden w-28 items-center gap-2 sm:flex" aria-label={`${it.progress}% done`}>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, it.progress))}%` }} />
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">{it.progress}%</span>
              </span>
            )}
            {it.status && <ToneBadge tone={asTone(it.tone)}>{it.status}</ToneBadge>}
          </button>
        </li>
      ))}
    </ul>
  )
}
