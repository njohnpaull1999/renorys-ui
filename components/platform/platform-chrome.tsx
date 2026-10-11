'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeftRight,
  Archive,
  BarChart3,
  Bell,
  CircleHelp,
  FileCheck2,
  House,
  LayoutGrid,
  Settings,
  ShieldCheck,
  WandSparkles,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { initialsOf, useCurrentUser } from '@/hooks/use-current-user'
import { RenorysLettering, RenorysMark } from '@/components/shared/polaris-mark'

/**
 * The RenOrisX platform frame (Level 1): a navy sidebar with the platform's
 * services, and a slim top bar. Services that live in the existing
 * application open it on that view (`/?view=…`, a full page load); services
 * not built yet are shown but not clickable.
 *
 * Platform pages always use the Modern look, whatever theme the user picked
 * for the Workspace Governance application.
 */

export type PlatformSection = 'home' | 'policies' | 'ai'

interface NavLink {
  id: string
  label: string
  icon: LucideIcon
  href?: string
  /** Opens the existing application (full page load). */
  external?: boolean
  badge?: string
}

const MAIN: NavLink[] = [
  { id: 'home', label: 'Home', icon: House, href: '/platform' },
  { id: 'workspaces', label: 'Workspaces', icon: LayoutGrid, href: '/?view=home', external: true },
  { id: 'policies', label: 'Policies', icon: FileCheck2, href: '/platform/policies' },
  { id: 'migration', label: 'Migration', icon: ArrowLeftRight, href: '/?view=migrations', external: true },
  { id: 'archive', label: 'Archive & Restore', icon: Archive, href: '/?view=archive-restore', external: true },
  { id: 'insights', label: 'Insights & Risk', icon: BarChart3, badge: 'Planned' },
  { id: 'ai', label: 'RENORYS AI', icon: WandSparkles, href: '/platform/ai', badge: 'Preview' },
]

const ADMIN: NavLink[] = [
  { id: 'administration', label: 'Administration', icon: ShieldCheck, href: '/?view=templates', external: true },
  { id: 'settings', label: 'Settings', icon: Settings, href: '/?view=settings', external: true },
  { id: 'help', label: 'Help & Resources', icon: CircleHelp },
]

function NavItem({ item, active }: { item: NavLink; active: boolean }) {
  const Icon = item.icon
  const className = cn(
    'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150',
    active
      ? 'bg-primary text-primary-foreground shadow-xs'
      : item.href
        ? 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
        : 'cursor-default text-sidebar-foreground/55',
  )
  const body = (
    <>
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="flex-1 truncate">{item.label}</span>
      {item.badge && (
        <span className="rounded-full bg-sidebar-accent px-2 py-0.5 text-[10px] font-semibold text-sidebar-foreground/80">
          {item.badge}
        </span>
      )}
    </>
  )
  if (!item.href) return <span className={className} aria-disabled>{body}</span>
  if (item.external) return <a href={item.href} className={className}>{body}</a>
  return (
    <Link href={item.href} className={className} aria-current={active ? 'page' : undefined}>
      {body}
    </Link>
  )
}

export function PlatformChrome({
  section,
  children,
}: {
  section: PlatformSection
  children: React.ReactNode
}) {
  const { user } = useCurrentUser()

  useEffect(() => {
    document.documentElement.dataset.ui = 'modern'
  }, [])

  return (
    <div className="flex min-h-svh bg-canvas">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col bg-sidebar px-3 py-4 md:flex">
        <Link href="/platform" className="mb-5 flex items-center gap-0.5 px-1.5" aria-label="RENORYS Home">
          {/* The RENORYS logo, as in the main sidebar (components/app-shell/app-sidebar.tsx). */}
          <RenorysMark className="size-[33px] -translate-y-[10px]" />
          <span className="grid gap-0.5 leading-tight">
            <span className="flex h-[27px] items-center">
              <RenorysLettering tone="dark" capHeight="14px" />
            </span>
            <span className="pl-0.5 text-[11px] leading-5 tracking-[0.06em] text-sidebar-foreground/60">CLOUD GOVERNANCE</span>
          </span>
        </Link>
        <nav aria-label="RENORYS" className="flex flex-1 flex-col gap-1">
          {MAIN.map((item) => (
            <NavItem key={item.id} item={item} active={item.id === section} />
          ))}
          <div className="my-3 border-t border-sidebar-border" />
          {ADMIN.map((item) => (
            <NavItem key={item.id} item={item} active={false} />
          ))}
        </nav>
        <p className="border-t border-sidebar-border px-2 pt-3 text-[11px] leading-snug text-sidebar-foreground/45">
          by <span className="font-semibold text-sidebar-foreground/70">REN-IT</span>
          <br />
          Create. Govern. Protect.
        </p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-end gap-2 border-b border-border/70 bg-card/90 px-4 backdrop-blur md:px-6">
          <Link href="/platform" className="mr-auto flex items-center gap-0.5 md:hidden" aria-label="RENORYS Home">
            <RenorysMark tone="light" className="size-[23px]" /> {/* design-ok: brand mark */}
            <RenorysLettering tone="light" capHeight="10px" />
          </Link>
          <button type="button" className="rounded-md p-2 text-muted-foreground hover:bg-muted" aria-label="Notifications" disabled>
            <Bell className="size-4" aria-hidden />
          </button>
          <a href="/?view=settings" className="rounded-md p-2 text-muted-foreground hover:bg-muted" aria-label="Settings">
            <Settings className="size-4" aria-hidden />
          </a>
          <span className="ml-1 flex size-8 items-center justify-center rounded-full bg-brand-muted text-xs font-semibold text-primary">
            {initialsOf(user)}
          </span>
          <span className="hidden text-sm font-medium text-foreground sm:inline">{user?.displayName ?? 'Not signed in'}</span>
        </header>
        <main className="flex flex-1 flex-col">{children}</main>
      </div>
    </div>
  )
}
