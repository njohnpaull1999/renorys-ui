'use client'
// Polaris Classic: the origin/master version of components/app-shell/app-sidebar.tsx, kept for the Classic theme.

import { ChevronDown, ChevronRight, ChevronsUpDown, LayoutGrid, LogOut, UserCog } from 'lucide-react'
import { RenorysLettering, RenorysMark } from '@/components/shared/polaris-mark'

import { cn } from '@/lib/utils'
import { ThemeMenuGroup } from '@/components/ui-theme'
import { initialsOf, useCurrentUser } from '@/hooks/use-current-user'
import { useEntitlements } from '@/hooks/use-entitlements'
import { useRenSpace } from '@/hooks/use-renspace'
import { visibleGroups } from '@/components/app-shell/nav-visibility'
import { RenSpaceLettering } from '@/components/shared/renspace/brand'
import { RENSPACE } from '@/lib/renspace'
import { useMyCounters } from '@/hooks/use-counters'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { navGroups } from '@/components/classic/app-shell/nav-config'

export function AppSidebar({
  activeItem,
  onNavigate,
}: {
  activeItem: string
  onNavigate: (id: string) => void
}) {
  const { user } = useCurrentUser()
  const { state } = useSidebar()
  // Only what the person's licence and entitlements allow (the API enforces the same).
  const entitlements = useEntitlements()
  // The person's own counts (never tenant totals); no badge while unknown.
  const counters = useMyCounters()
  // Approvals, Access Reviews and Guest Access only for people who hold the responsibility.
  const { summary: renspace } = useRenSpace()
  const name = user?.displayName ?? 'Not signed in'
  const subtitle = user
    ? [user.division, user.jobTitle].filter(Boolean).join(' · ')
    : 'No governance service'

  return (
    <Sidebar collapsible="icon" className="border-sidebar-border">
      <SidebarHeader className="p-3">
        <div className="flex items-center gap-0.5 px-1 py-1 group-data-[collapsible=icon]:justify-center">
          <RenorysMark className="size-6 -translate-y-[7px] group-data-[collapsible=icon]:size-7 group-data-[collapsible=icon]:translate-y-0" /> {/* design-ok: brand mark */}
          <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
            <span className="flex h-5 items-center">
              <RenorysLettering tone="dark" capHeight="10px" />
            </span>
            <span className="text-xs text-sidebar-foreground/60">
              Cloud Governance
            </span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-1.5">
        {visibleGroups(navGroups, entitlements, renspace).map((group) => (
          <SidebarGroup key={group.id}>
            {group.label && !group.home && (
              <SidebarGroupLabel className="text-xs font-medium text-sidebar-foreground/55">
                {group.label}
              </SidebarGroupLabel>
            )}
            {/* A group with a page of its own: its name opens it (RenSpace: the landing page). */}
            {group.label && group.home && (
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={activeItem === group.home}
                    aria-current={activeItem === group.home ? 'page' : undefined}
                    tooltip={group.label}
                    onClick={() => group.home && onNavigate(group.home)}
                    data-testid={`nav-group-${group.id}`}
                    className="font-medium text-sidebar-foreground/90 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground"
                  >
                    <LayoutGrid />
                    <span>{group.label === RENSPACE.name ? <RenSpaceLettering tone="dark" /> : group.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = item.icon
                  const children = item.children ?? []
                  // A section with sub-pages opens while any of them is shown.
                  const expanded =
                    children.length > 0 &&
                    (activeItem === item.id || children.some((c) => c.id === activeItem))
                  // Expanded, the sub-page carries the selection; collapsed to
                  // icons, the sub-pages are hidden, so the section does.
                  const isActive =
                    children.length > 0
                      ? expanded && state === 'collapsed'
                      : activeItem === item.id
                  const Chevron = expanded ? ChevronDown : ChevronRight
                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        isActive={isActive}
                        aria-expanded={children.length > 0 ? expanded : undefined}
                        tooltip={item.label}
                        onClick={() => onNavigate(item.id)}
                        className={cn(
                          'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground',
                          expanded && 'text-sidebar-accent-foreground',
                        )}
                      >
                        <Icon />
                        <span>{item.label}</span>
                        {!!item.metricId && !!counters?.[item.metricId] && (
                          <span
                            className={cn(
                              'ml-auto inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-xs font-semibold tabular-nums group-data-[collapsible=icon]:hidden',
                              item.risk
                                ? 'bg-destructive/20 text-destructive'
                                : 'bg-sidebar-accent text-sidebar-foreground/70',
                            )}
                          >
                            {counters?.[item.metricId ?? '']}
                          </span>
                        )}
                        {children.length > 0 && (
                          <Chevron
                            aria-hidden
                            className="ml-auto text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden"
                          />
                        )}
                      </SidebarMenuButton>
                      {expanded && (
                        <SidebarMenuSub>
                          {children.map((child) => (
                            <SidebarMenuSubItem key={child.id}>
                              <SidebarMenuSubButton
                                render={<button type="button" />}
                                isActive={activeItem === child.id}
                                aria-current={activeItem === child.id ? 'page' : undefined}
                                onClick={() => onNavigate(child.id)}
                                className="w-full text-sidebar-foreground/80"
                              >
                                <span>{child.label}</span>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      )}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="p-2">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button className="flex w-full items-center gap-2.5 rounded-md p-2 text-left transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none" />
            }
          >
            <Avatar className="size-8 rounded-md">
              <AvatarFallback className="rounded-md bg-sidebar-primary/20 text-xs font-semibold text-sidebar-accent-foreground">
                {initialsOf(user)}
              </AvatarFallback>
            </Avatar>
            <div className="grid flex-1 leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate text-sm font-medium text-sidebar-accent-foreground">
                {name}
              </span>
              <span className="truncate text-xs text-sidebar-foreground/60">
                {subtitle}
              </span>
            </div>
            <ChevronsUpDown className="ml-auto size-4 text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="start"
            className="w-64"
            sideOffset={8}
          >
            {/* A label must sit inside a group (Base UI); the released
                version didn't, and the menu failed to open. */}
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{name}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {user?.upn ?? '—'}
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <ThemeMenuGroup />
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem>
                <UserCog />
                Account & preferences
              </DropdownMenuItem>
              <DropdownMenuItem>
                <LogOut />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* Vendor attribution: kept apart from the account menu above and
            quieter than it. Hidden when the sidebar is collapsed to icons. */}
        <div className="border-t border-sidebar-border px-2 pt-2 text-xs leading-snug text-sidebar-foreground/45 group-data-[collapsible=icon]:hidden">
          <p>by REN-IT</p>
          <p>Create. Govern. Protect.</p>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
