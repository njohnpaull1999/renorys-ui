'use client'

import { Sparkles } from 'lucide-react'

import { cn } from '@/lib/utils'

/**
 * Conversation primitives shared by the scripted demo flow and the live,
 * API-driven create flow. Extracted so both read identically to the user —
 * the difference between them is where the answers go, not how they look.
 */

export interface ChatMessage {
  id: number
  role: 'assistant' | 'user'
  text: string
}

export function ChatBubble({
  role,
  text,
}: {
  role: 'assistant' | 'user'
  text: string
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
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Sparkles className="size-3.5" />
        </span>
      )}
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-line',
          isUser
            ? 'rounded-tr-sm bg-primary text-primary-foreground'
            : 'rounded-tl-sm bg-muted text-foreground',
        )}
      >
        {text}
      </div>
    </div>
  )
}

export function TypingBubble() {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        <Sparkles className="size-3.5" />
      </span>
      <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-muted px-4 py-3">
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

/** Selectable answers for a step that offers a fixed set of choices. */
export function ChoiceChips({
  choices,
  onChoose,
}: {
  choices: { label: string; hint?: string }[]
  onChoose: (label: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <button
          key={choice.label}
          onClick={() => onChoose(choice.label)}
          title={choice.hint}
          className="rounded-full border border-border bg-background px-3.5 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-brand-muted hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {choice.label}
        </button>
      ))}
    </div>
  )
}

export function FlowHeader({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string
  subtitle: string
  onClose: () => void
  children?: React.ReactNode
}) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4 md:px-6">
      <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <Sparkles className="size-4" />
      </span>
      <div className="flex flex-col leading-tight">
        <span className="text-sm font-semibold text-foreground">{title}</span>
        <span className="text-xs text-muted-foreground">{subtitle}</span>
      </div>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  )
}
