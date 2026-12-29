'use client'

/**
 * Administration → Templates: the classifications a workspace template offers.
 *
 * Product owner, 21 Dec 2026. A Service Administrator chooses them per template (Strictly
 * Confidential for Microsoft Teams included), with a reason; "Restore default" brings back RENORYS's
 * built-in list. The creation conversation (both themes) offers exactly these, and the service
 * refuses any other, so the two can't disagree. Sharing, label and security rules are unchanged:
 * this only decides what a new workspace may be classified as. Others see the list read-only.
 * Shared by the Modern and Classic Templates pages.
 */

import { useEffect, useState } from 'react'

import { isApiConfigured } from '@/lib/api/client'
import {
  getTemplateClassifications,
  setTemplateClassifications,
  type TemplateClassification,
  type TemplateClassifications as Classifications,
} from '@/lib/api/governance'
import { errorText } from '@/components/shared/governance/kit-page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

export function TemplateClassificationsEditor({
  workspaceType,
  onChanged,
}: {
  workspaceType: string
  /** Called after a change, so the page can reload the workspace types it shows. */
  onChanged?: () => void
}) {
  const [data, setData] = useState<Classifications | null>(null)
  const [chosen, setChosen] = useState<string[] | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => {
    if (!isApiConfigured) return
    const controller = new AbortController()
    getTemplateClassifications(controller.signal)
      .then(setData)
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  const item: TemplateClassification | undefined = data?.items.find((i) => i.workspaceType === workspaceType)
  if (!data || !item) return null

  const editing = chosen ?? item.allowed
  const changed = chosen !== null && [...chosen].sort().join('|') !== [...item.allowed].sort().join('|')
  const reasonOk = reason.trim().length >= 10

  const save = async (allowed: string[] | null) => {
    setBusy(true)
    setError(null)
    setSaved(null)
    try {
      setData(await setTemplateClassifications(workspaceType, allowed, reason.trim()))
      setChosen(null)
      setReason('')
      setSaved(allowed === null ? 'Default restored.' : 'Saved. New requests offer these classifications.')
      onChanged?.()
    } catch (e) {
      setError(errorText(e, "Couldn't change the classifications."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-2" data-testid="template-classifications">
      <h4 className="text-sm font-medium text-foreground">Allowed classifications</h4>
      {!item.configurable ? (
        <p className="text-xs text-muted-foreground">
          Set automatically: workspaces of this type always have external guests, so they are labelled{' '}
          {item.guestSensitivity}.
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-1.5" aria-label={`Classifications ${workspaceType} offers`}>
            {item.options.map((o) => {
              const on = editing.includes(o)
              return (
                <li key={o}>
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <Checkbox
                      checked={on}
                      disabled={!data.canChange || busy}
                      onCheckedChange={(v) =>
                        setChosen(v ? item.options.filter((x) => x === o || editing.includes(x)) : editing.filter((x) => x !== o))
                      }
                      aria-label={o}
                      data-testid={`classification-${o}`}
                    />
                    {o}
                    {!item.default.includes(o) && <span className="text-xs text-muted-foreground">(not in the default)</span>}
                  </label>
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-muted-foreground">
            {item.customised ? `Changed from the default (${item.default.join(', ')})` : 'The RENORYS default'}
            {item.customised && item.updatedBy ? ` by ${item.updatedBy}` : ''}. A workspace with external guests is
            labelled {item.guestSensitivity} whatever is chosen here. Sharing and security rules still apply: Strictly
            Confidential workspaces can&apos;t be shared externally. Existing workspaces keep their classification.
          </p>
          {data.canChange && (changed || item.customised) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                className="h-8 w-64 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (at least 10 characters)"
                aria-label="Reason for the classification change"
              />
              {changed && (
                <Button size="sm" disabled={busy || !reasonOk || editing.length === 0} onClick={() => save(editing)}>
                  Save
                </Button>
              )}
              {changed && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setChosen(null)}>
                  Cancel
                </Button>
              )}
              {item.customised && !changed && (
                <Button size="sm" variant="outline" disabled={busy || !reasonOk} onClick={() => save(null)}>
                  Restore default
                </Button>
              )}
            </div>
          )}
          {editing.length === 0 && <p className="text-xs text-destructive">Choose at least one classification.</p>}
        </>
      )}
      {saved && <p className="text-xs text-success" role="status">{saved}</p>}
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
    </section>
  )
}
