'use client'

import { LayoutGrid, Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ListPageHeader } from '@/components/shared/list-page'
import { MyWorkspacesPanel } from '@/components/shared/my-workspaces/my-workspaces-panel'
import { useShellNavigation } from '@/components/app-shell/app-shell'

/**
 * My Workspaces — what Home's "My Workspaces" card links out to: every site
 * and Team the signed-in person owns, co-owns or can open, from the central
 * inventory (one row of tabs, All Workspaces first).
 */
export function WorkspaceCatalogPage(_props: { onManage: (intent: string) => void }) {
  const navigate = useShellNavigation()

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <ListPageHeader
        icon={LayoutGrid}
        title="My Workspaces"
        description="View and manage the workspaces you own or have access to."
        actions={
          <Button size="lg" className="px-4" onClick={() => navigate('create-workspace')}>
            <Plus aria-hidden />
            Create Workspace
          </Button>
        }
      />
      <MyWorkspacesPanel />
    </div>
  )
}
