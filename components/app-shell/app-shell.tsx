'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { holdLeave } from '@/lib/unsaved-guard'
import { Compass } from 'lucide-react'

import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { announceNavigation } from '@/components/workspace/flow-frame'
import { setCurrentView } from '@/lib/auth/kept-place'
import { linkedItem } from '@/lib/deep-link'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { AppSidebar } from '@/components/app-shell/app-sidebar'
import { TopBar } from '@/components/app-shell/top-bar'
import { allNavPages, sectionLabelOf } from '@/components/app-shell/nav-config'
import { renderSharedView } from '@/components/shared/views'
import { navPageOf } from '@/lib/renspace'
import { EntitlementGate } from '@/components/shared/entitlement-gate'
import { useServiceScope } from '@/hooks/use-service-scope'
import { NewMigrationPage } from '@/components/operations/new-migration-page'
import { MigrationHistoryPage } from '@/components/operations/migration-history-page'
import { ArchiveRestorePage } from '@/components/operations/archive-restore-page'
import { isApiConfigured } from '@/lib/api/client'
import { CreateFlow } from '@/components/workspace/create-flow'
import { WorkspaceCatalogPage } from '@/components/workspace/workspace-catalog-page'
import { CreateWorkspacePage } from '@/components/workspace/create-workspace-page'
import { ManageWorkspacePage } from '@/components/workspace/manage-workspace-page'
import { TemplatesPage } from '@/components/administration/templates-page'
import { PoliciesPage } from '@/components/administration/policies-page'
import { CertificationsPage } from '@/components/shared/governance/certifications-page'
import { OpenWorkspaceProvider, type ManageOptions, type ManageTarget } from '@/components/shared/workspace-navigation'

/**
 * Lets a page open another page of the shell (Home's "View all", a metric
 * that has a page behind it). A no-op outside the shell.
 */
const ShellNavigation = createContext<(id: string) => void>(() => undefined)
export const useShellNavigation = () => useContext(ShellNavigation)
/** For the Classic shell, so pages in either theme can open another page. */
export const ShellNavigationProvider = ShellNavigation.Provider

function titleFor(id: string) {
  return allNavPages.find((i) => i.id === id)?.label ?? 'Home'
}

interface FlowState {
  key: number
  intent: string
  /** Create only: a workspace type already chosen on the Create Workspace page. */
  initialType?: string
}

