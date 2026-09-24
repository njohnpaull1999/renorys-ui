import { Eye } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { CertificationState, RenewalState } from '@/lib/mock/site-lifecycle'

const pill =
  'inline-flex h-6 w-fit items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap'

const certStyles: Record<CertificationState, { wrap: string; dot: string }> = {
  Certified: { wrap: 'border-success-muted bg-success-muted/60 text-success', dot: 'bg-success' },
  'Due soon': {
    wrap: 'border-warning-muted bg-warning-muted/70 text-warning-foreground',
    dot: 'bg-warning',
  },
  Overdue: { wrap: 'border-destructive/20 bg-destructive/10 text-destructive', dot: 'bg-destructive' },
  'Not certified': {
    wrap: 'border-brand-muted bg-brand-muted/70 text-primary',
    dot: 'bg-primary',
  },
  'Not enrolled': { wrap: 'border-border bg-muted text-muted-foreground', dot: 'bg-muted-foreground' },
}

export function CertificationBadge({ state }: { state: CertificationState }) {
  const s = certStyles[state]
  return (
    <span className={cn(pill, s.wrap)}>
      <span className={cn('size-1.5 rounded-full', s.dot)} aria-hidden />
      {state}
    </span>
  )
}

const renewalStyles: Record<RenewalState, { wrap: string; dot: string }> = {
  Healthy: { wrap: 'border-success-muted bg-success-muted/60 text-success', dot: 'bg-success' },
  'Renewal due': {
    wrap: 'border-warning-muted bg-warning-muted/70 text-warning-foreground',
    dot: 'bg-warning',
  },
  'Lease expired': {
    wrap: 'border-destructive/20 bg-destructive/10 text-destructive',
    dot: 'bg-destructive',
  },
  Inactive: { wrap: 'border-teal-muted bg-teal-muted/70 text-teal', dot: 'bg-teal' },
  'No lease': { wrap: 'border-border bg-muted text-muted-foreground', dot: 'bg-muted-foreground' },
}

export function RenewalBadge({ state }: { state: RenewalState }) {
  const s = renewalStyles[state]
  return (
    <span className={cn(pill, s.wrap)}>
      <span className={cn('size-1.5 rounded-full', s.dot)} aria-hidden />
      {state}
    </span>
  )
}

/** States plainly what on the page is real and what is not. */
export function PreviewNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-brand-muted bg-brand-muted/40 px-3 py-2 text-xs text-foreground/80">
      <Eye className="mt-0.5 size-3.5 shrink-0 text-primary" />
      <p>{children}</p>
    </div>
  )
}

/** Buttons on these preview pages render but do nothing. */
export const PREVIEW_ONLY = 'Preview only — not connected to the governance service'
