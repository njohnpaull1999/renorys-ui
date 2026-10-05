'use client'

import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export interface DataTableColumn<T> {
  id: string
  header: React.ReactNode
  cell: (row: T) => React.ReactNode
  /** Makes the column sortable; returns the value compared. */
  sortValue?: (row: T) => string | number | null
  /** Applied to both the header and the cells, e.g. a width or a breakpoint. */
  className?: string
  align?: 'start' | 'end'
  /**
   * Keeps the column at the table's right edge while the rest scrolls
   * sideways — for row actions that must stay reachable on a narrow screen.
   */
  pinned?: 'end'
}

// A pinned cell needs an opaque background, or scrolled content shows through.
// The header's and the row's tints are laid over the card colour with an inset
// shadow, so the pinned cell still matches its row. (Written out in full:
// Tailwind only generates classes it can find literally in the source.)
const PINNED_HEAD =
  'sticky right-0 z-[1] bg-card shadow-[inset_0_0_0_999px_color-mix(in_oklab,var(--color-muted)_50%,transparent)]'
const PINNED_CELL =
  'sticky right-0 z-[1] bg-card ' +
  'group-hover:shadow-[inset_0_0_0_999px_color-mix(in_oklab,var(--color-muted)_40%,transparent)] ' +
  'group-data-[state=selected]:shadow-[inset_0_0_0_999px_color-mix(in_oklab,var(--color-brand-muted)_40%,transparent)]'

type SortState = { id: string; dir: 'asc' | 'desc' } | null

/**
 * The PolarisX enterprise table: 44px rows, horizontal separators only,
 * sticky header, sortable columns, client-side pagination, skeleton rows while
 * loading, and a stated empty state. Rows come in already filtered; filters
 * and search live in the page, above the table.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  empty = 'Nothing to show.',
  pageSize = 10,
  initialSort = null,
  rowTestId,
  ariaLabel,
  selection,
  rowProps,
  alwaysShowCount = false,
  countNoun,
}: {
  columns: DataTableColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  loading?: boolean
  empty?: React.ReactNode
  pageSize?: number
  initialSort?: SortState
  rowTestId?: string
  ariaLabel: string
  /** Adds a checkbox column. The header box selects the rows on this page. */
  selection?: { selected: Set<string>; onChange: (selected: Set<string>) => void }
  /** Extra attributes per row (data-*, a highlight class). */
  rowProps?: (row: T) => React.ComponentProps<'tr'> & Record<`data-${string}`, string | boolean | undefined>
  /** Show "Showing x–y of n" even when everything fits on one page. */
  alwaysShowCount?: boolean
  /** Noun for the count line, e.g. "workspaces". */
  countNoun?: string
}) {
  const [sort, setSort] = useState<SortState>(initialSort)
  const [page, setPage] = useState(0)

  const sorted = useMemo(() => {
    const column = sort && columns.find((c) => c.id === sort.id)
    if (!sort || !column?.sortValue) return rows
    const value = column.sortValue
    const factor = sort.dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      const x = value(a)
      const y = value(b)
      if (x === y) return 0
      if (x === null) return 1
      if (y === null) return -1
      return (x < y ? -1 : 1) * factor
    })
  }, [rows, columns, sort])

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const current = Math.min(page, pages - 1)
  const visible = sorted.slice(current * pageSize, current * pageSize + pageSize)

  const pageKeys = visible.map(rowKey)
  const pageSelected = selection ? pageKeys.filter((k) => selection.selected.has(k)).length : 0
  const span = columns.length + (selection ? 1 : 0)

  function setSelected(keys: string[], on: boolean) {
    if (!selection) return
    const next = new Set(selection.selected)
    for (const k of keys) {
      if (on) next.add(k)
      else next.delete(k)
    }
    selection.onChange(next)
  }

  function toggleSort(id: string) {
    setSort((s) => (s?.id !== id ? { id, dir: 'asc' } : s.dir === 'asc' ? { id, dir: 'desc' } : null))
  }

  return (
    <div className="flex flex-col">
      <Table aria-label={ariaLabel} className="text-[13px]">
        <TableHeader className="sticky top-0 z-10 bg-muted/50">
          <TableRow className="border-border hover:bg-transparent">
            {selection && (
              <TableHead className="h-9 w-10 pr-0 pl-4">
                <Checkbox
                  aria-label="Select all rows on this page"
                  checked={pageKeys.length > 0 && pageSelected === pageKeys.length}
                  indeterminate={pageSelected > 0 && pageSelected < pageKeys.length}
                  onCheckedChange={(on) => setSelected(pageKeys, Boolean(on))}
                />
              </TableHead>
            )}
            {columns.map((column) => {
              const active = sort?.id === column.id
              const SortIcon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
              return (
                <TableHead
                  key={column.id}
                  aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn(
                    'h-9 px-3 text-xs font-medium text-muted-foreground first:pl-4 last:pr-4',
                    column.align === 'end' && 'text-right',
                    column.pinned && PINNED_HEAD,
                    column.className,
                  )}
                >
                  {column.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column.id)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
                        active && 'text-foreground',
                      )}
                    >
                      {column.header}
                      <SortIcon className={cn('size-3.5', !active && 'opacity-40')} aria-hidden />
                    </button>
                  ) : (
                    column.header
                  )}
                </TableHead>
              )
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading &&
            [0, 1, 2, 3, 4].map((i) => (
              <TableRow key={`skeleton-${i}`} className="hover:bg-transparent">
                <TableCell colSpan={span} className="h-10 px-4">
                  <Skeleton className="h-5 w-full" />
                </TableCell>
              </TableRow>
            ))}
          {!loading && visible.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={span}
                className="px-4 py-10 text-center text-sm text-muted-foreground"
              >
                {empty}
              </TableCell>
            </TableRow>
          )}
          {!loading &&
            visible.map((row) => {
              const extra = rowProps?.(row) ?? {}
              return (
              <TableRow
                key={rowKey(row)}
                data-testid={rowTestId}
                data-state={selection?.selected.has(rowKey(row)) ? 'selected' : undefined}
                {...extra}
                className={cn(
                  'group border-border/70 transition-colors duration-150 hover:bg-muted/40 data-[state=selected]:bg-brand-muted/40',
                  extra.className,
                )}
              >
                {selection && (
                  <TableCell className="h-10 w-10 pr-0 pl-4">
                    <Checkbox
                      aria-label="Select row"
                      checked={selection.selected.has(rowKey(row))}
                      onCheckedChange={(on) => setSelected([rowKey(row)], Boolean(on))}
                    />
                  </TableCell>
                )}
                {columns.map((column) => (
                  <TableCell
                    key={column.id}
                    className={cn(
                      'h-10 px-3 py-1 first:pl-4 last:pr-4',
                      column.align === 'end' && 'text-right',
                      column.pinned && PINNED_CELL,
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
              )
            })}
        </TableBody>
      </Table>

      {!loading && (sorted.length > pageSize || (alwaysShowCount && sorted.length > 0)) && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          <span className="tabular-nums">
            Showing {current * pageSize + 1}–{Math.min(sorted.length, (current + 1) * pageSize)} of{' '}
            {sorted.length}
            {countNoun && ` ${countNoun}`}
          </span>
          <div className={cn('flex items-center gap-1', pages <= 1 && 'hidden')}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Previous page"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="px-1 tabular-nums">
              Page {current + 1} of {pages}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Next page"
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
