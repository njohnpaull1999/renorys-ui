'use client'
// Polaris Classic: the origin/master version of components/workspace/workspace-catalog-page.tsx, kept for the Classic theme.

import { InventoryViewLinks } from '@/components/shared/my-workspaces/inventory'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'
import { useState } from 'react'
import { ArrowRight } from 'lucide-react'

import { SectionHeader } from '@/components/shared/section-header'
import { DataSourceBanner } from '@/components/shared/data-source'
import { MyWorkspacesTable } from '@/components/classic/dashboard/my-workspaces-table'

/**
 * The full workspace catalog — what Home's "My Workspaces" card links out to.
 *
 * Same table, same data, no separate fetch logic: the condensed card on Home
 * and this full page render the identical component so there is exactly one
 * place that can disagree with itself about what a workspace's status is.
 */
export function WorkspaceCatalogPage({
  onManage,
}: {
  onManage: (intent: string) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const openWorkspace = useOpenWorkspace()

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
      <SectionHeader
        title="My workspaces"
        description="Workspaces you own, co-own or review across divisions."
        action={
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            Owner, co-owner and reviewer roles only
            <ArrowRight className="size-3.5" />
          </span>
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
