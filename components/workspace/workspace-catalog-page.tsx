'use client'

import { InventoryViewLinks } from '@/components/shared/my-workspaces/inventory'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { useState } from 'react'
import { LayoutGrid, Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { DataSourceBanner } from '@/components/shared/data-source'
import { ListPageHeader } from '@/components/shared/list-page'
import { MyWorkspacesTable } from '@/components/dashboard/my-workspaces-table'
import { useShellNavigation } from '@/components/app-shell/app-shell'

/**
 * The full workspace catalog — what Home's "My Workspaces" card links out to:
 * the workspaces the signed-in user owns, co-owns or reviews.
 */
export function WorkspaceCatalogPage({
  onManage,
}: {
  onManage: (intent: string) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const openWorkspace = useOpenWorkspace()
  const navigate = useShellNavigation()

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <ListPageHeader
        icon={LayoutGrid}
        title="My Workspaces"
        description="Workspaces you own, co-own or review across divisions."
        actions={
          <Button size="lg" className="px-4" onClick={() => navigate('create-workspace')}>
            <Plus aria-hidden />
            Create Workspace
          </Button>
        }
      />
      <InventoryViewLinks onOpen={(view) => openWorkspace(null, view)} />
      <DataSourceBanner error={error} />
      <p className="-mb-2 text-xs text-muted-foreground" data-testid="renorys-workspaces-caption">
        Workspaces managed by RENORYS. Each one you own or co-own is also counted in Sites I Own or Teams I Own.
      </p>
      <MyWorkspacesTable onManage={onManage} onError={setError} />
    </div>
  )
}
