'use client'

/**
 * AI-Driven ROT Detection (spec 21): redundant, obsolete and trivial content
 * from an assessment, with an explainable reason per item and a decision
 * (reviewed / keep / remediate later) recorded and audited per item.
 *
 * Recommendations only — there is no delete action anywhere on this page.
 */

import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Bookmark, Check, Clock, Undo2 } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Panel } from '@/components/shared/panel'
import { Stat } from '@/components/shared/stat'
import { StatusIndicator, ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  Field,
  Hint,
  NoDeletionNote,
  errorText,
  formatDate,
  formatDateTime,
  selectClass,
} from '@/components/shared/operations/assessment-parts'
import {
  AssessmentStatusBanner,
  ROT_HANDOFF_KEY,
  RunAssessmentForm,
  useAssessment,
  useAssessmentHistory,
} from '@/components/shared/operations/assessment-run'
import { isApiConfigured } from '@/lib/api/client'
import {
  decideRot,
  formatBytes,
  type RotCategory,
  type RotConfidence,
  type RotDecision,
  type RotItem,
} from '@/lib/api/assessment'

const CATEGORY_HELP: Record<RotCategory, string> = {
  Redundant: 'Duplicates and copies: identical content, “Copy of”, “(1)”, “final final”.',
  Obsolete: 'Not modified for longer than the threshold, or superseded by a later version.',
  Trivial: 'Empty, temporary, system and shortcut files, and tiny placeholders.',
}

const confidenceTone: Record<RotConfidence, Tone> = { High: 'danger', Medium: 'warning', Low: 'neutral' }

const DECISIONS: { value: RotDecision; label: string; icon: typeof Check; help: string }[] = [
  { value: 'reviewed', label: 'Reviewed', icon: Check, help: 'You have looked at it; no decision yet.' },
  { value: 'keep', label: 'Keep', icon: Bookmark, help: 'Not ROT — keep it and migrate it.' },
  {
    value: 'remediate-later',
    label: 'Remediate later',
    icon: Clock,
    help: 'Agreed as ROT — to be removed or archived in the source by its owner.',
  },
]

const decisionLabel: Record<RotDecision, string> = {
  reviewed: 'Reviewed',
  keep: 'Keep',
  'remediate-later': 'Remediate later',
}
const decisionTone: Record<RotDecision, Tone> = { reviewed: 'info', keep: 'success', 'remediate-later': 'warning' }

const PAGE = 100

function readHandoff(): string | null {
  try {
    const id = sessionStorage.getItem(ROT_HANDOFF_KEY)
    if (id) sessionStorage.removeItem(ROT_HANDOFF_KEY)
    return id
  } catch {
    return null
  }
}

