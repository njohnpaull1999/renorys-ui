'use client'

import { ArrowRight } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { DataSourceBanner } from '@/components/shared/data-source'
import { PageHeader } from '@/components/shared/page-header'
import { RenorysMark } from '@/components/shared/polaris-mark'

/**
 * Create a workspace: the entry to a new request. The button opens the
 * guided conversation, which asks for the workspace type first (with each
 * type's mark), then configuration, owners and review. The governance
 * service checks every answer as it is given.
 */
export function CreateWorkspacePage({
  onStart,
}: {
  /** Opens the guided flow; a type is passed only when one was already chosen. */
  onStart: (workspaceType?: string) => void
  onBack?: () => void
}) {
  return <StartRequest onStart={() => onStart()} />
}

/** What every request goes through, each with its illustration (public/brand/workspace-request). */
const ASSURANCES = [
  { label: 'Governed', icon: '/brand/workspace-request/governed.png' },
  { label: 'Policy checked', icon: '/brand/workspace-request/policy-checked.png' },
  { label: 'Approval controlled', icon: '/brand/workspace-request/approval-controlled.png' },
]

/**
 * The entry to a new request: what happens, and one button. Choosing the type
 * comes next.
 */
function StartRequest({ onStart }: { onStart: () => void }) {
  return (
    <div className="flex-1 overflow-auto">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 md:px-8">
        <PageHeader
          title="Create a workspace"
          description="Create a governed workspace using your organisation's policies."
        />
        <DataSourceBanner />
        <section
          aria-label="New workspace request"
          className="flex flex-col items-center gap-4 rounded-2xl border border-border/70 bg-linear-to-b from-brand-muted/60 via-card to-card px-6 py-8 text-center shadow-xs"
        >
          <span
            className="flex size-16 items-center justify-center rounded-2xl bg-brand-muted shadow-xs" // design-ok: brand mark tile, as in the design
            aria-hidden
          >
            <RenorysMark tone="light" className="size-10" /> {/* design-ok: brand mark */}
          </span>
          <div className="flex max-w-2xl flex-col gap-1.5">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">New workspace request</h2>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Answer a few questions about type, sensitivity and ownership. RENORYS composes the governed name,
              checks policy and provisions the workspace after any required approval.
            </p>
          </div>
          <Button size="lg" className="h-11 px-6 text-[15px]" onClick={onStart} data-testid="start-workspace-request">
            Start workspace request
            <ArrowRight data-icon="inline-end" aria-hidden />
          </Button>
          <ul className="mt-1 flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-base text-foreground">
            {ASSURANCES.map(({ label, icon }, i) => (
              <li
                key={label}
                className={cn('flex items-center gap-3', i > 0 && 'sm:border-l sm:border-border/70 sm:pl-8')}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- static brand illustration */}
                <img src={icon} alt="" width={64} height={64} className="size-16 shrink-0 object-contain" />
                {label}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
