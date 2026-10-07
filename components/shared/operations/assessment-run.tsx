'use client'

/**
 * Running an assessment (spec 21): the run form, the polling hooks and the
 * status banner, shared by the Pre-Migration Assessment and ROT detection pages.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { FileSearch, Play } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ProgressBar } from '@/components/shared/progress-bar'
import {
  Field,
  SourcePicker,
  emptySource,
  errorText,
  selectClass,
  sourceValue,
  type SourceValue,
} from '@/components/shared/operations/assessment-parts'
import { isApiConfigured } from '@/lib/api/client'
import {
  getAssessment,
  listAssessments,
  startAssessment,
  type Assessment,
  type AssessmentSummary,
} from '@/lib/api/assessment'

/** Hands the assessment being viewed to the ROT detection page. */
export const ROT_HANDOFF_KEY = 'polaris.rot.assessmentId'

export function handOffToRot(id: string) {
  try {
    sessionStorage.setItem(ROT_HANDOFF_KEY, id)
  } catch {
    // Storage blocked: the ROT page falls back to the latest assessment.
  }
}

/** Loads one assessment and polls it while it runs. */
export function useAssessment(id: string | null, onSettled?: () => void) {
  const [assessment, setAssessment] = useState<Assessment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const settled = useRef(onSettled)
  useEffect(() => {
    settled.current = onSettled
  }, [onSettled])

  useEffect(() => {
    if (!id || !isApiConfigured) {
      setAssessment(null)
      return
    }
    let stop = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const ctrl = new AbortController()
    const load = async () => {
      try {
        const a = await getAssessment(id, ctrl.signal)
        if (stop) return
        setAssessment(a)
        setError(null)
        if (a.status === 'Running') timer = setTimeout(load, 1200)
        else settled.current?.()
      } catch (e) {
        if (!stop) setError(errorText(e))
      }
    }
    setAssessment(null)
    load()
    return () => {
      stop = true
      ctrl.abort()
      if (timer) clearTimeout(timer)
    }
  }, [id])

  return { assessment, setAssessment, error }
}

export function useAssessmentHistory() {
  const [items, setItems] = useState<AssessmentSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    if (!isApiConfigured) return
    listAssessments()
      .then((list) => {
        setItems(list)
        setError(null)
      })
      .catch((e) => setError(errorText(e)))
  }, [])
  useEffect(reload, [reload])
  return { items, error, reload }
}

const YEARS = [1, 2, 3, 5, 7, 10]

/** Run form: source + obsolete threshold + Run. */
export function RunAssessmentForm({
  onStarted,
  runLabel = 'Run assessment',
}: {
  onStarted: (a: Assessment) => void
  runLabel?: string
}) {
  const [source, setSource] = useState<SourceValue>(emptySource)
  const [years, setYears] = useState(3)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const value = sourceValue(source)

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      onStarted(await startAssessment({ kind: source.kind, value }, years))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SourcePicker value={source} onChange={setSource} disabled={busy} />
      <div className="flex flex-wrap items-end gap-3">
        <Field
          label="Obsolete after"
          hint="Files not modified for longer than this are flagged as obsolete."
          className="w-48"
        >
          <select className={selectClass} value={years} onChange={(e) => setYears(Number(e.target.value))}>
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y} year{y === 1 ? '' : 's'}
              </option>
            ))}
          </select>
        </Field>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button onClick={run} disabled={busy || !value || !isApiConfigured} data-testid="run-assessment" />
            }
          >
            <Play /> {busy ? 'Starting…' : runLabel}
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            Reads the source&apos;s file inventory (read-only) and builds every assessment area. Nothing in the source is
            changed.
          </TooltipContent>
        </Tooltip>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>The assessment couldn&apos;t start</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

/** Running / failed / demo-data banners for one assessment. */
export function AssessmentStatusBanner({ assessment }: { assessment: Assessment }) {
  if (assessment.status === 'Running') {
    return (
      <Card size="sm">
        <CardContent className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium">Assessing {assessment.source.label}…</span>
            <span className="text-muted-foreground">{assessment.progress?.phase}</span>
          </div>
          <ProgressBar value={assessment.progress?.percent ?? 0} label="Assessment progress" />
        </CardContent>
      </Card>
    )
  }
  if (assessment.status === 'Failed') {
    return (
      <Alert variant="destructive">
        <AlertTitle>The assessment of {assessment.source.label} failed</AlertTitle>
        <AlertDescription>{assessment.error}</AlertDescription>
      </Alert>
    )
  }
  if (assessment.inventorySource === 'demo' || assessment.truncated) {
    return (
      <Alert>
        <FileSearch />
        <AlertTitle>{assessment.inventorySource === 'demo' ? 'Demo inventory' : 'Partial inventory'}</AlertTitle>
        <AlertDescription>{assessment.inventoryNote}</AlertDescription>
      </Alert>
    )
  }
  return null
}
