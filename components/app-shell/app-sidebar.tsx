'use client'

import { Fragment, useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, ChevronsUpDown, LogOut, UserCog } from 'lucide-react'

import { cn } from '@/lib/utils'
import { ThemeMenuGroup } from '@/components/ui-theme'
import { getMetrics } from '@/lib/api/client'
import { useApi } from '@/hooks/use-api'
import { canSeePage, useEntitlements } from '@/hooks/use-entitlements'
import { initialsOf, useCurrentUser } from '@/hooks/use-current-user'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { RenorysLettering, RenorysMark } from '@/components/shared/polaris-mark'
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
import { groupOf, navGroups, type NavGroupMark, type NavItem } from '@/components/app-shell/nav-config'
import { AdministrationIcon } from '@/components/shared/m365-icons'
import { BrandImage, type BrandArt } from '@/components/shared/brand-image'

/**
 * The PolarisX navigation: deep navy rail, brand at the top, REN-IT
 * attribution at the bottom. The signed-in account lives in the top bar's
 * profile menu, not here.
 */
export function AppSidebar({
  activeItem,
  onNavigate,
}: {
  activeItem: string
  onNavigate: (id: string) => void
}) {
  const { state } = useSidebar()
  // Real counts only: the same numbers as Home's metrics. Nothing when the
  // service doesn't answer.
  const { data: metrics } = useApi(getMetrics)
  const counts = new Map((metrics ?? []).map((m) => [m.id, m.value]))
  // Only what the person's licence and entitlements allow (the API enforces the same).
  const entitlements = useEntitlements()
  const groups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => canSeePage(i.id, entitlements)) }))
    .filter((g) => g.items.length > 0)
  // One group open at a time; the one holding the current page opens itself.
  // On Home (no group), Workspace Governance starts open.
  const [openGroup, setOpenGroup] = useState<string | null>(() => {
    const g = groupOf(activeItem)
    return g && g !== 'top' ? g : 'workspaces'
  })
  useEffect(() => {
    const g = groupOf(activeItem)
    if (g && g !== 'top') setOpenGroup(g)
  }, [activeItem])

  return (
    <Sidebar collapsible="icon" className="border-sidebar-border">
      <SidebarHeader className="px-2.5 pt-2 pb-3 group-data-[collapsible=icon]:px-2">
        {/* The agreed RENORYS logo, in its own proportions: the shield 2.3x the
            capitals' height and about a third of a capital from the R, level with
            the capitals; collapsed, the shield alone, centred. */}
        <div className="flex items-center gap-0.5 group-data-[collapsible=icon]:justify-center">
          <RenorysMark className="size-[33px] -translate-y-[10px] group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:translate-y-0" />
          <div className="grid min-w-0 flex-1 gap-0.5 leading-tight group-data-[collapsible=icon]:hidden">
            <span className="flex h-[27px] items-center">
              <RenorysLettering tone="dark" capHeight="14px" />
            </span>
            <span className="truncate pl-0.5 text-[11px] leading-5 tracking-[0.06em] text-sidebar-foreground/60">
              CLOUD GOVERNANCE
            </span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="gap-0 px-2 pb-2">
        {groups.map((group) => {
          const open = !group.collapsible || state === 'collapsed' || openGroup === group.id
          return (
            <SidebarGroup key={group.id} className="px-0 py-0.5">
              {group.label && group.collapsible && (
                <button
                  type="button"
                  onClick={() => setOpenGroup((g) => (g === group.id ? null : group.id))}
                  aria-expanded={open}
                  className={cn(
                    'mt-1 flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[15px] font-medium text-sidebar-foreground/90 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none group-data-[collapsible=icon]:hidden',
                    open && 'bg-sidebar-accent/70 text-sidebar-accent-foreground',
                  )}
                  data-testid={`nav-group-${group.id}`}
                >
                  {group.mark && <GroupMark mark={group.mark} />}
                  <span className="flex-1 truncate">{group.label}</span>
                  {open ? (
                    <ChevronDown aria-hidden className="size-4 text-sidebar-foreground/55" />
                  ) : (
                    <ChevronRight aria-hidden className="size-4 text-sidebar-foreground/55" />
                  )}
                </button>
              )}
              {group.label && !group.collapsible && (
                <SidebarGroupLabel className="mt-1.5 h-6 px-2.5 text-xs font-medium text-sidebar-foreground/50">
                  {group.label}
                </SidebarGroupLabel>
              )}
              {open && (
                <SidebarGroupContent>
                  {/* Under a section header, each run of items (split at its
                      sub-headings) is indented with a guide line that ends
                      with the run. Collapsed to icons, everything sits flush. */}
                  {runs(group.items).map((run) => (
                    <Fragment key={run.items[0].id}>
                      {run.heading && (
                        <p
                          className={cn(
                            'mt-2 px-3 pt-1 pb-0.5 text-xs font-semibold text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden',
                            group.collapsible && INDENT_HEADING,
                          )}
                        >
                          {run.heading}
                        </p>
                      )}
                      <SidebarMenu
                        className={cn('gap-px', group.collapsible && INDENT)}
                        data-testid={group.collapsible ? 'nav-submenu' : undefined}
                      >
                        {run.items.map((item) => (
                          <NavEntry
                            key={item.id}
                            item={item}
                            activeItem={activeItem}
                            collapsed={state === 'collapsed'}
                            count={item.metricId ? counts.get(item.metricId) : undefined}
                            onNavigate={onNavigate}
                          />
                        ))}
                      </SidebarMenu>
                    </Fragment>
                  ))}
                </SidebarGroupContent>
              )}
            </SidebarGroup>
          )
        })}
      </SidebarContent>

      <SidebarFooter className="gap-2 p-2 pb-4">
        <SignedInUser />
        <p className="border-t border-sidebar-border px-2 pt-2 text-[11px] leading-snug text-sidebar-foreground/45 group-data-[collapsible=icon]:hidden">
          by <span className="font-semibold tracking-wide text-sidebar-foreground/70">REN-IT</span>
          <br />
          Create. Govern. Protect.
        </p>
      </SidebarFooter>
    </Sidebar>
  )
}

