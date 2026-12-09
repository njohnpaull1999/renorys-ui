'use client'
// Polaris Classic: the origin/master version of components/workspace/create-workspace-page.tsx, kept for the Classic theme.

import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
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
    // Compact, like the Modern page: the box is as tall as what it says, not the whole window (it used
    // to stretch to the bottom of the screen, which read as a long, empty form on a tall display).
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-6 lg:p-8">
      <SectionHeader
        title="Create a workspace"
        description="The same governed conversation as the task box on Home, started directly."
      />
      <DataSourceBanner />

      <Empty className="border border-dashed border-border bg-muted/30 py-8">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Plus />
          </EmptyMedia>
          <EmptyTitle>New workspace request</EmptyTitle>
          <EmptyDescription>
            Answer a few questions about type, sensitivity and ownership.
            RENORYS composes the governed name, runs the policy checklist live,
            and provisions through Microsoft Graph once any required approval
            clears.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={onStart} disabled={!isApiConfigured}>
            <Plus data-icon="inline-start" />
            Start
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  )
}
