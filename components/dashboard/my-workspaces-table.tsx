'use client'

import { useState } from 'react'
import { MoreHorizontal, SlidersHorizontal } from 'lucide-react'

import { cn } from '@/lib/utils'
import { workspaces, type Workspace } from '@/lib/mock-data'
import { listWorkspaces } from '@/lib/api/client'
import { toWorkspace } from '@/lib/api/adapters'
import { useSectionData } from '@/hooks/use-section-data'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SensitivityBadge, StatusBadge } from '@/components/shared/status-badge'

type Filter = 'all' | 'owned' | 'attention'

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'owned', label: 'Owned by me' },
  { id: 'attention', label: 'Needs attention' },
]

const attentionStatuses: Workspace['status'][] = [
  'Certification Due',
  'Policy Violation',
  'Awaiting Approval',
]

export function MyWorkspacesTable({
  onManage,
  onError,
}: {
  onManage: (intent: string) => void
  onError?: (message: string | null) => void
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const { items, loading } = useSectionData(
    listWorkspaces,
    toWorkspace,
    workspaces,
    onError,
  )

  const rows = items.filter((w) => {
    if (filter === 'owned') return w.role === 'Owner'
    if (filter === 'attention') return attentionStatuses.includes(w.status)
    return true
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/50 p-1">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              filter === f.id
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Workspace</TableHead>
              <TableHead className="hidden md:table-cell">Division</TableHead>
              <TableHead className="hidden lg:table-cell">Sensitivity</TableHead>
              <TableHead className="hidden xl:table-cell">Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">
                Certification
              </TableHead>
              <TableHead className="w-10 pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading &&
              [0, 1, 2, 3].map((i) => (
                <TableRow key={`skeleton-${i}`}>
                  <TableCell colSpan={7} className="px-4">
                    <Skeleton className="h-9 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="px-4 py-8 text-center text-sm text-muted-foreground"
                >
                  No workspaces to show.
                </TableCell>
              </TableRow>
            )}
            {rows.map((w) => (
              <TableRow key={w.id} className="group">
                <TableCell className="pl-4">
                  <div className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted font-mono text-[0.7rem] font-semibold text-muted-foreground">
                      {w.divisionCode}
                    </span>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-foreground">
                        {w.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {w.type}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                  {w.division}
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <SensitivityBadge sensitivity={w.sensitivity} />
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground xl:table-cell">
                  {w.role}
                </TableCell>
                <TableCell>
                  <StatusBadge status={w.status} />
                </TableCell>
                <TableCell className="hidden text-sm tabular-nums text-muted-foreground lg:table-cell">
                  {w.certificationDue ?? '—'}
                </TableCell>
                <TableCell className="pr-4">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Actions for ${w.name}`}
                          className="opacity-60 group-hover:opacity-100"
                        />
                      }
                    >
                      <MoreHorizontal className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onClick={() => onManage('manage')}>
                        <SlidersHorizontal />
                        Manage
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onManage('review')}>
                        Review access
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => onManage('migrate')}>
                        Migrate content
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
