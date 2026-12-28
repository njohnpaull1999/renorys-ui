'use client'

/**
 * Settings → Workspace locking (both themes; Service Administrators change it, others don't see it).
 *
 * - Temporary unlocks for an outstanding certification: the default length and the longest allowed.
 * - The Business Owner remediation period (invalid or missing owners) before the locking policy applies.
 * - The classification-change remediation period: after a change makes certification due at once,
 *   how long before the normal overdue escalation and locking apply.
 * - The Service Desk instructions Business Owners see, and are emailed, when their workspace is locked:
 *   formatted text with links and contact details. RENORYS has no ticketing system of its own: a ticket
 *   reference from the customer's Service Desk is asked for when a Service Administrator unlocks.
 *
 * Every change needs a reason and is audited by the service.
 */

import { useCallback, useEffect, useState } from 'react'

import { getLifecycleRuns, getLockSettings, saveLockSettings, type LifecycleRun, type LifecycleRuns, type LockSettings } from '@/lib/api/lifecycle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { RichTextEditor } from '@/components/shared/administration/rich-text-editor'
import { ServiceDeskInstructions } from '@/components/shared/lifecycle/lock-notice'
import { errorText, formatWhen } from '@/components/shared/governance/kit-page'
import { useUnsavedChanges } from '@/lib/unsaved-guard'

type Days = Pick<LockSettings, 'temporaryUnlockDays' | 'temporaryUnlockMaxDays' | 'ownerRemediationDays' | 'classificationRemediationDays'>

const DAY_FIELDS: { key: keyof Days; label: string; hint: string; max: (s: LockSettings) => number }[] = [
  { key: 'temporaryUnlockDays', label: 'Temporary unlock (default days)', hint: 'Offered when a Service Administrator unlocks a workspace with an outstanding certification, and used for an unlock found in SharePoint.', max: (s) => s.ceilingDays },
  { key: 'temporaryUnlockMaxDays', label: 'Temporary unlock (longest, days)', hint: 'The longest temporary unlock that may be chosen.', max: (s) => s.ceilingDays },
  { key: 'ownerRemediationDays', label: 'Business Owner replacement (days)', hint: 'How long a workspace with an invalid or missing Business Owner stays active before the locking policy applies.', max: (s) => s.ceilingDays },
  { key: 'classificationRemediationDays', label: 'Certification after a classification change (days)', hint: 'When a classification change makes certification due at once: how long before the normal overdue escalation and locking apply.', max: () => 90 },
]

