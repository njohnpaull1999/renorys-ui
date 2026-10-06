'use client'

import { useState } from 'react'
import { ChevronDown, Loader2 } from 'lucide-react'

import { ApiError, setPersonalData } from '@/lib/api/client'
import type { ApiWorkspace, PersonalData } from '@/lib/api/types'
import { Button } from '@/components/ui/button'
import { ToneBadge, type Tone } from '@/components/shared/status'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const ANSWERS: PersonalData[] = ['Yes', 'No', 'Do not know']

// Amber where personal data is (or may be) present, so it stands out in a list.
const TONE: Record<PersonalData, Tone> = { Yes: 'warning', 'Do not know': 'warning', No: 'neutral' }

/** The PII/GDPR answer at a glance: headers and tables. */
export function PersonalDataBadge({
  value,
  label = true,
}: {
  value: PersonalData | null | undefined
  /** Prefix "PII/GDPR:" (off in a column already headed PII/GDPR). */
  label?: boolean
}) {
  const text = value ?? 'Not recorded'
  return (
    <ToneBadge tone={value ? TONE[value] : 'neutral'}>
      {label ? `PII/GDPR: ${text}` : text}
    </ToneBadge>
  )
}

/**
 * "Will the workspace contain PII/GDPR information?" on Manage Workspace.
 *
 * Owners can set or change the answer, which matters for workspaces created
 * before the create flow asked it; everyone else sees it read-only. A
 * workspace that was never asked reads "Not recorded".
 */
export function PersonalDataField({
  workspace,
  canEdit,
  onUpdated,
}: {
  workspace: ApiWorkspace
  canEdit: boolean
  onUpdated: (updated: ApiWorkspace) => void
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const current = workspace.personalData ?? null

  if (!canEdit) return <>{current ?? 'Not recorded'}</>

  const choose = async (answer: PersonalData) => {
    if (answer === current) return
    setSaving(true)
    setError(null)
    try {
      onUpdated(await setPersonalData(workspace.id, answer))
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'The answer could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              disabled={saving}
              aria-label="Will the workspace contain PII/GDPR information?"
              data-testid="personal-data-trigger"
            />
          }
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          {current ?? 'Not recorded'}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {ANSWERS.map((answer) => (
            <DropdownMenuItem key={answer} onClick={() => choose(answer)}>
              {answer}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <span className="truncate text-xs text-destructive">{error}</span>}
    </span>
  )
}