/** The Microsoft 365 product mark beside a group name. */
const GROUP_ART: Record<Exclude<NavGroupMark, 'administration'>, BrandArt> = {
  workspaces: 'sharepoint-365',
  environments: 'power-platform',
  agents: 'ai-agent',
  training: 'knowledge',
}

/** A section's items, indented under its header with a muted guide line (22px in). */
const INDENT =
  'mt-0.5 ml-[22px] w-auto border-l border-sidebar-foreground/15 pl-2 group-data-[collapsible=icon]:ml-0 group-data-[collapsible=icon]:border-l-0 group-data-[collapsible=icon]:pl-0'
/** A sub-heading inside a section, lined up with the indented items. */
const INDENT_HEADING = 'ml-[22px] pl-5'

/** Split a section's items into runs, each starting at a sub-heading (or the top). */
function runs(items: NavItem[]): { heading?: string; items: NavItem[] }[] {
  const out: { heading?: string; items: NavItem[] }[] = []
  for (const item of items) {
    if (item.heading || out.length === 0) out.push({ heading: item.heading, items: [] })
    out[out.length - 1].items.push(item)
  }
  return out
}

function GroupMark({ mark }: { mark: NavGroupMark }) {
  if (mark === 'administration') {
    return (
      <span className="inline-flex size-6 shrink-0">
        <AdministrationIcon className="size-full" />
      </span>
    )
  }
  return <BrandImage name={GROUP_ART[mark]} size={24} className="size-6" />
}

