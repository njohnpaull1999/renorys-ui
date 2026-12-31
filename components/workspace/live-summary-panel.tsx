'use client'

import {
  Circle,
  CircleAlert,
  CircleCheck,
  CircleX,
  Loader2,
  Pencil,
  ShieldCheck,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type {
  NamePreview,
  PolicyEvaluation,
  PolicyFinding,
  ProvisioningRequest,
  WorkspaceRequestBody,
  WorkspaceTypeSpec,
} from '@/lib/api/types'
import { displayText } from '@/lib/branding'
import { WorkspaceTypeMark } from '@/components/shared/product-marks'
import { RuleIcon } from '@/components/workspace/rule-icon'
import { rotCleanupFor } from '@/lib/workspace-rules'
import { featureFlags } from '@/lib/config'
import { ANSWER_NAMES, SUMMARY_ANSWERS } from '@/lib/create-answers'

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

const yesNo = (v: boolean | null | undefined) => (v === true ? 'Yes' : v === false ? 'No' : null)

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
    { label: 'PII/GDPR data', value: body.personalData },
    { label: 'Primary owner', value: body.primaryOwner },
    { label: 'Secondary owner', value: body.secondaryOwner },
    ...(featureFlags.externalGuestsQuestionEnabled || body.externalGuestAccess
      ? [{ label: 'External guests', value: yesNo(body.externalGuestAccess) }]
      : []),
    // With guests: existing guests only, unless partner domains were named (admin setting).
    ...(body.externalGuestAccess
      ? [{
          label: 'Guest access policy',
          value: body.guestDomains?.length ? `Approved domains: ${body.guestDomains.join(', ')}` : 'Existing guests only',
        }]
      : []),
    ...(featureFlags.aiReadyQuestionEnabled ? [{ label: 'AI-ready', value: yesNo(body.aiReady) }] : []),
    { label: 'File archiving', value: yesNo(body.fileArchiving) },
  ]
  // An AI-ready workspace carries a recurring ROT cleanup requirement (from the spec).
  const rot = rotCleanupFor(spec, body.aiReady)
  if (rot) slots.push({ label: 'ROT cleanup', value: rot })

  // Deal-specific slots only appear for the types that require them, so the
  // panel does not show permanently-empty rows for a plain SharePoint site.
  if (spec?.requiresDealCode) {
    slots.push({ label: 'Deal code', value: body.dealCode })
  }
  slots.push(
    { label: 'Template', value: spec?.templateName ?? body.templateId },
    { label: 'Site URL', value: preview?.siteUrl || (preview?.siteUrlPattern ? `${preview.siteUrlPattern} (numbered when created)` : null) },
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
  editable = [],
  onEdit,
}: {
  body: WorkspaceRequestBody
  preview: NamePreview | null
  spec: WorkspaceTypeSpec | null
  evaluation: PolicyEvaluation | null
  request: ProvisioningRequest | null
  /** The questions whose answers can be changed now. */
  editable?: string[]
  onEdit?: (key: string) => void
}) {
  const slots = buildSlots(body, preview, spec)
  const filled = slots.filter((s) => s.value).length
  const total = slots.length
  const pct = Math.round((filled / total) * 100)
  const complete = request?.status === 'Completed'

  return (
    <aside className="flex h-full flex-col overflow-auto p-4">
      <div className="flex flex-col gap-4">
        <section aria-label="Live summary" className="flex flex-col rounded-xl border border-border/70 bg-card shadow-xs">
          <header className="flex items-center gap-3 border-b border-border/70 px-4 py-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-muted text-primary" aria-hidden>
              <ShieldCheck className="size-5" />
            </span>
            <div className="flex flex-col">
              <span className="text-base font-semibold text-foreground">Live summary</span>
              <span className="text-xs text-muted-foreground">Checked against policy by the governance service</span>
            </div>
          </header>

          <div className="flex flex-col gap-2 px-4 pt-3.5">
            <div className="flex items-center justify-between text-[13px] font-medium text-foreground">
              {complete ? 'Complete' : 'Completeness'}
              <span className="tabular-nums text-muted-foreground">
                {filled}/{total}
              </span>
            </div>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Request completeness"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={complete ? total : filled}
            >
              <div
                className={cn('h-full rounded-full transition-all duration-500', complete ? 'bg-success' : 'bg-primary')}
                style={{ width: `${complete ? 100 : pct}%` }}
              />
            </div>
          </div>

          <dl className="flex flex-col px-4 py-2.5">
            {slots.map((slot) => (
              <div
                key={slot.label}
                className="flex items-start justify-between gap-4 border-b border-border/50 py-2 last:border-b-0"
              >
                <dt className="shrink-0 text-[13px] text-muted-foreground">{slot.label}</dt>
                <dd
                  className={cn(
                    'flex min-w-0 max-w-[62%] items-center justify-end gap-1.5 text-right text-[13px] [overflow-wrap:anywhere]',
                    slot.value ? 'font-medium text-foreground' : 'text-muted-foreground/60',
                  )}
                >
                  {slot.value ? (
                    <span className="flex min-w-0 items-center gap-1.5 animate-in fade-in slide-in-from-bottom-1 duration-300">
                      {slot.label === 'Workspace type' && (
                        <WorkspaceTypeMark type={slot.value} className="size-4 shrink-0" aria-hidden />
                      )}
                      {slot.value}
                    </span>
                  ) : (
                    'Awaiting…'
                  )}
                  {onEdit && editable.includes(SUMMARY_ANSWERS[slot.label]) && (
                    <button
                      type="button"
                      onClick={() => onEdit(SUMMARY_ANSWERS[slot.label])}
                      aria-label={`Change the ${ANSWER_NAMES[SUMMARY_ANSWERS[slot.label]]}`}
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <Pencil className="size-3" aria-hidden />
                    </button>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {preview?.conflicts?.length ? (
            <div
              role="alert"
              data-testid="name-conflicts"
              className="mx-4 mb-3.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive [overflow-wrap:anywhere]"
            >
              <p className="font-medium">This name can’t be used</p>
              <ul className="mt-1 list-disc pl-4">
                {preview.conflicts.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted-foreground">
                Choose another name. It’s checked again, against Microsoft 365, before anything is created.
              </p>
            </div>
          ) : null}
        </section>

        {evaluation && <PolicyChecklist evaluation={evaluation} />}

        {request && request.steps.some((s) => s.status !== 'Pending') && (
          <section aria-label="Provisioning" className="flex flex-col gap-2.5 rounded-xl border border-border/70 bg-card p-4 shadow-xs">
            <span className="mb-1 text-base font-semibold text-foreground">Provisioning</span>
            {request.steps.map((step) => (
              <div
                key={step.key}
                className={cn(
                  'flex items-start gap-2.5 text-[13px]',
                  step.status === 'Pending' ? 'text-muted-foreground/50' : 'text-foreground',
                  step.status === 'Skipped' && 'text-warning-foreground',
                )}
              >
                <StepIcon status={step.status} />
                <div className="flex min-w-0 flex-col">
                  <span>{displayText(step.label)}</span>
                  {step.detail && step.status !== 'Pending' && (
                    <span className="text-xs break-words text-muted-foreground">{displayText(step.detail)}</span>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </aside>
  )
}

function StepIcon({ status }: { status: string }) {
  if (status === 'Succeeded') {
    return <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-label="Succeeded" />
  }
  if (status === 'Running') {
    return <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
  }
  if (status === 'Failed') {
    return <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="Failed" />
  }
  // A control that could not be applied. Distinct from Pending, which this
  // used to fall through to — a governance gap rendered as "not started yet"
  // is the one thing this panel must not do.
  if (status === 'Skipped') {
    return (
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-label="Not applied" />
    )
  }
  return <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" aria-label="Pending" />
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
    <section aria-label="Policy checks" className="flex flex-col rounded-xl border border-border/70 bg-card shadow-xs">
      <header className="flex items-center gap-3 border-b border-border/70 px-4 py-3.5">
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full',
            evaluation.passed ? 'bg-success-muted text-success' : 'bg-destructive-muted text-destructive',
          )}
          aria-hidden
        >
          <ShieldCheck className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-semibold text-foreground">Policy checks</span>
          <span className="text-xs text-muted-foreground">Validated again as you answer each question</span>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold',
            evaluation.passed ? 'bg-success-muted text-success' : 'bg-destructive-muted text-destructive',
          )}
        >
          {evaluation.passed ? 'Passed' : `${evaluation.blockingCount} blocking`}
        </span>
      </header>
      <ul className="flex flex-col px-4 py-1.5">
        {failed.map((finding) => (
          <FindingRow key={finding.ruleId} finding={finding} />
        ))}
        {passed.map((finding) => (
          <FindingRow key={finding.ruleId} finding={finding} />
        ))}
      </ul>
    </section>
  )
}

function FindingRow({ finding }: { finding: PolicyFinding }) {
  const blocking = !finding.passed && finding.severity === 'Blocking'
  const warning = !finding.passed && finding.severity === 'Warning'

  return (
    <li className="flex items-start gap-2.5 border-b border-border/50 py-2 text-[13px] last:border-b-0">
      <RuleIcon
        ruleId={finding.ruleId}
        className={cn('mt-0.5', blocking ? 'text-destructive' : warning ? 'text-warning' : 'text-primary')}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className={cn(finding.passed ? 'text-foreground/85' : 'font-medium text-foreground')}>{finding.title}</span>
        {!finding.passed && (
          <span className="text-xs break-words text-muted-foreground">{displayText(finding.detail)}</span>
        )}
        {warning && (
          <span className="text-xs text-muted-foreground/80">Warning — does not block provisioning</span>
        )}
      </div>
      {finding.passed ? (
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-label="Passed" />
      ) : blocking ? (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive-muted px-2 py-0.5 text-xs font-semibold text-destructive">
          <CircleX className="size-3.5" aria-hidden />
          Blocking
        </span>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-muted px-2 py-0.5 text-xs font-semibold text-warning-foreground">
          <CircleAlert className="size-3.5" aria-hidden />
          Warning
        </span>
      )}
    </li>
  )
}
