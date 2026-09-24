'use client'

import { useState } from 'react'
import { Compass } from 'lucide-react'

import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/app-shell/app-sidebar'
import { TopBar } from '@/components/app-shell/top-bar'
import { navGroups } from '@/components/app-shell/nav-config'
import { MigrationsPanel } from '@/components/operations/migrations-panel'
import { isApiConfigured } from '@/lib/api/client'
import { CreateFlow } from '@/components/workspace/create-flow'
import { WorkspaceCatalogPage } from '@/components/workspace/workspace-catalog-page'
import { CreateWorkspacePage } from '@/components/workspace/create-workspace-page'
import { ManageWorkspacePage } from '@/components/workspace/manage-workspace-page'
import { TemplatesPage } from '@/components/administration/templates-page'
import { PoliciesPage } from '@/components/administration/policies-page'
import { CertificationsPage } from '@/components/governance/certifications-page'
import { RecertifyRenewPage } from '@/components/governance/recertify-renew-page'

const allItems = navGroups.flatMap((g) => g.items)

function titleFor(id: string) {
  return allItems.find((i) => i.id === id)?.label ?? 'Home'
}

interface FlowState {
  key: number
  intent: string
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [activeItem, setActiveItem] = useState('home')
  // One flow overlay for the whole shell, not one per page that can trigger
  // it — Home's AI panel, the workspace catalog's row menu, and the
  // dedicated Create Workspace page all end up calling the same `startFlow`.
  const [flow, setFlow] = useState<FlowState | null>(null)
  // Bumped whenever a flow closes so pages that list workspaces (the catalog
  // page here; Home does this itself) refetch — a workspace just created or
  // reviewed should show up without a manual refresh.
  const [refreshKey, setRefreshKey] = useState(0)

  function startFlow(intent: string) {
    // Migration has its own page rather than a conversational flow.
    if (intent === 'migrate' && isApiConfigured) {
      setActiveItem('migrations')
      return
    }
    setFlow({ key: Date.now(), intent })
  }

  function closeFlow() {
    setFlow(null)
    setRefreshKey((k) => k + 1)
  }

  let content: React.ReactNode
  if (activeItem === 'home') {
    content = children
  } else if (activeItem === 'migrations') {
    content = <MigrationsPanel />
  } else if (activeItem === 'my-workspaces') {
    content = <WorkspaceCatalogPage key={refreshKey} onManage={startFlow} />
  } else if (activeItem === 'create-workspace') {
    content = <CreateWorkspacePage onStart={() => startFlow('create')} />
  } else if (activeItem === 'manage-workspace') {
    content = <ManageWorkspacePage key={refreshKey} />
  } else if (activeItem === 'templates') {
    content = <TemplatesPage />
  } else if (activeItem === 'policies') {
    content = <PoliciesPage />
  } else if (activeItem === 'certifications') {
    content = <CertificationsPage />
  } else if (activeItem === 'recertify-renew') {
    content = <RecertifyRenewPage />
  } else {
    content = <ComingSoon label={titleFor(activeItem)} />
  }

  return (
    <SidebarProvider>
      <AppSidebar activeItem={activeItem} onNavigate={setActiveItem} />
      <SidebarInset className="bg-background">
        <TopBar title={titleFor(activeItem)} />
        {content}
      </SidebarInset>
      {flow && (
        <CreateFlow key={flow.key} intent={flow.intent} onClose={closeFlow} />
      )}
    </SidebarProvider>
  )
}

function ComingSoon({ label }: { label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-24 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
        <Compass className="size-5" />
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-foreground">{label}</h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          This workspace is part of the Polaris governance suite. In this first
          iteration, start any task from the AI command panel on Home.
        </p>
      </div>
    </div>
  )
}
