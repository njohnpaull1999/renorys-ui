// Polaris Classic: the origin/master version of components/governance/lifecycle-badges.tsx, kept for the Classic theme.
import { Eye } from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { ToneBadge, type Tone } from '@/components/classic/shared/status'
import type { CertificationState, RenewalState } from '@/lib/mock/site-lifecycle'

const certTone: Record<CertificationState, Tone> = {
  Certified: 'success',
  'Due soon': 'warning',
  Overdue: 'danger',
  'Not certified': 'info',
  'Not enrolled': 'neutral',
}

export function CertificationBadge({ state }: { state: CertificationState }) {
  return <ToneBadge tone={certTone[state]}>{state}</ToneBadge>
}

const renewalTone: Record<RenewalState, Tone> = {
  Healthy: 'success',
  'Renewal due': 'warning',
  'Lease expired': 'danger',
  Inactive: 'neutral',
  'No lease': 'neutral',
}

export function RenewalBadge({ state }: { state: RenewalState }) {
  return <ToneBadge tone={renewalTone[state]}>{state}</ToneBadge>
}

/** States plainly what on the page is real and what is not. */
export function PreviewNotice({ children }: { children: React.ReactNode }) {
  return (
    <Alert>
      <Eye aria-hidden />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

/** Buttons on these preview pages render but do nothing. */
export const PREVIEW_ONLY = 'Preview only — not connected to the governance service'
