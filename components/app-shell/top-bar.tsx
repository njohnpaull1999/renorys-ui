'use client'

import Link from 'next/link'
import { ChevronDown, ChevronRight, CircleHelp, House, LayoutGrid, LogOut, Search, Stethoscope } from 'lucide-react'
import { useMsal } from '@azure/msal-react'

import { cn } from '@/lib/utils'
import { ThemeMenuGroup } from '@/components/ui-theme'
import { getHealth, isApiConfigured } from '@/lib/api/client'
import { useApi } from '@/hooks/use-api'
import { initialsOf, useCurrentUser } from '@/hooks/use-current-user'
import { isAuthConfigured } from '@/lib/auth/msal-config'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { NotificationBell } from '@/components/shared/notification-bell'
import { useShellNavigation } from '@/components/app-shell/app-shell'

export function TopBar({ title, section }: { title: string; section?: string }) {
  const navigate = useShellNavigation()
  return (
    <header className="sticky top-0 z-20 flex h-(--shell-topbar-height) shrink-0 items-center gap-3 border-b border-border bg-card px-3 md:px-4">
      <SidebarTrigger className="text-muted-foreground" />

      {/* Home's banner is its context; every other page shows where it sits. */}
      {title !== 'Home' && (
        <>
          <Separator orientation="vertical" className="h-5" />
          <nav aria-label="Breadcrumb" className="flex min-w-0 shrink items-center gap-2 text-sm">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Home"
              title="Home"
              onClick={() => navigate('home')}
              className="text-primary"
            >
              <House />
            </Button>
            {section && (
              <>
                <span className="hidden truncate text-muted-foreground xl:inline">{section}</span>
                <ChevronRight aria-hidden className="hidden size-3.5 shrink-0 text-muted-foreground xl:inline" />
              </>
            )}
            <span className="truncate font-semibold text-foreground" aria-current="page">
              {title}
            </span>
          </nav>
        </>
      )}

      <div className="hidden min-w-0 max-w-sm flex-1 lg:block">
        <InputGroup className="h-8 rounded-md bg-canvas">
          <InputGroupAddon>
            <Search className="text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search workspaces, agents, apps…"
            aria-label="Global search"
            className="text-[13px]"
          />
          <InputGroupAddon align="inline-end">
            <Kbd>⌘K</Kbd>
          </InputGroupAddon>
        </InputGroup>
      </div>

      <div className="ml-auto flex items-center gap-1">
        {/* Back to the RenOrisX platform launcher (Level 1). */}
        <Link
          href="/platform"
          className="hidden shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground xl:flex"
        >
          <LayoutGrid className="size-4" aria-hidden />
          RenOrisX Home
        </Link>

        <ConnectionIndicator />

        <NotificationBell />

        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Help" />}>
            <CircleHelp className="size-4 text-muted-foreground" />
          </TooltipTrigger>
          <TooltipContent>Help &amp; documentation</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="mx-1.5 h-5" />

        <ProfileMenu />
      </div>
    </header>
  )
}

/**
 * The signed-in account: who you are, where to check the connection, and
 * sign-out (only when MSAL sign-in is actually configured).
 */
function ProfileMenu() {
  const { user } = useCurrentUser()
  const name = user?.displayName ?? 'Not signed in'
  const detail = user ? [user.division, user.jobTitle].filter(Boolean).join(' · ') : null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Account: ${name}`}
            className="flex items-center gap-1 rounded-md p-1 transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          />
        }
      >
        <Avatar className="size-7">
          <AvatarFallback className="bg-brand-muted text-xs font-semibold text-primary">
            {initialsOf(user)}
          </AvatarFallback>
        </Avatar>
        <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64" sideOffset={6}>
        {/* Base UI requires a label to sit inside a group. */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">{name}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">
              {user?.upn ?? 'No governance service'}
            </span>
            {detail && (
              <span className="truncate text-xs font-normal text-muted-foreground">{detail}</span>
            )}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <ThemeMenuGroup />
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link href="/diagnostics" />}>
            <Stethoscope />
            Connectivity checks
          </DropdownMenuItem>
          {isAuthConfigured && <SignOutItem />}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** MSAL sign-out; rendered only when MSAL is configured (it needs its provider). */
function SignOutItem() {
  const { instance } = useMsal()
  return (
    <DropdownMenuItem
      onClick={() => {
        void instance.logoutRedirect()
      }}
    >
      <LogOut />
      Sign out
    </DropdownMenuItem>
  )
}

/**
 * Environment indicator, doubling as a live connection status.
 *
 * It used to be a hardcoded "Production · EU" label. Showing the real
 * environment and provisioner is more useful and cannot mislead — and the most
 * confusing state this app has is looking healthy while quietly serving sample
 * data, which this makes visible from every screen.
 */
function ConnectionIndicator() {
  const { data: health, error, loading } = useApi(getHealth)

  let tone: 'live' | 'demo' | 'down' | 'checking'
  let label: string
  let title: string

  if (!isApiConfigured) {
    tone = 'demo'
    label = 'Demo data'
    title = 'No governance service configured — showing sample data'
  } else if (loading) {
    tone = 'checking'
    label = 'Checking…'
    title = 'Contacting the governance service'
  } else if (error || !health) {
    tone = 'down'
    label = 'Service unreachable'
    title = error ?? 'The governance service did not respond'
  } else {
    tone = 'live'
    label = `${health.environment} · ${health.provisioner}`
    title = `Connected · ${health.provisioner} provisioner · v${health.version}`
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href="/diagnostics"
            data-testid="connection-indicator"
            data-tone={tone}
            aria-label={`Connection status: ${label}. Open connectivity checks.`}
            className={cn(
              'mr-1.5 hidden h-7 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted sm:inline-flex',
              tone === 'down' && 'text-destructive',
              tone === 'checking' && 'text-muted-foreground',
            )}
          />
        }
      >
        <span
          className={cn(
            'size-1.5 rounded-full',
            tone === 'live' && 'bg-success',
            tone === 'demo' && 'bg-warning',
            tone === 'down' && 'bg-destructive',
            tone === 'checking' && 'animate-pulse bg-muted-foreground/50',
          )}
          aria-hidden
        />
        {label}
      </TooltipTrigger>
      <TooltipContent>{title} · click for details</TooltipContent>
    </Tooltip>
  )
}
