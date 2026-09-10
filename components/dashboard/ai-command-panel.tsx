'use client'

import { useEffect, useState } from 'react'
import {
  ArrowUp,
  LayoutGrid,
  Plus,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  ArrowLeftRight,
} from 'lucide-react'

import { currentUser, suggestedActions } from '@/lib/mock-data'
import { getMe } from '@/lib/api/client'
import { useApi } from '@/hooks/use-api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import { resolveIntent } from '@/components/workspace/flow-scripts'
import type { LucideIcon } from 'lucide-react'

const actionIcons: Record<string, LucideIcon> = {
  'sa-create': Plus,
  'sa-manage': SlidersHorizontal,
  'sa-review': ShieldCheck,
  'sa-migrate': ArrowLeftRight,
  'sa-gadd': LayoutGrid,
  'sa-five-arrows': LayoutGrid,
}

export function AICommandPanel({
  onStart,
}: {
  onStart: (intent: string, prompt: string) => void
}) {
  const [draft, setDraft] = useState('')
  const [greeting, setGreeting] = useState('Welcome back')

  useEffect(() => {
    const h = new Date().getHours()
    setGreeting(
      h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening',
    )
  }, [])

  // Falls back to the sample user only when there is no service to ask.
  const { data: me } = useApi(getMe)
  const firstName = (me?.displayName ?? currentUser.name).split(' ')[0]

  function submit() {
    const value = draft.trim()
    if (!value) return
    onStart(resolveIntent(value), value)
    setDraft('')
  }

  return (
    <section className="relative overflow-hidden rounded-2xl border border-border bg-card">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{
          background:
            'radial-gradient(120% 120% at 100% 0%, color-mix(in oklch, var(--primary) 10%, transparent) 0%, transparent 55%)',
        }}
        aria-hidden
      />
      <div className="relative flex flex-col gap-5 p-6 md:p-8">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Sparkles className="size-3.5" />
            </span>
            <span className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
              Polaris Command
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance text-foreground md:text-3xl">
            {greeting}, {firstName}. What would you like to do?
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Describe a task in plain language — create, manage, review or migrate
            a workspace. Polaris runs every step against your Microsoft 365
            governance policies.
          </p>
        </div>

        <InputGroup className="h-auto rounded-xl border-border bg-background shadow-sm">
          <InputGroupTextarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault()
                submit()
              }
            }}
            placeholder="e.g. Create a Strictly Confidential GADD deal site for Project Northwind"
            className="min-h-12 py-3 text-[0.95rem]"
          />
          <InputGroupAddon align="block-end" className="justify-between">
            <span className="text-xs text-muted-foreground">
              Press Enter to start · Shift+Enter for a new line
            </span>
            <InputGroupButton
              variant="default"
              size="sm"
              onClick={submit}
              disabled={!draft.trim()}
            >
              Start
              <ArrowUp className="size-3.5" />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>

        <div className="flex flex-col gap-2.5">
          <span className="text-xs font-medium text-muted-foreground">
            Or start from a common action
          </span>
          <div className="flex flex-wrap gap-2">
            {suggestedActions.map((action) => {
              const Icon = actionIcons[action.id] ?? Sparkles
              return (
                <button
                  key={action.id}
                  onClick={() =>
                    onStart(resolveIntent(action.label), action.label)
                  }
                  className={cn(
                    'group inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition-all',
                    'hover:border-primary/40 hover:bg-brand-muted hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  )}
                >
                  <Icon className="size-4 text-muted-foreground group-hover:text-primary" />
                  {action.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
