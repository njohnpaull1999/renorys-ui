'use client'

import { Compass, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { FlowHeader } from '@/components/workspace/chat'
import { LiveCreateFlow } from '@/components/workspace/live-create-flow'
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
  const copy = explanation[intent] ?? explanation.manage

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background animate-in fade-in duration-200">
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
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
            <Compass className="size-5" />
          </span>
          <h2 className="text-base font-semibold text-foreground">{copy.title}</h2>
          <p className="text-sm text-muted-foreground">{copy.detail}</p>
          <Button variant="outline" onClick={onClose} className="mt-2">
            Back to Home
          </Button>
        </div>
      </div>
    </div>
  )
}