export function AppShell({
  children,
  initialView,
}: {
  children: React.ReactNode
  /** Opens on this view (a deep link from RenOrisX Home); Home when absent. */
  initialView?: string
}) {
  const [activeItem, setActiveItem] = useState(initialView ?? 'home')
  // The page to come back to after a full-page sign-in (lib/auth/kept-place.ts).
  useEffect(() => setCurrentView(activeItem), [activeItem])
  // RenSpace pages carry RenSpace's colours; every other page keeps the platform's.
  useServiceScope(activeItem)
  // One flow overlay for the whole shell, not one per page that can trigger
  // it — Home's AI panel, the workspace catalog's row menu, and the
  // dedicated Create Workspace page all end up calling the same `startFlow`.
  const [flow, setFlow] = useState<FlowState | null>(null)
  // Bumped whenever a flow closes so pages that list workspaces (the catalog
  // page here; Home does this itself) refetch — a workspace just created or
  // reviewed should show up without a manual refresh.
  const [refreshKey, setRefreshKey] = useState(0)
  // The migration just started from New migration, marked on Migration
  // history until the user navigates elsewhere.
  const [startedMigrationId, setStartedMigrationId] = useState<string | null>(null)
  // Which workspace Manage Workspace opens on: set by `openWorkspace`, cleared
  // when the page is reached from the sidebar.
  const [manageTarget, setManageTarget] = useState<ManageTarget>(() => ({ workspaceId: linkedItem('manage-workspace'), key: 0 }))

  function navigate(id: string) {
    // Settings with a draft open asks Stay or Discard and leave first.
    if (holdLeave(() => navigate(id))) return
    announceNavigation()
    setStartedMigrationId(null)
    if (id === 'manage-workspace') setManageTarget((t) => ({ workspaceId: null, key: t.key + 1 }))
    setActiveItem(id)
  }

  function openWorkspace(workspaceId?: string | null, view?: string | null, options?: ManageOptions) {
    if (holdLeave(() => openWorkspace(workspaceId, view, options))) return
    announceNavigation()
    setStartedMigrationId(null)
    setManageTarget((t) => ({ workspaceId: workspaceId ?? null, view: view ?? null, ...options, key: t.key + 1 }))
    setActiveItem('manage-workspace')
  }

  function startFlow(intent: string, initialType?: string) {
    // Migration has its own page rather than a conversational flow.
    if (intent === 'migrate' && isApiConfigured) {
      setActiveItem('migrations')
      return
    }
    // So has managing a workspace: the assistant has nothing for it.
    if (intent === 'manage') {
      openWorkspace(null)
      return
    }
    setFlow({ key: Date.now(), intent, initialType })
  }

  function closeFlow() {
    setFlow(null)
    setRefreshKey((k) => k + 1)
  }

  let content: React.ReactNode
  if (activeItem === 'home') {
    content = children
  } else if (activeItem === 'migrations') {
    content = (
      <NewMigrationPage
        onBack={() => navigate('home')}
        onStarted={(job) => {
          setStartedMigrationId(job.id)
          setActiveItem('migration-history')
        }}
      />
    )
  } else if (activeItem === 'migration-history') {
    content = (
      <MigrationHistoryPage
        highlightId={startedMigrationId}
        onNewMigration={() => navigate('migrations')}
      />
    )
  } else if (activeItem === 'archive-restore') {
    // A restore is a file-share migration, so its progress is on Migration
    // history like any other.
    content = (
      <ArchiveRestorePage
        onStarted={(job) => {
          setStartedMigrationId(job.id)
          setActiveItem('migration-history')
        }}
      />
    )
  } else if (activeItem === 'my-workspaces') {
    content = <WorkspaceCatalogPage key={refreshKey} onManage={startFlow} />
  } else if (activeItem === 'create-workspace') {
    content = (
      <CreateWorkspacePage
        onStart={(type) => startFlow('create', type)}
        onBack={() => navigate('home')}
      />
    )
  } else if (activeItem === 'manage-workspace') {
    content = (
      <ManageWorkspacePage
        key={`${refreshKey}:${manageTarget.key}`}
        initialWorkspaceId={manageTarget.workspaceId}
        initialView={manageTarget.view}
        initialTab={manageTarget.tab}
        initialAction={manageTarget.action}
        returnTo={manageTarget.returnTo}
        reviewScope={manageTarget.reviewScope}
      />
    )
  } else if (activeItem === 'templates') {
    content = <TemplatesPage />
  } else if (activeItem === 'policies') {
    content = <PoliciesPage />
  } else if (activeItem === 'certifications' || activeItem === 'recertify-renew') {
    // Recertify & Renew was a preview; certification is now one live page.
    content = <CertificationsPage />
  } else {
    // Pages shared by both themes (AI & Agents, Power Platform, assessment, taxonomy…).
    content = renderSharedView(activeItem, navigate) ?? <ComingSoon label={titleFor(activeItem)} />
  }

  return (
    <ShellNavigation.Provider value={navigate}>
      <OpenWorkspaceProvider value={openWorkspace}>
      <SidebarProvider
        style={
          {
            '--sidebar-width': 'var(--shell-sidebar-width)',
            '--sidebar-width-icon': 'var(--shell-sidebar-width-icon)',
          } as React.CSSProperties
        }
      >
        <AppSidebar activeItem={navPageOf(activeItem)} onNavigate={navigate} />
        {/* min-w-0: a wide table scrolls inside its own box instead of pushing
            the whole page sideways under the sidebar. */}
        <SidebarInset className="min-w-0 bg-canvas">
          <TopBar title={titleFor(navPageOf(activeItem))} section={sectionLabelOf(navPageOf(activeItem))} />
          <EntitlementGate pageId={activeItem}>{content}</EntitlementGate>
        </SidebarInset>
        {flow && (
          <CreateFlow
            key={flow.key}
            intent={flow.intent}
            initialType={flow.initialType}
            onClose={closeFlow}
          />
        )}
      </SidebarProvider>
      </OpenWorkspaceProvider>
    </ShellNavigation.Provider>
  )
}

function ComingSoon({ label }: { label: string }) {
  return (
    <Empty className="flex-1 py-24">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Compass />
        </EmptyMedia>
        <EmptyTitle>{label}</EmptyTitle>
        <EmptyDescription>
          Not available in this release yet.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
