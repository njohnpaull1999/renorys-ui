'use client'

/**
 * Back navigation for RENORYS detail pages (UAT, 28 Dec 2026): a breadcrumb of where the page was opened from
 * and a Back action to it, the same in every theme. The list it returns to restores its own tab, filters and
 * search (`lib/list-state.ts`). With unsaved decisions, leaving asks first (`lib/unsaved-guard.ts`; the
 * shell holds every navigation while something is unsaved, and `LeaveDialog` asks).
 */

import { ArrowLeft, ChevronRight } from 'lucide-react'

import type { DetailOrigin } from '@/lib/lifecycle-target'
import { resolveLeave, useBeforeUnloadGuard, useLeaveRequest } from '@/lib/unsaved-guard'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function DetailBackBar({
  from,
  current,
  onBack,
}: {
  from: DetailOrigin
  current: string
  onBack: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="detail-back-bar">
      <Button variant="outline" size="sm" onClick={onBack} data-testid="detail-back">
        <ArrowLeft className="size-4" aria-hidden /> Back to {from.label}
      </Button>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" data-testid="detail-breadcrumb">
        {from.section && (
          <>
            <span className="truncate">{from.section}</span>
            <ChevronRight className="size-3 shrink-0" aria-hidden />
          </>
        )}
        <button type="button" className="truncate text-primary hover:underline" onClick={onBack}>
          {from.label}
        </button>
        <ChevronRight className="size-3 shrink-0" aria-hidden />
        <span className="truncate font-medium text-foreground" aria-current="page">
          {current}
        </span>
      </nav>
    </div>
  )
}

/** Asks before leaving a page with unsaved changes; also guards reloading and closing the tab. */
export function LeaveDialog({ what = 'Your decisions' }: { what?: string }) {
  const leave = useLeaveRequest()
  useBeforeUnloadGuard()
  return (
    <Dialog open={leave.asking} onOpenChange={(open) => !open && resolveLeave(false)}>
      <DialogContent className="sm:max-w-md" data-testid="unsaved-changes-dialog">
        <DialogHeader>
          <DialogTitle>Unsaved changes</DialogTitle>
          <DialogDescription>{what} aren’t saved. Leave without saving them?</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => resolveLeave(false)} data-testid="unsaved-stay">
            Stay
          </Button>
          <Button variant="destructive" onClick={() => resolveLeave(true)} data-testid="unsaved-discard">
            Discard and leave
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
