'use client'

import { useCallback, useState } from 'react'
import { MessageSquareText } from 'lucide-react'

import { ConceptIcon as I } from '@/lib/icons'
import { resolveIntent } from '@/lib/intents'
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
import {
  ActiveMigrations,
  FeatureCards,
  NeedsAttentionPanel,
  PlatformOverview,
  RecentWorkspaces,
  WelcomeBanner,
} from '@/components/dashboard/renorisx-home'
import { HomeKpis } from '@/components/shared/home-kpis'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { RecentActivity } from '@/components/dashboard/recent-activity'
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
export function HomeDashboard({ variant = 'home' }: {
  /** `workspaces`: the dashboard sections without Home's banner and feature cards. */
  variant?: 'home' | 'workspaces'
} = {}) {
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
        <HomeBody key={refreshKey} onStart={start} variant={variant} />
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
  variant,
}: {
  onStart: (intent: string, seed?: string) => void
  variant: 'home' | 'workspaces'
}) {
  const [describing, setDescribing] = useState(false)

  // Sections load independently and say so in place when their source fails;
  // the banner reports Recent activity, the one section without its own state.
  const [activityError, setActivityError] = useState<string | null>(null)

  return (
    <>
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 pt-4 pb-6 md:px-6 lg:px-8">
        {variant === 'home' ? (
          <>
            <WelcomeBanner />
            <FeatureCards />
            <DataSourceBanner error={activityError} />
            <Panel title="Recent activity" flush>
              <RecentActivity onError={setActivityError} limit={5} />
            </Panel>
          </>
        ) : (
          <>
            <PlatformOverview />

            <div className="grid items-stretch gap-4 lg:grid-cols-2 2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
              <RecentWorkspaces />
              <ActiveMigrations />
              <div className="lg:col-span-2 2xl:col-span-1">
                <NeedsAttentionPanel />
              </div>
            </div>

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

            <HomeKpis />
          </>
        )}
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
 * Project CloudAventa"), routed to the matching flow exactly as before — now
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
            Say what you need in plain language. RenOrisX opens the matching guided flow, and every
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
          placeholder="e.g. Create a Strictly Confidential GADD deal site for Project CloudAventa"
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