export function RotDetectionPage({ navigate }: { navigate: Navigate }) {
  const history = useAssessmentHistory()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { assessment, setAssessment, error } = useAssessment(selectedId, history.reload)

  const [category, setCategory] = useState<'all' | RotCategory>('all')
  const [confidence, setConfidence] = useState<'all' | RotConfidence>('all')
  const [decisionFilter, setDecisionFilter] = useState<'all' | 'open' | RotDecision>('all')
  const [query, setQuery] = useState('')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [limit, setLimit] = useState(PAGE)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // An assessment handed over from the Pre-Migration Assessment page, else the latest completed one.
  useEffect(() => {
    if (selectedId !== null || !history.items) return
    const handed = readHandoff()
    const latest = history.items.find((a) => a.status === 'Completed') ?? history.items[0]
    setSelectedId(handed ?? latest?.id ?? null)
  }, [history.items, selectedId])

  useEffect(() => {
    setChecked(new Set())
    setLimit(PAGE)
  }, [selectedId, category, confidence, decisionFilter, query])

  const decisions = assessment?.decisions ?? {}
  const items = useMemo(() => assessment?.rot?.items ?? [], [assessment])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((i) => {
      const d = decisions[i.id]?.decision
      if (category !== 'all' && i.category !== category) return false
      if (confidence !== 'all' && i.confidence !== confidence) return false
      if (decisionFilter === 'open' && d) return false
      if (decisionFilter !== 'all' && decisionFilter !== 'open' && d !== decisionFilter) return false
      if (q && !`${i.name} ${i.path} ${i.reason}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [items, decisions, category, confidence, decisionFilter, query])

  const summary = assessment?.rot?.summary
  const filteredBytes = filtered.reduce((n, i) => n + i.size, 0)
  const agreedBytes = items.filter((i) => decisions[i.id]?.decision === 'remediate-later').reduce((n, i) => n + i.size, 0)
  const decided = items.filter((i) => decisions[i.id]).length

  const decide = async (ids: string[], decision: RotDecision | null) => {
    if (!assessment || ids.length === 0) return
    setSaving(true)
    setSaveError(null)
    try {
      setAssessment(await decideRot(assessment.id, ids, decision))
      setChecked(new Set())
    } catch (e) {
      setSaveError(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const shown = filtered.slice(0, limit)
  const allShownChecked = shown.length > 0 && shown.every((i) => checked.has(i.id))
  const completed = history.items?.filter((a) => a.status === 'Completed') ?? []

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">AI-Driven ROT Detection</h1>
          <p className="text-sm text-muted-foreground">
            Find redundant, obsolete and trivial content before it is migrated — every recommendation explains why.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => navigate('migration-assessment')}>
          Pre-Migration Assessment <ArrowRight />
        </Button>
      </div>

      <NoDeletionNote />

      {!isApiConfigured && (
        <Alert>
          <AlertTitle>No API configured</AlertTitle>
          <AlertDescription>Set NEXT_PUBLIC_POLARIS_API_URL to run ROT detection.</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Use an assessment" description="ROT results come from a pre-migration assessment run.">
          <Field label="Assessment" hint="Your completed assessments, newest first.">
            <select
              className={selectClass}
              value={selectedId ?? ''}
              onChange={(e) => setSelectedId(e.target.value || null)}
              disabled={!history.items}
              data-testid="rot-assessment"
            >
              {!history.items && <option value="">Loading…</option>}
              {history.items && completed.length === 0 && <option value="">No completed assessments yet</option>}
              {selectedId && !completed.some((a) => a.id === selectedId) && (
                <option value={selectedId}>{assessment?.source.label ?? 'Current assessment'} (running)</option>
              )}
              {completed.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.source.label} — {formatDateTime(a.createdAt)} ({a.rotCount.toLocaleString()} items)
                </option>
              ))}
            </select>
          </Field>
          {history.error && <p className="mt-2 text-sm text-destructive">{history.error}</p>}
        </Panel>
        <Panel title="Run ROT detection on a source" description="Runs a full assessment; the ROT results appear here.">
          <RunAssessmentForm
            runLabel="Run ROT detection"
            onStarted={(a) => {
              setSelectedId(a.id)
              history.reload()
            }}
          />
        </Panel>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>The assessment couldn&apos;t be loaded</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {selectedId && !assessment && !error && <Skeleton className="h-40 w-full" />}

      {assessment && <AssessmentStatusBanner assessment={assessment} />}

      {assessment?.status === 'Completed' && assessment.rot && summary && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>
              {assessment.source.label} · {assessment.totals.items.toLocaleString()} files assessed · obsolete after{' '}
              {assessment.rot.obsoleteYears} years
            </span>
            <ToneBadge tone="governance">{assessment.rot.engine}</ToneBadge>
            <Hint label="About the ROT model">
              Each file is scored by explainable rules (duplicates, copy-style names, superseded versions, age, temporary
              and empty files). The model exposes hooks so an AI classifier can add its own scores later — every verdict
              must still give a reason.
            </Hint>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {(['Redundant', 'Obsolete', 'Trivial'] as RotCategory[]).map((c) => (
              <Stat
                key={c}
                label={c}
                value={summary.byCategory[c].count.toLocaleString()}
                hint={formatBytes(summary.byCategory[c].bytes)}
              />
            ))}
            <Stat
              label="Potential storage saving"
              value={formatBytes(summary.bytes)}
              hint={`${summary.percentOfStorage}% of storage · ${formatBytes(summary.highConfidenceBytes)} high confidence`}
            />
            <Stat
              label="Agreed to remediate"
              value={formatBytes(agreedBytes)}
              hint={`${decided.toLocaleString()} of ${items.length.toLocaleString()} decided`}
            />
          </div>

          <Panel
            title="Recommendations"
            description={`${filtered.length.toLocaleString()} shown · ${formatBytes(filteredBytes)}${
              assessment.rot.itemsTotal > items.length
                ? ` · first ${items.length.toLocaleString()} of ${assessment.rot.itemsTotal.toLocaleString()} (export for all)`
                : ''
            }`}
            flush
          >
            <div className="flex flex-wrap items-end gap-3 px-4 pb-3">
              <Field label="Category" className="w-40">
                <select className={selectClass} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
                  <option value="all">All categories</option>
                  <option value="Redundant">Redundant</option>
                  <option value="Obsolete">Obsolete</option>
                  <option value="Trivial">Trivial</option>
                </select>
              </Field>
              <Field label="Confidence" className="w-40">
                <select
                  className={selectClass}
                  value={confidence}
                  onChange={(e) => setConfidence(e.target.value as typeof confidence)}
                >
                  <option value="all">Any confidence</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </Field>
              <Field label="Decision" className="w-44">
                <select
                  className={selectClass}
                  value={decisionFilter}
                  onChange={(e) => setDecisionFilter(e.target.value as typeof decisionFilter)}
                >
                  <option value="all">Any decision</option>
                  <option value="open">Not yet decided</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="keep">Keep</option>
                  <option value="remediate-later">Remediate later</option>
                </select>
              </Field>
              <Field label="Search" className="min-w-48 flex-1">
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, folder or reason" />
              </Field>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border/70 px-4 py-2">
              <span className="text-sm text-muted-foreground">
                {checked.size ? `${checked.size} selected:` : 'Select items to record a decision for several at once.'}
              </span>
              {DECISIONS.map((d) => (
                <Tooltip key={d.value}>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!checked.size || saving}
                        onClick={() => decide([...checked], d.value)}
                      />
                    }
                  >
                    <d.icon /> {d.label}
                  </TooltipTrigger>
                  <TooltipContent>{d.help}</TooltipContent>
                </Tooltip>
              ))}
              <Button variant="ghost" size="sm" disabled={!checked.size || saving} onClick={() => decide([...checked], null)}>
                <Undo2 /> Clear decision
              </Button>
              {saveError && <span className="text-sm text-destructive">{saveError}</span>}
            </div>

            {filtered.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">
                {items.length ? 'Nothing matches these filters.' : 'No redundant, obsolete or trivial content was found.'}
              </p>
            ) : (
              <div className="overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8">
                        <Checkbox
                          aria-label="Select all shown"
                          checked={allShownChecked}
                          onCheckedChange={(v) =>
                            setChecked(v ? new Set([...checked, ...shown.map((i) => i.id)]) : new Set())
                          }
                        />
                      </TableHead>
                      <TableHead>File</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Confidence</TableHead>
                      <TableHead className="min-w-64">Reason</TableHead>
                      <TableHead className="text-right">Size</TableHead>
                      <TableHead className="hidden lg:table-cell">Modified</TableHead>
                      <TableHead>Decision</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((item) => (
                      <RotRow
                        key={item.id}
                        item={item}
                        decision={decisions[item.id]?.decision ?? null}
                        decidedBy={decisions[item.id]?.by}
                        checked={checked.has(item.id)}
                        disabled={saving}
                        onCheck={(v) => {
                          const next = new Set(checked)
                          if (v) next.add(item.id)
                          else next.delete(item.id)
                          setChecked(next)
                        }}
                        onDecide={(d) => decide([item.id], d)}
                      />
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {filtered.length > limit && (
              <div className="px-4 py-3">
                <Button variant="outline" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                  Show {Math.min(PAGE, filtered.length - limit)} more
                </Button>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  )
}

function RotRow({
  item,
  decision,
  decidedBy,
  checked,
  disabled,
  onCheck,
  onDecide,
}: {
  item: RotItem
  decision: RotDecision | null
  decidedBy?: string
  checked: boolean
  disabled: boolean
  onCheck: (v: boolean) => void
  onDecide: (d: RotDecision | null) => void
}) {
  return (
    <TableRow data-state={checked ? 'selected' : undefined}>
      <TableCell>
        <Checkbox aria-label={`Select ${item.name}`} checked={checked} onCheckedChange={(v) => onCheck(Boolean(v))} />
      </TableCell>
      <TableCell className="max-w-64">
        <div className="flex flex-col">
          <span className="truncate font-medium" title={item.name}>
            {item.name}
          </span>
          <span className="truncate text-xs text-muted-foreground" title={`${item.library}${item.path}`}>
            {item.library}
            {item.path}
          </span>
        </div>
      </TableCell>
      <TableCell>
        <Tooltip>
          <TooltipTrigger render={<span className="cursor-help text-sm" />}>{item.category}</TooltipTrigger>
          <TooltipContent className="max-w-xs">{CATEGORY_HELP[item.category]}</TooltipContent>
        </Tooltip>
      </TableCell>
      <TableCell>
        <StatusIndicator tone={confidenceTone[item.confidence]}>{item.confidence}</StatusIndicator>
      </TableCell>
      <TableCell className="min-w-64 text-sm whitespace-normal">{item.reason}</TableCell>
      <TableCell className="text-right tabular-nums">{formatBytes(item.size)}</TableCell>
      <TableCell className="hidden text-muted-foreground lg:table-cell">{formatDate(item.modified)}</TableCell>
      <TableCell>
        <div className="flex items-center gap-1">
          {decision && (
            <span title={decidedBy ? `By ${decidedBy}` : undefined}>
              <StatusIndicator tone={decisionTone[decision]}>{decisionLabel[decision]}</StatusIndicator>
            </span>
          )}
          {DECISIONS.filter((d) => d.value !== decision).map((d) => (
            <Tooltip key={d.value}>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`${d.label}: ${item.name}`}
                    disabled={disabled}
                    onClick={() => onDecide(d.value)}
                  />
                }
              >
                <d.icon />
              </TooltipTrigger>
              <TooltipContent>
                {d.label} — {d.help}
              </TooltipContent>
            </Tooltip>
          ))}
          {decision && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Clear decision: ${item.name}`}
                    disabled={disabled}
                    onClick={() => onDecide(null)}
                  />
                }
              >
                <Undo2 />
              </TooltipTrigger>
              <TooltipContent>Clear the decision</TooltipContent>
            </Tooltip>
          )}
        </div>
      </TableCell>
    </TableRow>
  )
}
