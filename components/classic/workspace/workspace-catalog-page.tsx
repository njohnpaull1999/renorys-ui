'use client'
// Polaris Classic: the Classic theme's My Workspaces page. The panel is shared with Polaris Modern.

import { SectionHeader } from '@/components/shared/section-header'
import { MyWorkspacesPanel } from '@/components/shared/my-workspaces/my-workspaces-panel'

/**
 * My Workspaces — what Home's "My Workspaces" card links out to: every site
 * and Team the signed-in person owns, co-owns or can open, from the central
 * inventory. The same panel, data and counters as Polaris Modern.
 */
export function WorkspaceCatalogPage(_props: { onManage: (intent: string) => void }) {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
      <SectionHeader
        title="My workspaces"
        description="View and manage the workspaces you own or have access to."
      />
      <MyWorkspacesPanel />
    </div>
  )
}
