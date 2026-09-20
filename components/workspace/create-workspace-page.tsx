'use client'

import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { SectionHeader } from '@/components/shared/section-header'
import { DataSourceBanner } from '@/components/shared/data-source'
import { isApiConfigured } from '@/lib/api/client'

/**
 * The dedicated entry point to the create-workspace conversation.
 *
 * The conversation itself (`LiveCreateFlow`) already exists and is real — this
 * page exists only so "Create Workspace" in the sidebar leads somewhere real
 * rather than the "coming soon" placeholder every other nav item still shows.
 * Starting it is delegated to the caller (`AppShell`) so there is one flow
 * overlay in the tree, not one per entry point.
 */
export function CreateWorkspacePage({ onStart }: { onStart: () => void }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
      <SectionHeader
        title="Create a workspace"
        description="The same governed conversation as the AI command panel on Home, started directly."
      />
      <DataSourceBanner />

      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-muted/30 px-6 py-20 text-center">
        <span className="flex size-12 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
          <Plus className="size-5" />
        </span>
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-foreground">
            New workspace request
          </h3>
          <p className="max-w-sm text-sm text-muted-foreground">
            Answer a few questions about type, sensitivity and ownership.
            Polaris composes the governed name, runs the policy checklist live,
            and provisions through Microsoft Graph once any required approval
            clears.
          </p>
        </div>
        <Button onClick={onStart} disabled={!isApiConfigured}>
          <Plus className="mr-1.5 size-3.5" />
          Start
        </Button>
      </div>
    </div>
  )
}
