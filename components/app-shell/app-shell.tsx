'use client'

import { useState } from 'react'
import { Compass } from 'lucide-react'

import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/app-shell/app-sidebar'
import { TopBar } from '@/components/app-shell/top-bar'
import { navGroups } from '@/components/app-shell/nav-config'
import { MigrationsPanel } from '@/components/operations/migrations-panel'

const allItems = navGroups.flatMap((g) => g.items)

function titleFor(id: string) {
  return allItems.find((i) => i.id === id)?.label ?? 'Home'
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [activeItem, setActiveItem] = useState('home')

  let content: React.ReactNode
  if (activeItem === 'home') {
    content = children
  } else if (activeItem === 'migrations') {
    content = <MigrationsPanel />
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
