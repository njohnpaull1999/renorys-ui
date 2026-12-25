'use client'

/**
 * Reclassify a workspace (both themes): a Business Owner asks for its classification to change.
 *
 * Shows each classification its template allows, what the change does (the new name suffix, the site
 * address unchanged, the sensitivity label, Strictly Confidential internal-only) and what happens to
 * its certification: the new classification's interval from the last certification (or creation),
 * never restarted; if that has already passed, certification is required at once, with a remediation
 * period before the overdue policies apply. Raised for approval as any governed change; applied in
 * Microsoft 365 once approved.
 */

import { useEffect, useState } from 'react'

import { getClassificationOptions, requestClassificationChange, type ClassificationOptions } from '@/lib/api/renspace'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { errorText } from '@/components/shared/governance/kit-page'

function day(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function ReclassifyDialog({
  workspaceId,
  open,
  onOpenChange,
  onRequested,
}: {
  workspaceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onRequested?: () => void
}) {
  const [data, setData] = useState<ClassificationOptions | null>(null)
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setData(null)
    setError(null)
    setDone(null)
    setTo('')
    setReason('')
    getClassificationOptions(workspaceId, controller.signal)
      .then(setData)
      .catch((cause) => !controller.signal.aborted && setError(errorText(cause, "The classifications couldn't be read.")))
    return () => controller.abort()
  }, [open, workspaceId])

  const choice = data?.choices.find((c) => c.value === to)
  const blocked = !!choice && choice.problems.length > 0

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const req = await requestClassificationChange(workspaceId, to, reason.trim())
      setDone(`Asked for approval (${req.id}). Nothing changes until it is approved; you'll be told when it is applied.`)
      onRequested?.()
    } catch (cause) {
      setError(errorText(cause, "The change couldn't be asked for."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" data-testid="reclassify-dialog">
        <DialogHeader>
          <DialogTitle>Change classification</DialogTitle>
          <DialogDescription>
            {data ? `${data.name} is ${data.current}.` : ''} The change is approved as any governed change, then applied in Microsoft 365:
            sensitivity label, name suffix (the site address doesn’t change) and the classification’s sharing settings.
          </DialogDescription>
        </DialogHeader>
        {!data && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
        {data && data.pending && (
          <p className="text-sm" data-testid="reclassify-pending">
            A classification change is already waiting for approval ({data.pending}).
          </p>
        )}
        {data && !data.pending && !done && (
          <div className="flex flex-col gap-3 text-sm">
            {data.choices.length === 0 && <p className="text-muted-foreground">Its template allows no other classification.</p>}
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">New classification</legend>
              {data.choices.map((c) => (
                <label
                  key={c.value}
                  className="flex cursor-pointer flex-col gap-1 rounded-md border border-border p-3 has-[:checked]:border-primary"
                  data-testid="reclassify-choice"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <input type="radio" name="classification" value={c.value} checked={to === c.value} onChange={() => setTo(c.value)} />
                    {c.value} ({c.code}) → {c.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {c.certification.elapsed
                      ? `Certification required at once: ${c.certification.interval} from the ${c.certification.baseKind} has passed. The workspace stays active; the overdue policies apply after ${c.certification.remediationDays} days.`
                      : `Next certification due ${day(c.certification.due)} (${c.certification.interval} from the ${c.certification.baseKind}).`}
                    {c.value === 'Strictly Confidential' ? ' Sharing is set to people in the organisation only.' : ''}
                  </span>
                  {c.problems.length > 0 && (
                    <span className="text-xs text-destructive">{c.problems.join(' ')}</span>
                  )}
                </label>
              ))}
            </fieldset>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={2000}
              aria-label="Why"
              placeholder="Why the classification should change (at least 10 characters)"
              data-testid="reclassify-reason"
            />
          </div>
        )}
        {done && (
          <p className="text-sm text-success" role="status" data-testid="reclassify-done">
            {done}
          </p>
        )}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {done ? 'Close' : 'Cancel'}
          </Button>
          {!done && data && !data.pending && (
            <Button
              onClick={() => void submit()}
              disabled={busy || !to || blocked || reason.trim().length < 10 || !data.canRequest}
              data-testid="reclassify-submit"
            >
              Ask for approval
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
