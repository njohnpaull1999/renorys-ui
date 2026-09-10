'use client'

import { ChevronsUpDown, LogOut, Sparkles, UserCog } from 'lucide-react'

import { cn } from '@/lib/utils'
import { initialsOf, useCurrentUser } from '@/hooks/use-current-user'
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
} from '@/components/ui/sidebar'
import { navGroups } from '@/components/app-shell/nav-config'

export function AppSidebar({
  activeItem,
  onNavigate,
}: {
  activeItem: string
  onNavigate: (id: string) => void
}) {
  const { user } = useCurrentUser()
  const name = user?.displayName ?? 'Not signed in'
  const subtitle = user
    ? [user.division, user.jobTitle].filter(Boolean).join(' · ')
    : 'No governance service'

  return (
    <Sidebar collapsible="icon" className="border-sidebar-border">
      <SidebarHeader className="p-3">
        <div className="flex items-center gap-2.5 px-1 py-1">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
            <Sparkles className="size-4" />
          </div>
          <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
            <span className="text-sm font-semibold text-sidebar-accent-foreground">
              Polaris
            </span>
            <span className="text-[0.68rem] text-sidebar-foreground/60">
              Workspace Governance
            </span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-1.5">
        {navGroups.map((group) => (
          <SidebarGroup key={group.id}>
            {group.label && (
              <SidebarGroupLabel className="text-[0.62rem] font-semibold tracking-[0.14em] text-sidebar-foreground/45 uppercase">
                {group.label}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = item.icon
                  const isActive = activeItem === item.id
                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        isActive={isActive}
                        tooltip={item.label}
                        onClick={() => onNavigate(item.id)}
                        className="text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground"
                      >
                        <Icon />
                        <span>{item.label}</span>
                        {item.badge != null && (
                          <span
                            className={cn(
                              'ml-auto inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-[0.66rem] font-semibold tabular-nums group-data-[collapsible=icon]:hidden',
                              item.risk
                                ? 'bg-destructive/20 text-destructive'
                                : 'bg-sidebar-accent text-sidebar-foreground/70',
                            )}
                          >
                            {item.badge}
                          </span>
                        )}
                      </SidebarMenuButton>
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
              <span className="truncate text-[0.68rem] text-sidebar-foreground/60">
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
            <DropdownMenuLabel className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {user?.upn ?? '—'}
              </span>
            </DropdownMenuLabel>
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
      </SidebarFooter>
    </Sidebar>
  )
}