export function LockSettingsSection() {
  const [saved, setSaved] = useState<LockSettings | null>(null)
  const [draft, setDraft] = useState<LockSettings | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback((signal?: AbortSignal) => {
    getLockSettings(signal)
      .then((s) => {
        setSaved(s)
        setDraft(s)
      })
      .catch((cause) => !signal?.aborted && setError(errorText(cause, "The locking settings couldn't be read.")))
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  const changed =
    !!saved &&
    !!draft &&
    (DAY_FIELDS.some((f) => draft[f.key] !== saved[f.key]) || draft.serviceDeskInstructions !== saved.serviceDeskInstructions)
  useUnsavedChanges('locking', 'Locking & Service Desk', changed)

  if (!saved?.canChange || !draft) return error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null
  const badDays = DAY_FIELDS.some((f) => !Number.isInteger(draft[f.key]) || draft[f.key] < 1 || draft[f.key] > f.max(saved))
  const defaultTooLong = draft.temporaryUnlockDays > draft.temporaryUnlockMaxDays

  const save = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const next = await saveLockSettings({
        temporaryUnlockDays: draft.temporaryUnlockDays,
        temporaryUnlockMaxDays: draft.temporaryUnlockMaxDays,
        ownerRemediationDays: draft.ownerRemediationDays,
        classificationRemediationDays: draft.classificationRemediationDays,
        serviceDeskInstructions: draft.serviceDeskInstructions,
        reason: reason.trim(),
      })
      setSaved(next)
      setDraft(next)
      setReason('')
      setMessage('Saved.')
    } catch (cause) {
      setError(errorText(cause, "The settings weren't saved."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col rounded-lg border border-border/70 bg-card shadow-xs" aria-label="Workspace locking" data-testid="lock-settings">
      <header className="flex flex-col gap-1 px-4 pt-3 pb-2">
        <h2 className="text-sm font-semibold">Workspace locking and Service Desk</h2>
        <p className="text-xs text-muted-foreground">
          Only Service Administrators unlock a workspace in RENORYS, against a ticket from your own Service Desk; your SharePoint support
          team may also unlock a site directly in Microsoft 365. An unlock while a certification or owner replacement is outstanding is
          temporary, and the workspace locks again automatically unless it is completed.
        </p>
      </header>
      <LifecycleRunsStatus />
      <div className="flex flex-col gap-4 border-t border-border/70 px-4 py-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {DAY_FIELDS.map((f) => (
            <label key={f.key} className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-foreground">{f.label}</span>
              <Input
                type="number"
                min={1}
                max={f.max(saved)}
                value={draft[f.key]}
                onChange={(e) => setDraft({ ...draft, [f.key]: Number(e.target.value) })}
                data-testid={`lock-settings-${f.key}`}
              />
              <span className="text-muted-foreground">{f.hint}</span>
            </label>
          ))}
        </div>
        {defaultTooLong && <p className="text-xs text-destructive">The default can’t be longer than the longest temporary unlock.</p>}
        <div className="flex flex-col gap-1">
          <span id="service-desk-label" className="text-xs font-medium">
            Service Desk instructions
          </span>
          <span className="text-xs text-muted-foreground">
            Shown to Business Owners when their workspace is locked, and in the locking emails ({'{{service_desk}}'}). Add your portal link,
            phone number or email address. With nothing here this is shown:
          </span>
          {!draft.serviceDeskInstructions && (
            <div className="rounded-md border border-dashed border-border/70 p-2 text-muted-foreground">
              <ServiceDeskInstructions html={saved.defaultInstructions} testId="service-desk-default" />
            </div>
          )}
          <RichTextEditor
            value={draft.serviceDeskInstructions}
            onChange={(html) => setDraft({ ...draft, serviceDeskInstructions: html })}
            labelId="service-desk-label"
            testId="service-desk-editor"
            minHeight={120}
          />
        </div>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          maxLength={500}
          aria-label="Reason for the change"
          placeholder="Why (at least 10 characters)"
          data-testid="lock-settings-reason"
        />
        {error && (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="text-xs text-success" role="status">
            {message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" disabled={busy || !changed} onClick={() => { setDraft(saved); setReason('') }} data-testid="section-discard">
            Discard
          </Button>
          <Button
            size="sm"
            disabled={busy || !changed || badDays || defaultTooLong || reason.trim().length < 10}
            onClick={() => void save()}
            data-testid="lock-settings-save"
          >
            Save
          </Button>
        </div>
      </div>
    </section>
  )
}

const STEP: Record<string, string> = {
  guests: 'guest lifecycle',
  workspaces: 'workspace renewals',
  owners: 'Business Owner checks',
  ownerRemediation: 'owner replacement deadlines',
  relock: 're-locking',
  reconcile: 'SharePoint lock reconciliation',
}

function describe(run: LifecycleRun | undefined): string {
  if (!run) return 'No run recorded yet.'
  const when = formatWhen(run.at)
  if (run.outcome === 'skipped') return `${when}: skipped, another run was in progress.`
  if (run.outcome === 'failed') return `${when}: failed (${run.failed.map((s) => STEP[s] ?? s).join(', ')}); the other steps ran.`
  return `${when}: completed in ${Math.max(1, Math.round(run.ms / 1000))} s.`
}

/** When re-locking, reconciliation and deadlines last ran, so an idle-time failure is visible here too. */
function LifecycleRunsStatus() {
  const [runs, setRuns] = useState<LifecycleRuns | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    getLifecycleRuns(controller.signal)
      .then(setRuns)
      .catch(() => undefined) // shown only to Service Administrators; nothing to say otherwise
    return () => controller.abort()
  }, [])
  if (!runs) return null
  const recentFailures = runs.runs.slice(0, 48).filter((r) => r.outcome === 'failed').length
  return (
    <div className="flex flex-col gap-1 border-t border-border/70 px-4 py-3 text-xs" data-testid="lifecycle-runs">
      <span className="font-medium text-foreground">Lifecycle processing</span>
      <span className="text-muted-foreground">
        Re-locking, SharePoint reconciliation and certification and owner deadlines run every 30 minutes on a schedule, and while RENORYS
        is in use. Each run is audited; a failure is reported to Service Administrators.
      </span>
      <span data-testid="lifecycle-runs-job">Scheduled: {describe(runs.last.job)}</span>
      <span data-testid="lifecycle-runs-api">While in use: {describe(runs.last.api)}</span>
      {recentFailures > 0 && (
        <span className="text-destructive" data-testid="lifecycle-runs-failures">
          {recentFailures} of the last {Math.min(48, runs.runs.length)} runs had a failed step.
        </span>
      )}
    </div>
  )
}
