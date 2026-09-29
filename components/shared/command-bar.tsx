'use client'

import { Fragment } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronDown, MoreHorizontal } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export interface CommandAction {
  id: string
  label: string
  icon: LucideIcon
  onSelect: () => void
  testId?: string
  /** Menus only: start a new group. */
  separatorBefore?: boolean
}

function MenuItems({ actions }: { actions: CommandAction[] }) {
  return actions.map((action) => {
    const Icon = action.icon
    return (
      <Fragment key={action.id}>
        {action.separatorBefore && <DropdownMenuSeparator />}
        <DropdownMenuItem data-testid={action.testId} onClick={action.onSelect}>
          <Icon />
          {action.label}
        </DropdownMenuItem>
      </Fragment>
    )
  })
}

/**
 * A page's actions in one compact row: a primary action (optionally split,
 * with its variants behind the chevron), a few frequent secondary actions,
 * and "More actions" at the far end.
 */
export function CommandBar({
  primary,
  primaryMenu = [],
  secondary = [],
  overflow = [],
  className,
}: {
  primary: CommandAction
  /** Variants of the primary action, behind a split chevron. */
  primaryMenu?: CommandAction[]
  secondary?: CommandAction[]
  overflow?: CommandAction[]
  className?: string
}) {
  const Primary = primary.icon
  return (
    <div role="toolbar" aria-label="Actions" className={cn('flex flex-wrap items-center gap-2.5', className)}>
      <div className="flex items-center rounded-md shadow-xs">
        <Button
          size="lg"
          data-testid={primary.testId}
          onClick={primary.onSelect}
          className={cn('px-3.5 text-[13px]', primaryMenu.length > 0 && 'rounded-r-none')}
        >
          <Primary data-icon="inline-start" />
          {primary.label}
        </Button>
        {primaryMenu.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-lg"
                  aria-label={`More ways to ${primary.label.toLowerCase()}`}
                  className="rounded-l-none border-l border-primary-foreground/25"
                />
              }
            >
              <ChevronDown className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              <MenuItems actions={primaryMenu} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {secondary.map((action) => {
        const Icon = action.icon
        return (
          <Button
            key={action.id}
            variant="outline"
            size="lg"
            data-testid={action.testId}
            onClick={action.onSelect}
            className="border-border/80 bg-card px-3.5 text-[13px] font-medium text-foreground/90 shadow-xs"
          >
            <Icon data-icon="inline-start" className="text-primary" />
            {action.label}
          </Button>
        )
      })}

      {overflow.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="outline"
                size="icon-lg"
                aria-label="More actions"
                className="ml-auto border-border/80 bg-card text-foreground/80 shadow-xs"
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <MenuItems actions={overflow} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
