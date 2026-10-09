'use client'
// Polaris Classic: the origin/master version of components/dashboard/ai-command-panel.tsx, kept for the Classic theme.

import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'

import { resolveIntent, suggestedActions } from '@/lib/intents'
import { useCurrentUser } from '@/hooks/use-current-user'
import { ConceptIcon } from '@/lib/icons'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/shared/page-header'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import type { LucideIcon } from 'lucide-react'

const actionIcons: Record<string, LucideIcon> = {
  'sa-create': ConceptIcon.create,
  'sa-manage': ConceptIcon.manage,
  'sa-review': ConceptIcon.accessReview,
  'sa-migrate': ConceptIcon.migration,
  'sa-gadd': ConceptIcon.template,
  'sa-five-arrows': ConceptIcon.template,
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

  const { user } = useCurrentUser()
  // No invented name when there is nobody to ask; the greeting just drops it.
  const firstName = user?.displayName.split(' ')[0] ?? null

  function submit() {
    const value = draft.trim()
    if (!value) return
    onStart(resolveIntent(value), value)
    setDraft('')
  }

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={firstName ? `${greeting}, ${firstName}` : greeting}
        description="Describe a task in plain language — create, manage, review or migrate a workspace. Every step is checked against your Microsoft 365 governance policies."
      />

      <Card>
        <CardContent className="flex flex-col gap-4">
          <InputGroup className="h-auto rounded-lg bg-background">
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
              placeholder="e.g. Create a Strictly Confidential GADD deal site for Project CloudAventa"
              aria-label="Describe a task"
              className="min-h-12 py-3"
            />
            <InputGroupAddon align="block-end" className="justify-between">
              <span className="text-xs text-muted-foreground">
                Enter to start · Shift+Enter for a new line
              </span>
              <InputGroupButton
                variant="default"
                size="sm"
                onClick={submit}
                disabled={!draft.trim()}
              >
                Start
                <ArrowUp data-icon="inline-end" />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground">Common tasks</span>
            <div className="flex flex-wrap gap-2">
              {suggestedActions.map((action) => {
                const Icon = actionIcons[action.id] ?? ConceptIcon.create
                return (
                  <Button
                    key={action.id}
                    variant="outline"
                    onClick={() => onStart(action.intent, action.label)}
                  >
                    <Icon data-icon="inline-start" className="text-muted-foreground" />
                    {action.label}
                  </Button>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
