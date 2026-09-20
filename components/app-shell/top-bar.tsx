'use client'

import Link from 'next/link'
import { Bell, CircleHelp, LogOut, Search } from 'lucide-react'
import { useMsal } from '@azure/msal-react'

import { cn } from '@/lib/utils'
import { getHealth, isApiConfigured } from '@/lib/api/client'
import { useApi } from '@/hooks/use-api'
import { initialsOf, useCurrentUser } from '@/hooks/use-current-user'
import { isAuthConfigured } from '@/lib/auth/msal-config'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function TopBar({ title }: { title: string }) {
  const { user } = useCurrentUser()

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card/80 px-4 backdrop-blur-sm">
      <SidebarTrigger className="text-muted-foreground" />
      <Separator orientation="vertical" className="h-5" />

      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm font-semibold text-foreground">
          {title}
        </span>
      </div>

      <div className="mx-auto hidden w-full max-w-md md:block">
        <InputGroup className="h-9 rounded-lg bg-background">
          <InputGroupAddon>
            <Search className="text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search workspaces, groups, policies…"
            aria-label="Global search"
          />
          <InputGroupAddon align="inline-end">
            <Kbd>⌘K</Kbd>
          </InputGroupAddon>
        </InputGroup>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <ConnectionIndicator />

        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label="Notifications" />
            }
          >
            <span className="relative">
              <Bell className="size-4 text-muted-foreground" />
              <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full border border-card bg-destructive" />
            </span>
          </TooltipTrigger>
          <TooltipContent>Notifications · 4 new</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label="Help" />}
          >
            <CircleHelp className="size-4 text-muted-foreground" />
          </TooltipTrigger>
          <TooltipContent>Help &amp; documentation</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="mx-1 h-5" />

        <Avatar className="size-8">
          <AvatarFallback
            className="bg-brand-muted text-xs font-semibold text-primary"
            title={user?.displayName ?? 'Not signed in'}
          >
            {initialsOf(user)}
          </AvatarFallback>
        </Avatar>

        {isAuthConfigured && <SignOutButton />}
      </div>
    </header>
  )
}

/** Sign-out control, only rendered once MSAL auth is actually configured. */
function SignOutButton() {
  const { instance } = useMsal()
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Sign out"
            onClick={() => {
              void instance.logoutRedirect()
            }}
          />
        }
      >
        <LogOut className="size-4 text-muted-foreground" />
      </TooltipTrigger>
      <TooltipContent>Sign out</TooltipContent>
    </Tooltip>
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
              'mr-1 hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors sm:inline-flex',
              tone === 'live' &&
                'border-teal-muted bg-teal-muted/50 text-teal-foreground hover:bg-teal-muted',
              tone === 'demo' &&
                'border-warning-muted bg-warning-muted/50 text-warning-foreground hover:bg-warning-muted',
              tone === 'down' &&
                'border-destructive/20 bg-destructive/10 text-destructive hover:bg-destructive/15',
              tone === 'checking' &&
                'border-border bg-muted text-muted-foreground',
            )}
          />
        }
      >
        <span
          className={cn(
            'size-1.5 rounded-full',
            tone === 'live' && 'bg-teal',
            tone === 'demo' && 'bg-warning',
            tone === 'down' && 'bg-destructive',
            tone === 'checking' && 'bg-muted-foreground/50 animate-pulse',
          )}
          aria-hidden
        />
        {label}
      </TooltipTrigger>
      <TooltipContent>{title} · click for details</TooltipContent>
    </Tooltip>
  )
}
