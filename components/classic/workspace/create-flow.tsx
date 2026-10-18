'use client'
// Polaris Classic: the origin/master version of components/workspace/create-flow.tsx, kept for the Classic theme.

import { Compass, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useCloseOnNavigate, useFlowFrameStyle } from '@/components/workspace/flow-frame'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { FlowHeader } from '@/components/classic/workspace/chat'
import { LiveCreateFlow } from '@/components/classic/workspace/live-create-flow'
import { isApiConfigured } from '@/lib/api/client'
import type { Intent } from '@/lib/intents'

/**
 * Routes an intent to the flow that can actually service it.
 *
 * Only `create` runs here. Migrate has its own page (the shell routes it
 * there when an API is configured). Manage and review previously ran a
 * scripted walkthrough over invented workspaces — it demonstrated the intended
 * interaction, but a governance tool that appears to act and does not is worse
 * than one that says it cannot yet. They now say so.
 */
export function CreateFlow({
  intent,
  seedPrompt,
  onClose,
}: {
  intent: string
  seedPrompt?: string
  onClose: () => void
}) {
  if (intent === 'create' && isApiConfigured) {
    return <LiveCreateFlow seedPrompt={seedPrompt} onClose={onClose} />
  }
  return <NotAvailableYet intent={intent as Intent} onClose={onClose} />
}

const explanation: Record<string, { title: string; detail: string }> = {
  create: {
    title: 'Create a workspace',
    detail:
      'No governance service is configured, so there is nothing to provision against. Set NEXT_PUBLIC_POLARIS_API_URL and redeploy.',
  },
  manage: {
    title: 'Manage a workspace',
    detail:
      'Membership, ownership and reclassification changes are not built yet. The service has no endpoints for them, so there is nothing this screen could honestly do.',
  },
  review: {
    title: 'Review access',
    detail:
      'Access reviews need effective access resolved through group membership. The database tables and the recursive view exist, but nothing populates them until Microsoft Graph is connected.',
  },
  migrate: {
    title: 'Migrate content',
    detail:
      'No governance service is configured, so there is nothing to run a migration against. Set NEXT_PUBLIC_POLARIS_API_URL and redeploy.',
  },
}

function NotAvailableYet({ intent, onClose }: { intent: Intent; onClose: () => void }) {
  const frame = useFlowFrameStyle()
  useCloseOnNavigate(onClose)
  const copy = explanation[intent] ?? explanation.manage

  return (
    <div style={frame} className="fixed inset-y-0 right-0 z-50 flex flex-col bg-background animate-in fade-in duration-200">
      <FlowHeader
        title={copy.title}
        subtitle="Not available yet"
        onClose={onClose}
      >
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
          <X className="size-4" />
        </Button>
      </FlowHeader>

      <div className="flex flex-1 items-center justify-center p-8">
        <Empty className="max-w-md">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Compass />
            </EmptyMedia>
            <EmptyTitle>{copy.title}</EmptyTitle>
            <EmptyDescription>{copy.detail}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={onClose}>
              Back to Home
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    </div>
  )
}
