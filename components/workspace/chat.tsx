'use client'

import { PolarisMark } from '@/components/shared/polaris-mark'

import { Pencil } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

/**
 * Conversation primitives shared by the scripted demo flow and the live,
 * API-driven create flow. Extracted so both read identically to the user —
 * the difference between them is where the answers go, not how they look.
 */

export interface ChatMessage {
  id: number
  role: 'assistant' | 'user'
  text: string
  /** A link shown after the text, by name rather than its raw address. */
  link?: ChatLink
  /** The question this belongs to, so an answer can be changed later. */
  step?: string
  part?: 'question' | 'answer' | 'note' | 'review'
}

export interface ChatLink {
  href: string
  label: string
}

export function ChatBubble({
  role,
  text,
  link,
  onEdit,
  editLabel = 'Edit this answer',
}: {
  role: 'assistant' | 'user'
  text: string
  link?: ChatLink
  /** Shows an Edit icon beside the bubble. */
  onEdit?: () => void
  editLabel?: string
}) {
  const isUser = role === 'user'
  return (
    <div
      className={cn(
        'flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300',
        isUser && 'flex-row-reverse',
      )}
    >
      {!isUser && (
        <PolarisMark className="mt-0.5 size-8 rounded-lg" />
      )}
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed whitespace-pre-line',
          isUser
            ? 'rounded-tr-md bg-primary font-medium text-primary-foreground shadow-xs'
            : 'rounded-tl-md border border-border/70 bg-card text-foreground shadow-xs',
        )}
      >
        {text}
        {link && (
          <a
            href={link.href}
            target="_blank"
            rel="noreferrer"
            title={link.href}
            className={cn('font-semibold underline underline-offset-2', isUser ? 'text-primary-foreground' : 'text-primary')}
          >
            {link.label}
          </a>
        )}
      </div>
      {onEdit && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0 self-center text-muted-foreground"
          onClick={onEdit}
          aria-label={editLabel}
          title={editLabel}
        >
          <Pencil className="size-3.5" aria-hidden />
        </Button>
      )}
    </div>
  )
}

export function TypingBubble() {
  return (
    <div className="flex items-start gap-3">
      <PolarisMark className="mt-0.5 size-8 rounded-lg" />
      <div className="flex items-center gap-1 rounded-2xl rounded-tl-md border border-border/70 bg-card px-4 py-3.5 shadow-xs">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 animate-bounce rounded-full bg-muted-foreground/50"
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </div>
    </div>
  )
}

export function FlowHeader({
  title,
  subtitle,
  onClose,
  children,
  badge,
}: {
  title: string
  subtitle: string
  onClose: () => void
  children?: React.ReactNode
  /** Shown beside the title, e.g. the chosen workspace type. */
  badge?: React.ReactNode
}) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-3.5 border-b border-border/70 bg-card px-4 shadow-xs md:px-6">
      <PolarisMark className="size-9 rounded-xl" />
      <div className="flex min-w-0 flex-col leading-tight">
        <span className="text-base font-semibold text-foreground">{title}</span>
        <span className="truncate text-[13px] text-muted-foreground">{subtitle}</span>
      </div>
      {badge && <div className="hidden items-center sm:flex">{badge}</div>}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  )
}
