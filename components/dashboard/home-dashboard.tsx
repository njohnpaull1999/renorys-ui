'use client'

import { useState } from 'react'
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
import { AICommandPanel } from '@/components/dashboard/ai-command-panel'
import { GovernanceOverview } from '@/components/dashboard/governance-overview'
import { PendingActions } from '@/components/dashboard/pending-actions'
import { MyWorkspacesTable } from '@/components/dashboard/my-workspaces-table'
import { RecentActivity } from '@/components/dashboard/recent-activity'
import { CreateFlow } from '@/components/workspace/create-flow'

interface FlowState {
  key: number
  intent: string
  seed: string
}

export function HomeDashboard() {
  const [flow, setFlow] = useState<FlowState | null>(null)

  function start(intent: string, seed = '') {
    setFlow({ key: Date.now(), intent, seed })
  }

  return (
    <>
      <div className="flex-1 overflow-auto">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-6 lg:p-8">
          <AICommandPanel onStart={start} />

          <GovernanceOverview />

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="flex flex-col gap-6 lg:col-span-2">
              <Card className="gap-0">
                <CardHeader className="border-b pb-4">
                  <CardTitle>My workspaces</CardTitle>
                  <CardDescription>
                    Workspaces you own, co-own or review across divisions.
                  </CardDescription>
                  <CardAction>
                    <Button variant="ghost" size="sm">
                      View all
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent className="pt-4">
                  <MyWorkspacesTable onManage={start} />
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
                  <PendingActions onSelect={start} />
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
                  <RecentActivity />
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>

      {flow && (
        <CreateFlow
          key={flow.key}
          intent={flow.intent}
          seedPrompt={flow.seed}
          onClose={() => setFlow(null)}
        />
      )}
    </>
  )
}
