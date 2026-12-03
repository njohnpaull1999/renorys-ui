'use client'
// Polaris Classic: the origin/master version of components/dashboard/home-dashboard.tsx, kept for the Classic theme.

import { useCallback, useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { AICommandPanel } from '@/components/classic/dashboard/ai-command-panel'
import { GovernanceOverview } from '@/components/classic/dashboard/governance-overview'
import { HomeKpis } from '@/components/shared/home-kpis'
import { PersonalHomeOr } from '@/components/shared/home/personal-home'
import { PendingActions } from '@/components/classic/dashboard/pending-actions'
import { MyWorkspacesTable } from '@/components/classic/dashboard/my-workspaces-table'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { RecentActivity } from '@/components/classic/dashboard/recent-activity'
import { CreateFlow } from '@/components/classic/workspace/create-flow'
import { DataSourceBanner } from '@/components/shared/data-source'
import { VersionFooter } from '@/components/shared/version-footer'

interface FlowState {
  key: number
  intent: string
  seed: string
}

export function HomeDashboard() {
  const [flow, setFlow] = useState<FlowState | null>(null)
  // Every section reports independently: one endpoint failing while others
  // succeed must still surface, or a partial outage looks like healthy data.
  const [errors, setErrors] = useState<Record<string, string | null>>({})
  const report = useCallback(
    (key: string) => (message: string | null) =>
      setErrors((previous) =>
        previous[key] === message ? previous : { ...previous, [key]: message },
      ),
    [],
  )
  const apiError = useMemo(
    () => Object.values(errors).find(Boolean) ?? null,
    [errors],
  )
  const reportMetrics = useMemo(() => report('metrics'), [report])
  const reportWorkspaces = useMemo(() => report('workspaces'), [report])
  const reportPending = useMemo(() => report('pending'), [report])
  const reportActivity = useMemo(() => report('activity'), [report])
  // Bumped when a flow closes so the dashboard sections remount and refetch —
  // a workspace provisioned through the conversation should appear in the
  // table without a page reload.
  const [refreshKey, setRefreshKey] = useState(0)

  const openWorkspace = useOpenWorkspace()
  const navigate = useShellNavigation()

  function start(intent: string, seed = '') {
    // Managing a workspace is a page, not a conversation.
    if (intent === 'manage') return openWorkspace(null)
    setFlow({ key: Date.now(), intent, seed })
  }

  function closeFlow() {
    setFlow(null)
    setRefreshKey((k) => k + 1)
  }

  return (
    <>
      <div className="flex-1 overflow-auto">
        <PersonalHomeOr fallback={
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-6 lg:p-8">
          <AICommandPanel onStart={start} />

          <DataSourceBanner error={apiError} />

          <GovernanceOverview
            key={`metrics-${refreshKey}`}
            onError={reportMetrics}
          />

          <HomeKpis key={`kpis-${refreshKey}`} />

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="flex flex-col gap-6 lg:col-span-2">
              <Card className="gap-0">
                <CardHeader className="border-b pb-4">
                  <CardTitle>My workspaces</CardTitle>
                  <CardDescription>
                    Workspaces you own, co-own or review across divisions.
                  </CardDescription>
                  <CardAction>
                    <Button variant="ghost" size="sm" onClick={() => navigate('my-workspaces')}>
                      View all
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent className="pt-4">
                  <MyWorkspacesTable
                    key={`workspaces-${refreshKey}`}
                    compact
                    onManage={start}
                    onError={reportWorkspaces}
                  />
                </CardContent>
              </Card>
            </div>

            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader className="border-b pb-4">
                  <CardTitle>Pending your action</CardTitle>
                  <CardDescription>
                    Approvals, reviews and violations awaiting you.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <PendingActions
                    key={`pending-${refreshKey}`}
                    onSelect={start}
                    onError={reportPending}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="border-b pb-4">
                  <CardTitle>Recent activity</CardTitle>
                  <CardDescription>
                    Governance events across your workspaces.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <RecentActivity
                    key={`activity-${refreshKey}`}
                    onError={reportActivity}
                  />
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
        } />

        <VersionFooter />
      </div>

      {flow && (
        <CreateFlow
          key={flow.key}
          intent={flow.intent}
          seedPrompt={flow.seed}
          onClose={closeFlow}
        />
      )}
    </>
  )
}
