'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'

import { cn } from '@/lib/utils'
import { getNotifications, isApiConfigured, markAllNotificationsRead, markNotificationRead, onApiChanged } from '@/lib/api/client'
import { workChanged } from '@/lib/work-changed'
import type { AppNotification } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useOpenWorkspace } from '@/components/shared/workspace-navigation'

/**
 * The signed-in user's notifications (docs/specs/m365-site-restore, SR4.2),
 * shared by Polaris Modern and Classic: an unread count on the bell, the list
 * in a menu, Mark all read, and a click opens what the notification is about (`link`, worked
 * out by the API): the request, task or workspace, as the email's button does.
 */

const POLL_MS = 60_000

/** What the last poll saw: the server's change stamp and the newest notification. Kept for the whole
 *  page, not per bell: a bell mounted again (another view, the other theme) used to start a fresh
 *  baseline and so missed a change made meanwhile, while the badges it should have refreshed stayed
 *  as they were (UAT, 22 Dec 2026). */
let seen: { stamp: string | null; newest: string | null } | null = null

function ago(iso: string) {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const minutes = Math.round((Date.now() - then) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function NotificationBell() {
  const openWorkspace = useOpenWorkspace()
  const [items, setItems] = useState<AppNotification[]>([])
  const [unread, setUnread] = useState(0)
  const busy = useRef(false)
  const lastRead = useRef(0)

  // `quiet`: after this browser's own change (already re-read through `onApiChanged`), only take the
  // new stamp, so the next poll doesn't read the same counts a second time.
  const load = useCallback((signal?: AbortSignal, quiet = false) => {
    if (!isApiConfigured || busy.current) return
    busy.current = true
    lastRead.current = Date.now()
    getNotifications(signal)
      .then((list) => {
        setItems(list.items)
        setUnread(list.unread)
        const now = { stamp: list.stamp ?? null, newest: list.items[0]?.id ?? null }
        const before = seen
        seen = now
        // Something changed elsewhere (another approver decided, a request arrived): the badges and open
        // task lists read themselves again. This poll is the only timer; nothing else polls.
        if (!quiet && before && (before.stamp !== now.stamp || before.newest !== now.newest)) workChanged()
      })
      .catch(() => undefined) // the bell stays as it was; nothing to tell the user here
      .finally(() => {
        busy.current = false
      })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    const timer = setInterval(() => load(), POLL_MS)
    // Back to RENORYS (another tab, another window): ask now rather than at the next poll, at most every 15 s.
    const back = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRead.current > 15_000) load()
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    const unsubscribe = onApiChanged(() => load(undefined, true))
    return () => {
      controller.abort()
      busy.current = false // the aborted read must not stop the next mount's first read (its baseline)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
      unsubscribe()
    }
  }, [load])

  async function open(n: AppNotification) {
    let marked: Promise<unknown> = Promise.resolve()
    if (!n.read) {
      setItems((list) => list.map((i) => (i.id === n.id ? { ...i, read: true } : i)))
      setUnread((u) => Math.max(0, u - 1))
      marked = markNotificationRead(n.id).then((r) => setUnread(r.unread)).catch(() => undefined)
    }
    // Only an address within RENORYS is followed.
    const link = n.link?.startsWith('/?') ? new URLSearchParams(n.link.slice(2)) : null
    if (link && link.get('view') !== 'manage-workspace') {
      // A page load: let the notification be marked read first, but don't wait long for it.
      await Promise.race([marked, new Promise((done) => setTimeout(done, 1000))])
      window.location.assign(n.link!)
      return
    }
    const workspace = link?.get('item') ?? n.workspaceId
    if (workspace) openWorkspace(workspace)
  }

  async function readAll() {
    setItems((list) => list.map((i) => ({ ...i, read: true })))
    setUnread(0)
    markAllNotificationsRead().catch(() => load())
  }

  const label = unread ? `Notifications, ${unread} unread` : 'Notifications'
  return (
    <DropdownMenu onOpenChange={(isOpen) => isOpen && load()}>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={label} title={label} data-testid="notification-bell" />}
      >
        <span className="relative">
          <Bell className="size-4 text-muted-foreground" />
          {unread > 0 && (
            <span
              data-testid="notification-unread"
              className="absolute -top-1.5 -right-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full border border-card bg-destructive px-0.5 text-[9px] leading-none font-semibold text-white tabular-nums"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0" data-testid="notification-list">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="text-sm font-semibold text-foreground">Notifications</span>
          {unread > 0 && (
            <button
              type="button"
              onClick={readAll}
              className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <CheckCheck className="size-3.5" aria-hidden />
              Mark all read
            </button>
          )}
        </div>
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>
        ) : (
          <div className="max-h-96 overflow-y-auto p-1">
            {items.map((n) => (
              <DropdownMenuItem
                key={n.id}
                onClick={() => open(n)}
                className="flex items-start gap-2.5 px-2.5 py-2"
              >
                <span
                  aria-hidden
                  className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-primary')}
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className={cn('text-sm break-words whitespace-normal text-foreground [overflow-wrap:anywhere]', !n.read && 'font-semibold')}>
                    {n.title}
                  </span>
                  {/* A long question wraps, unbroken text too; the full text is on the request it opens. */}
                  <span className="line-clamp-4 text-xs break-words whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]" title={n.body}>
                    {n.body}
                  </span>
                  <span className="text-[11px] text-muted-foreground/80">{ago(n.createdAt)}</span>
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
