'use client'

import { Check, Loader2, ShieldCheck, Sparkles } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { FlowScript } from '@/components/workspace/flow-scripts'

export type FlowStatus = 'collecting' | 'ready' | 'provisioning' | 'done'

export function WorkspaceSummaryPanel({
  script,
  summary,
  status,
  provisioningIndex,
}: {
  script: FlowScript
  summary: Record<string, string>
  status: FlowStatus
  provisioningIndex: number
}) {
  const filled = script.slots.filter((s) => summary[s.key]).length
  const total = script.slots.length
  const pct = Math.round((filled / total) * 100)

  return (
    <aside className="flex h-full flex-col bg-muted/40">
      <div className="flex items-center gap-2 border-b border-border px-6 py-4">
        <span className="flex size-7 items-center justify-center rounded-md bg-teal-muted text-teal-foreground">
          <ShieldCheck className="size-4" />
        </span>
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-foreground">
            Live summary
          </span>
          <span className="text-xs text-muted-foreground">
            Updated as you go · policy-aware
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-6 py-5">
        {/* completeness */}
        <div className="mb-5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-muted-foreground">
              {status === 'done' ? 'Complete' : 'Completeness'}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {filled}/{total}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                status === 'done' ? 'bg-success' : 'bg-primary',
              )}
              style={{ width: `${status === 'done' ? 100 : pct}%` }}
            />
          </div>
        </div>

        {/* slots */}
        <dl className="flex flex-col">
          {script.slots.map((slot) => {
            const value = summary[slot.key]
            return (
              <div
                key={slot.key}
                className="flex items-start justify-between gap-4 border-b border-border/60 py-2.5 last:border-b-0"
              >
                <dt className="text-xs font-medium text-muted-foreground">
                  {slot.label}
                </dt>
                <dd
                  className={cn(
                    'max-w-[60%] text-right text-sm',
                    value
                      ? 'font-medium text-foreground'
                      : 'text-muted-foreground/50',
                  )}
                >
                  {value ? (
                    <span className="animate-in fade-in slide-in-from-bottom-1 duration-300">
                      {value}
                    </span>
                  ) : (
                    'Awaiting…'
                  )}
                </dd>
              </div>
            )
          })}
        </dl>

        {/* policy checks */}
        {(status === 'ready' || status === 'provisioning' || status === 'done') && (
          <div className="mt-6 rounded-lg border border-border bg-card p-4">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="size-3.5 text-primary" />
              <span className="text-xs font-semibold tracking-wide text-foreground">
                Policy checks
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {script.policyChecks.map((check) => (
                <li
                  key={check}
                  className="flex items-center gap-2 text-xs text-muted-foreground"
                >
                  <span className="flex size-4 items-center justify-center rounded-full bg-success-muted text-success">
                    <Check className="size-3" />
                  </span>
                  {check}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* provisioning */}
        {status === 'provisioning' && (
          <div className="mt-4 flex flex-col gap-2.5 rounded-lg border border-border bg-card p-4">
            {script.provisioningSteps.map((step, i) => {
              const state =
                i < provisioningIndex
                  ? 'done'
                  : i === provisioningIndex
                    ? 'active'
                    : 'pending'
              return (
                <div
                  key={step}
                  className={cn(
                    'flex items-center gap-2.5 text-xs',
                    state === 'pending'
                      ? 'text-muted-foreground/50'
                      : 'text-foreground',
                  )}
                >
                  {state === 'done' ? (
                    <span className="flex size-4 items-center justify-center rounded-full bg-success text-success-foreground">
                      <Check className="size-2.5" />
                    </span>
                  ) : state === 'active' ? (
                    <Loader2 className="size-4 animate-spin text-primary" />
                  ) : (
                    <span className="size-4 rounded-full border border-border" />
                  )}
                  {step}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </aside>
  )
}
