import { Info } from 'lucide-react'

import { StatusIndicator, type Tone } from '@/components/shared/status'
import type { CertificationState, RenewalState } from '@/lib/mock/site-lifecycle'

const certTone: Record<CertificationState, Tone> = {
  Certified: 'success',
  'Due soon': 'warning',
  Overdue: 'danger',
  'Not certified': 'info',
  'Not enrolled': 'neutral',
}

export function CertificationBadge({ state }: { state: CertificationState }) {
  return (
    <StatusIndicator tone={certTone[state]} pill>
      {state}
    </StatusIndicator>
  )
}

const renewalTone: Record<RenewalState, Tone> = {
  Healthy: 'success',
  'Renewal due': 'warning',
  'Lease expired': 'danger',
  Inactive: 'neutral',
  'No lease': 'neutral',
}

export function RenewalBadge({ state }: { state: RenewalState }) {
  return (
    <StatusIndicator tone={renewalTone[state]} pill>
      {state}
    </StatusIndicator>
  )
}

/** States plainly what on the page is real and what is not. */
export function PreviewNotice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-xl border border-primary/15 bg-brand-muted/50 px-4 py-2.5 text-[13px] text-foreground/80"
    >
      <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <p>{children}</p>
    </div>
  )
}

/** Buttons on these preview pages render but do nothing. */
export const PREVIEW_ONLY = 'Preview only — not connected to the governance service'
