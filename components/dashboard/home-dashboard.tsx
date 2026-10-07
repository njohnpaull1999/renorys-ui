'use client'

import { useCallback, useMemo, useState } from 'react'
import { MessageSquareText } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'
import { resolveIntent } from '@/lib/intents'
import { listMyWorkspaces } from '@/lib/api/client'
import { toWorkspace } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { useShellNavigation } from '@/components/app-shell/app-shell'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { HomeHeader } from '@/components/dashboard/home-header'
import { HomeMetrics } from '@/components/dashboard/home-metrics'
import { HomeKpis } from '@/components/shared/home-kpis'
import { NeedsAttention } from '@/components/dashboard/needs-attention'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { HomeWorkspacesTable } from '@/components/dashboard/home-workspaces-table'
import { RecentActivity } from '@/components/dashboard/recent-activity'
import { StorageOverview } from '@/components/dashboard/storage-overview'
import { CreateFlow } from '@/components/workspace/create-flow'
import { CommandBar } from '@/components/shared/command-bar'
import { DataSourceBanner } from '@/components/shared/data-source'
import { Panel } from '@/components/shared/panel'
import { VersionFooter } from '@/components/shared/version-footer'

interface FlowState {
  key: number
  intent: string
  seed: string
}

/**
 * Home: the PolarisX command centre — status, what needs attention, and the
 * user's workspaces, in that order. Every number and row comes from the
 * governance service.
 */
export function HomeDashboard() {
  const [flow, setFlow] = useState<FlowState | null>(null)
  // Bumped when a flow closes so every section remounts and refetches — a
  // workspace provisioned through the conversation appears without a reload.
  const [refreshKey, setRefreshKey] = useState(0)

  // The seed is what the flow shows as the user's first message, exactly as
  // the task buttons sent it before.
  const openWorkspace = useOpenWorkspace()
  const start = useCallback(
    (intent: string, seed = '') => {
      // Managing a workspace is a page, not a conversation.
      if (intent === 'manage') return openWorkspace(null)
      setFlow({ key: Date.now(), intent, seed })
    },
    [openWorkspace],
  )

  function closeFlow() {
    setFlow(null)
    setRefreshKey((k) => k + 1)
  }

  return (
    <>
      <div className="flex-1 overflow-auto">
        <HomeBody key={refreshKey} onStart={start} onRefresh={() => setRefreshKey((k) => k + 1)} />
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

function HomeBody({
  onStart,
  onRefresh,
}: {
  onStart: (intent: string, seed?: string) => void
  onRefresh: () => void
}) {
  const navigate = useShellNavigation()
  const [describing, setDescribing] = useState(false)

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
  const apiError = useMemo(() => Object.values(errors).find(Boolean) ?? null, [errors])
  const reportMetrics = useMemo(() => report('metrics'), [report])
  const reportWorkspaces = useMemo(() => report('workspaces'), [report])
  const reportActivity = useMemo(() => report('activity'), [report])

  // One fetch feeds both "Needs your attention" and "My workspaces".
  const { items: workspaces, loading } = useSectionData(
    listMyWorkspaces,
    toWorkspace,
    reportWorkspaces,
  )

  return (
    <>
      <HomeHeader />

      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 pt-3 pb-6 md:px-6 lg:px-8">
        <HomeMetrics onError={reportMetrics} />
        <HomeKpis />

        <CommandBar
          primary={{
            id: 'create',
            label: 'Create workspace',
            icon: I.create,
            testId: 'command-create-workspace',
            onSelect: () => onStart('create', 'Create a workspace'),
          }}
          primaryMenu={[
            { id: 'gadd', label: 'Create a GADD deal site', icon: I.template, onSelect: () => onStart('create', 'Create a GADD deal site') },
            {
              id: 'five-arrows',
              label: 'Create a Five Arrows deal site',
              icon: I.template,
              onSelect: () => onStart('create', 'Create a Five Arrows deal site'),
            },
          ]}
          secondary={[
            { id: 'manage', label: 'Manage workspace', icon: I.manage, onSelect: () => onStart('manage', 'Manage a workspace') },
            { id: 'review', label: 'Review access', icon: I.accessReview, onSelect: () => onStart('review', 'Review access') },
            { id: 'migrate', label: 'Migrate content', icon: I.migration, onSelect: () => onStart('migrate', 'Migrate content') },
          ]}
          overflow={[
            {
              id: 'describe',
              label: 'Describe a task…',
              icon: MessageSquareText,
              testId: 'command-describe-task',
              onSelect: () => setDescribing(true),
            },
          ]}
        />

        <DataSourceBanner error={apiError} />

        <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)]">
          <NeedsAttention
            workspaces={workspaces}
            loading={loading}
            onStart={onStart}
            onViewAll={() => navigate('my-workspaces')}
          />
          <StorageOverview />
        </div>

        <HomeWorkspacesTable
          workspaces={workspaces}
          loading={loading}
          onStart={onStart}
          onViewAll={() => navigate('my-workspaces')}
          onRefresh={onRefresh}
          onError={reportWorkspaces}
        />

        <Panel title="Recent activity" flush>
          <RecentActivity onError={reportActivity} limit={5} />
        </Panel>
      </div>

      <DescribeTaskDialog
        open={describing}
        onOpenChange={setDescribing}
        onStart={(intent, seed) => {
          setDescribing(false)
          onStart(intent, seed)
        }}
      />
    </>
  )
}

/**
 * Plain-language tasks ("Create a Strictly Confidential GADD deal site for
 * Project Northwind"), routed to the matching flow exactly as before — now
 * opened from "More actions" instead of occupying the page.
 */
function DescribeTaskDialog({
  open,
  onOpenChange,
  onStart,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onStart: (intent: string, seed: string) => void
}) {
  const [draft, setDraft] = useState('')

  function submit() {
    const value = draft.trim()
    if (!value) return
    setDraft('')
    onStart(resolveIntent(value), value)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Describe a task</DialogTitle>
          <DialogDescription>
            Say what you need in plain language. PolarisX opens the matching guided flow, and every
            step is checked against your governance policies.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder="e.g. Create a Strictly Confidential GADD deal site for Project Northwind"
          aria-label="Describe a task"
          className="min-h-20 text-[13px]"
          autoFocus
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!draft.trim()}>
            Start
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
