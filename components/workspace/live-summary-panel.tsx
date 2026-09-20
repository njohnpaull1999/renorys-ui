'use client'

import { Check, Loader2, ShieldCheck, TriangleAlert, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import type {
  NamePreview,
  PolicyEvaluation,
  PolicyFinding,
  ProvisioningRequest,
  WorkspaceRequestBody,
  WorkspaceTypeSpec,
} from '@/lib/api/types'

/**
 * The governed workspace summary, populated from the service rather than from
 * the conversation script.
 *
 * Three things here are real in a way the scripted panel's were not: the
 * display name is composed by the same code that will provision the container,
 * the policy checklist is the service's verdict including the checks that
 * failed, and the provisioning steps are the actual run.
 */

interface Slot {
  label: string
  value: string | null | undefined
}

function buildSlots(
  body: WorkspaceRequestBody,
  preview: NamePreview | null,
  spec: WorkspaceTypeSpec | null,
): Slot[] {
  const slots: Slot[] = [
    { label: 'Workspace type', value: body.workspaceType },
    { label: 'Name', value: body.name },
    { label: 'Governed name', value: preview?.displayName || null },
    { label: 'Division', value: body.divisionCode },
    { label: 'Sensitivity', value: body.sensitivity },
    { label: 'Primary owner', value: body.primaryOwner },
    { label: 'Secondary owner', value: body.secondaryOwner },
    { label: 'External sharing', value: body.externalSharing },
  ]

  // Deal-specific slots only appear for the types that require them, so the
  // panel does not show permanently-empty rows for a plain SharePoint site.
  if (spec?.requiresDealCode) {
    slots.push({ label: 'Deal code', value: body.dealCode })
  }
  slots.push(
    { label: 'Template', value: spec?.templateName ?? body.templateId },
    { label: 'Site URL', value: preview?.siteUrl || null },
    { label: 'Access group', value: preview?.membersGroup || null },
  )
  if (spec) {
    slots.push({
      label: 'Retention',
      value: `${spec.retentionYears} years`,
    })
  }
  return slots
}

export function LiveSummaryPanel({
  body,
  preview,
  spec,
  evaluation,
  request,
}: {
  body: WorkspaceRequestBody
  preview: NamePreview | null
  spec: WorkspaceTypeSpec | null
  evaluation: PolicyEvaluation | null
  request: ProvisioningRequest | null
}) {
  const slots = buildSlots(body, preview, spec)
  const filled = slots.filter((s) => s.value).length
  const total = slots.length
  const pct = Math.round((filled / total) * 100)
  const complete = request?.status === 'Completed'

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
            Checked against policy by the governance service
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-6 py-5">
        <div className="mb-5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-muted-foreground">
              {complete ? 'Complete' : 'Completeness'}
            </span>
            <span className="tabular-nums text-muted-foreground">
              {filled}/{total}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                complete ? 'bg-success' : 'bg-primary',
              )}
              style={{ width: `${complete ? 100 : pct}%` }}
            />
          </div>
        </div>

        <dl className="flex flex-col">
          {slots.map((slot) => (
            <div
              key={slot.label}
              className="flex items-start justify-between gap-4 border-b border-border/60 py-2.5 last:border-b-0"
            >
              <dt className="text-xs font-medium text-muted-foreground">
                {slot.label}
              </dt>
              <dd
                className={cn(
                  'max-w-[60%] text-right text-sm break-words',
                  slot.value
                    ? 'font-medium text-foreground'
                    : 'text-muted-foreground/50',
                )}
              >
                {slot.value ? (
                  <span className="animate-in fade-in slide-in-from-bottom-1 duration-300">
                    {slot.value}
                  </span>
                ) : (
                  'Awaiting…'
                )}
              </dd>
            </div>
          ))}
        </dl>

        {evaluation && <PolicyChecklist evaluation={evaluation} />}

        {request && request.steps.some((s) => s.status !== 'Pending') && (
          <div className="mt-4 flex flex-col gap-2.5 rounded-lg border border-border bg-card p-4">
            <span className="mb-1 text-xs font-semibold tracking-wide text-foreground">
              Provisioning
            </span>
            {request.steps.map((step) => (
              <div
                key={step.key}
                className={cn(
                  'flex items-start gap-2.5 text-xs',
                  step.status === 'Pending'
                    ? 'text-muted-foreground/50'
                    : 'text-foreground',
                  step.status === 'Skipped' && 'text-warning-foreground',
                )}
              >
                <StepIcon status={step.status} />
                <div className="flex min-w-0 flex-col">
                  <span>{step.label}</span>
                  {step.detail && step.status !== 'Pending' && (
                    <span className="text-muted-foreground/70 break-words">
                      {step.detail}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}

function StepIcon({ status }: { status: string }) {
  if (status === 'Succeeded') {
    return (
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
        <Check className="size-2.5" />
      </span>
    )
  }
  if (status === 'Running') {
    return <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
  }
  if (status === 'Failed') {
    return (
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-destructive text-white">
        <X className="size-2.5" />
      </span>
    )
  }
  // A control that could not be applied. Distinct from Pending, which this
  // used to fall through to — a governance gap rendered as "not started yet"
  // is the one thing this panel must not do.
  if (status === 'Skipped') {
    return (
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
    )
  }
  return <span className="mt-0.5 size-4 shrink-0 rounded-full border border-border" />
}

/**
 * The full checklist, failures first.
 *
 * Passing checks are shown too — a requester should be able to see what
 * governance actually verified, not only what it rejected.
 */
function PolicyChecklist({ evaluation }: { evaluation: PolicyEvaluation }) {
  const failed = evaluation.findings.filter((f) => !f.passed)
  const passed = evaluation.findings.filter((f) => f.passed)

  return (
    <div className="mt-6 rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-foreground">
          Policy checks
        </span>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-[0.7rem] font-medium',
            evaluation.passed
              ? 'bg-success-muted text-success-foreground'
              : 'bg-destructive/10 text-destructive',
          )}
        >
          {evaluation.passed
            ? 'Passed'
            : `${evaluation.blockingCount} blocking`}
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {failed.map((finding) => (
          <FindingRow key={finding.ruleId} finding={finding} />
        ))}
        {passed.map((finding) => (
          <FindingRow key={finding.ruleId} finding={finding} />
        ))}
      </ul>
    </div>
  )
}

function FindingRow({ finding }: { finding: PolicyFinding }) {
  const blocking = !finding.passed && finding.severity === 'Blocking'
  const warning = !finding.passed && finding.severity === 'Warning'

  return (
    <li className="flex items-start gap-2 text-xs">
      <span
        className={cn(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full',
          finding.passed
            ? 'bg-success-muted text-success'
            : blocking
              ? 'bg-destructive/10 text-destructive'
              : 'bg-warning-muted text-warning-foreground',
        )}
      >
        {finding.passed ? (
          <Check className="size-3" />
        ) : blocking ? (
          <X className="size-3" />
        ) : (
          <TriangleAlert className="size-2.5" />
        )}
      </span>
      <div className="flex min-w-0 flex-col">
        <span
          className={cn(
            finding.passed
              ? 'text-muted-foreground'
              : blocking
                ? 'font-medium text-destructive'
                : 'font-medium text-warning-foreground',
          )}
        >
          {finding.title}
        </span>
        {!finding.passed && (
          <span className="text-muted-foreground break-words">
            {finding.detail}
          </span>
        )}
        {warning && (
          <span className="text-[0.7rem] text-muted-foreground/70">
            Warning — does not block provisioning
          </span>
        )}
      </div>
    </li>
  )
}
