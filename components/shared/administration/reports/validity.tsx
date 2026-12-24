'use client'

import type { PersonResult, ValidityCategory } from '@/lib/api/reports'
import { formatWhen } from '@/components/shared/governance/kit-page'

/**
 * Business Owner and Guest Sponsor validity, shown the same way in both reports: one status per pair in
 * four categories (Both valid, Invalid, Missing, Not checked), and each person's own result with the
 * time and source of the check behind it. "Not checked" is never shown as valid or invalid.
 */

const GOOD = '#127a2e'
const WARN = '#9a5b00'
const BAD = '#c03535'
const NEUTRAL = '#8a96a8'

export const CATEGORY_LABEL: Record<ValidityCategory, string> = {
  valid: 'Both valid',
  invalid: 'Invalid',
  missing: 'Missing',
  not_checked: 'Not checked',
}

/** The colour of a pair's status: no valid one is the most serious. */
export function validityColor(category: ValidityCategory | null | undefined, state?: string | null): string {
  if (category === 'valid') return GOOD
  if (category === 'invalid') return state === 'none-valid' ? BAD : WARN
  if (category === 'missing') return WARN
  return NEUTRAL
}

const PERSON_COLOR: Record<PersonResult['state'], string> = { valid: GOOD, invalid: BAD, missing: WARN, not_checked: NEUTRAL }

/** "3 invalid · 1 missing · 2 not checked": what an issue tile counts, and what it doesn't. */
export function validitySummary(groups: Record<ValidityCategory, number> | undefined): string {
  if (!groups) return ''
  const fmt = (n: number) => n.toLocaleString('en-GB')
  return `${fmt(groups.invalid)} invalid · ${fmt(groups.missing)} missing · ${fmt(groups.not_checked)} not checked`
}

/** Each person's result: who, their result, and when and how it was checked. */
export function PeopleValidity({ people }: { people: PersonResult[] }) {
  return (
    <span className="flex flex-col gap-1.5" data-testid="validity-people">
      {people.map((p) => (
        <span key={p.position} className="flex flex-col" data-testid="validity-person" data-state={p.state}>
          <span className="flex flex-wrap items-center gap-x-1.5">
            <span className="text-muted-foreground">{p.position}:</span>
            <span className="break-all">{p.upn ?? 'None named'}</span>
          </span>
          <span className="flex items-center gap-1.5 text-xs">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: PERSON_COLOR[p.state] }} />
            <span className="font-medium">{p.stateLabel}</span>
            {p.problem && <span className="text-muted-foreground">· {p.problem}</span>}
          </span>
          {p.state !== 'missing' && (
            <span className="text-xs text-muted-foreground">
              {p.checkedAt
                ? `${p.stale ? 'Last checked' : 'Checked'} ${formatWhen(p.checkedAt)}${p.source ? ` · ${p.source}` : ''}${p.stale ? ' · too old to rely on' : ''}`
                : 'No check recorded yet'}
            </span>
          )}
        </span>
      ))}
    </span>
  )
}