/** One navigation entry, with its sub-pages while it or one of them is open. */
function NavEntry({
  item,
  activeItem,
  collapsed,
  count,
  onNavigate,
}: {
  item: NavItem
  activeItem: string
  collapsed: boolean
  count: number | undefined
  onNavigate: (id: string) => void
}) {
  const Icon = item.icon
  const children = item.children ?? []
  // A section with sub-pages opens while any of them is shown.
  const expanded =
    children.length > 0 && (activeItem === item.id || children.some((c) => c.id === activeItem))
  // Expanded, the sub-page carries the selection; collapsed to icons, the
  // sub-pages are hidden, so the section does.
  const isActive = children.length > 0 ? expanded && collapsed : activeItem === item.id
  const Chevron = expanded ? ChevronDown : ChevronRight
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isActive}
        aria-expanded={children.length > 0 ? expanded : undefined}
        aria-current={isActive ? 'page' : undefined}
        tooltip={item.label}
        onClick={() => (item.href ? window.location.assign(item.href) : onNavigate(item.id))}
        className={cn(
          'h-9 gap-3 rounded-md px-3 text-sm text-sidebar-foreground/85 transition-colors duration-150 [&_svg]:size-[18px]',
          'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
          'data-active:bg-primary data-active:font-medium data-active:text-primary-foreground data-active:shadow-xs',
          expanded && 'text-sidebar-accent-foreground',
        )}
      >
        <Icon />
        <span>{item.label}</span>
        {item.planned && (
          <span
            className="ml-auto rounded-full border border-sidebar-border px-1.5 text-[10px] font-medium text-sidebar-foreground/55 group-data-[collapsible=icon]:hidden"
            title="Not built yet"
          >
            Planned
          </span>
        )}
        {count != null && count > 0 && (
          <span
            className={cn(
              'ml-auto inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10.5px] font-semibold tabular-nums group-data-[collapsible=icon]:hidden',
              item.risk ? 'bg-destructive text-destructive-foreground' : 'bg-sidebar-primary/85 text-sidebar-primary-foreground',
            )}
          >
            {count}
          </span>
        )}
        {children.length > 0 && (
          <Chevron aria-hidden className="ml-auto size-4! text-sidebar-foreground/45 group-data-[collapsible=icon]:hidden" />
        )}
      </SidebarMenuButton>
      {expanded && (
        <SidebarMenuSub className="mr-0 border-sidebar-foreground/15 py-0.5">
          {children.map((child) => (
            <SidebarMenuSubItem key={child.id}>
              <SidebarMenuSubButton
                render={<button type="button" />}
                isActive={activeItem === child.id}
                aria-current={activeItem === child.id ? 'page' : undefined}
                onClick={() => onNavigate(child.id)}
                className="h-7 w-full text-[12.5px] text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-active:bg-primary data-active:font-medium data-active:text-primary-foreground"
              >
                <span>{child.label}</span>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      )}
    </SidebarMenuItem>
  )
}

/**
 * Who is signed in, at the foot of the navigation. Account settings and sign
 * out aren't built yet, so the menu shows them disabled rather than doing
 * nothing.
 */
function SignedInUser() {
  const { user } = useCurrentUser()
  const name = user?.displayName ?? 'Not signed in'
  const subtitle = user ? [user.division, user.jobTitle].filter(Boolean).join(' · ') : ''
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1"
          />
        }
      >
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary/25 text-xs font-semibold text-sidebar-accent-foreground" // design-ok: initials avatar, not an icon tile
        >
          {initialsOf(user)}
        </span>
        <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate text-sm font-semibold text-sidebar-accent-foreground">{name}</span>
          {subtitle && <span className="truncate text-xs text-sidebar-foreground/60">{subtitle}</span>}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-64" sideOffset={8}>
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-foreground">{name}</span>
            <span className="text-xs font-normal text-muted-foreground">{user?.upn ?? '—'}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <ThemeMenuGroup />
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem disabled title="Not available in this release yet">
            <UserCog />
            Account &amp; preferences
          </DropdownMenuItem>
          <DropdownMenuItem disabled title="Not available in this release yet">
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
