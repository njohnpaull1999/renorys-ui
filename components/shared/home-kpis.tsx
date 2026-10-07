'use client'

import { useEffect, useState } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { isApiConfigured } from '@/lib/api/client'
import { getHomeKpis, type HomeKpis as Kpis } from '@/lib/api/home'

interface Card {
  id: string
  label: string
  value: number | null
  source: string
  demo: boolean
  target: string
}

function cardsFor(k: Kpis): Card[] {
  const ppDemo = k.powerPlatformSource === 'demo'
  const ppSource = ppDemo
    ? 'Demo data — no Power Platform admin connection is configured yet.'
    : 'From the Power Platform admin connection.'
  return [
    {
      id: 'workspaces',
      label: 'My Workspaces',
      value: k.myWorkspaces,
      source: 'Workspaces where you are an owner, member or reviewer (deleted ones excluded).',
      demo: false,
      target: 'my-workspaces',
    },
    {
      id: 'teams',
      label: 'My Teams',
      value: k.myTeams,
      source:
        k.teamsSource === 'graph'
          ? k.teamsError ?? 'Microsoft Teams you belong to, read from Microsoft Graph.'
          : 'Demo count — Microsoft Graph is not configured, so Teams memberships are not read.',
      demo: k.teamsSource === 'demo',
      target: 'my-workspaces',
    },
    {
      id: 'agents',
      label: 'My Agents',
      value: k.myAgents,
      source: 'AI agents where you are the primary or secondary owner.',
      demo: false,
      target: 'ai-my-agents',
    },
    {
      id: 'ai-ready',
      label: 'AI-ready Workspaces',
      value: k.aiReadyWorkspaces,
      source: 'Your workspaces marked AI-ready (Copilot can use their content).',
      demo: false,
      target: 'my-workspaces',
    },
    { id: 'envs', label: 'Environments', value: k.environments, source: `Power Platform environments you own or requested. ${ppSource}`, demo: ppDemo, target: 'pp-environments' },
    { id: 'apps', label: 'Power Apps', value: k.apps, source: `Power Apps you own. ${ppSource}`, demo: ppDemo, target: 'pp-apps' },
    { id: 'flows', label: 'Flows', value: k.flows, source: `Power Automate flows you own. ${ppSource}`, demo: ppDemo, target: 'pp-flows' },
  ]
}

/**
 * One compact row of personal KPIs for Home. Each opens the page behind it.
 * Quiet on failure: a muted line, never invented numbers.
 */
export function HomeKpis() {
  const navigate = useShellNavigation()
  const [kpis, setKpis] = useState<Kpis | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!isApiConfigured) return
    const ctrl = new AbortController()
    getHomeKpis(ctrl.signal)
      .then(setKpis)
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true)
      })
    return () => ctrl.abort()
  }, [])

  if (!isApiConfigured) return null
  if (failed) return <p className="text-xs text-muted-foreground">Your summary figures are unavailable right now.</p>

  if (!kpis) {
    return (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7" aria-busy="true">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-14 rounded-lg" />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7" data-testid="home-kpis">
      {cardsFor(kpis).map((c) => (
        <Tooltip key={c.id}>
          <TooltipTrigger
            render={
              <button
                type="button"
                data-testid={`home-kpi-${c.id}`}
                onClick={() => navigate(c.target)}
                className="flex min-w-0 flex-col items-start gap-0.5 rounded-lg border border-border/70 bg-card px-3 py-2 text-left shadow-xs transition-colors duration-150 hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
              />
            }
          >
            <span className="flex w-full items-baseline gap-1.5">
              <span className="text-lg leading-6 font-semibold tabular-nums text-foreground">{c.value ?? '—'}</span>
              {c.demo && <span className="text-xs text-muted-foreground">demo</span>}
            </span>
            <span className="w-full truncate text-xs text-muted-foreground">{c.label}</span>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">{c.source}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  )
}
