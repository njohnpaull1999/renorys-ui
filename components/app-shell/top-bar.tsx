'use client'

import { Bell, CircleHelp, Search } from 'lucide-react'

import { currentUser } from '@/lib/mock-data'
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
        <span className="mr-1 hidden items-center gap-1.5 rounded-full border border-teal-muted bg-teal-muted/50 px-2.5 py-1 text-xs font-medium text-teal-foreground sm:inline-flex">
          <span className="size-1.5 rounded-full bg-teal" aria-hidden />
          Production · EU
        </span>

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
          <AvatarFallback className="bg-brand-muted text-xs font-semibold text-primary">
            {currentUser.initials}
          </AvatarFallback>
        </Avatar>
      </div>
    </header>
  )
}
