'use client'

/**
 * AI ROT Intelligence (Operations → AI-Driven ROT Detection): redundant,
 * obsolete and trivial content from pre-migration assessments.
 *
 * Built on the existing assessment API only: assessments, their ROT summary
 * and items, and per-item decisions (Reviewed / Keep / Remediate later),
 * saved and audited by the service. Where the backend has no data (owners,
 * approvals, remediation execution, schedules, semantic AI) the page says
 * "Not available" or "Coming later" rather than inventing it.
 *
 * Recommendations only — there is no archive or delete action on this page.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  CalendarClock,
  Check,
  CircleCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSearch,
  Files,
  HardDrive,
  History,
  Lock,
  Play,
  ScanSearch,
  Undo2,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { featureFlags } from '@/lib/config'
import { isApiConfigured } from '@/lib/api/client'
import {
  decideRot,
  downloadAssessmentCsv,
  formatBytes,
  type AssessmentSummary,
  type RotCategory,
  type RotConfidence,
  type RotDecision,
  type RotItem,
} from '@/lib/api/assessment'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { StatusIndicator, ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import {
  Field,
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

/* ------------------------------------------------------------------ shared */

const CATEGORIES: RotCategory[] = ['Redundant', 'Obsolete', 'Trivial']
const CATEGORY_COLOUR: Record<RotCategory, string> = {
  Redundant: 'var(--chart-1)',
  Obsolete: 'var(--chart-2)',
  Trivial: 'var(--chart-3)',
}
const CATEGORY_HELP: Record<RotCategory, string> = {
  Redundant: 'Duplicates and copies: identical content, “Copy of”, “(1)”, “final final”.',
  Obsolete: 'Not modified for longer than the threshold, or superseded by a later version.',
  Trivial: 'Empty, temporary, system and shortcut files, and tiny placeholders.',
}
const RECOMMENDED: Record<RotCategory, string> = {
  Redundant: 'Keep one copy',
  Obsolete: 'Archive or retire',
  Trivial: 'Remove in the source',
}
const confidenceTone: Record<RotConfidence, Tone> = { High: 'danger', Medium: 'warning', Low: 'neutral' }

const DECISIONS: { value: RotDecision; label: string; icon: typeof Check; help: string }[] = [
  { value: 'reviewed', label: 'Review', icon: Check, help: 'You have looked at it; no decision yet.' },
  { value: 'keep', label: 'Keep', icon: Bookmark, help: 'Not ROT — keep it and migrate it.' },
  { value: 'remediate-later', label: 'Remediate later', icon: Clock, help: 'Agreed as ROT — to be removed or archived in the source by its owner.' },
]
const decisionLabel: Record<RotDecision, string> = { reviewed: 'Reviewed', keep: 'Keep', 'remediate-later': 'Remediate later' }
const decisionTone: Record<RotDecision, Tone> = { reviewed: 'info', keep: 'success', 'remediate-later': 'warning' }

const PAGE_SIZE = 50
type Tab = 'overview' | 'scan' | 'files' | 'approvals' | 'remediation' | 'history'
type SortKey = 'name' | 'category' | 'confidence' | 'size' | 'modified'

function readHandoff(): string | null {
  try {
    const id = sessionStorage.getItem(ROT_HANDOFF_KEY)
    if (id) sessionStorage.removeItem(ROT_HANDOFF_KEY)
    return id
  } catch {
    return null
  }
}

const ext = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '(none)')
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0)
const NA = <span className="text-sm font-normal text-muted-foreground">Not available</span>

function Kpi({ icon, label, value, sub, accent }: { icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode; accent?: 'success' }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border/70 bg-card px-4 py-3 shadow-xs">
      <span className={cn('mt-0.5 shrink-0', accent === 'success' ? 'text-success' : 'text-primary')}>{icon}</span>
      <div className="min-w-0">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        <p className="text-xl leading-7 font-semibold text-foreground tabular-nums">{value}</p>
        {sub && <p className="truncate text-xs text-muted-foreground" title={typeof sub === 'string' ? sub : undefined}>{sub}</p>}
      </div>
    </div>
  )
}

function Section({ title, description, action, children, className }: { title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('flex min-w-0 flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs', className)}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

function Soon({ children = 'Coming later' }: { children?: ReactNode }) {
  return <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{children}</span>
}

/* ------------------------------------------------------------------ charts */

/** Doughnut of ROT categories; hover shows count and size, click filters File Intelligence. */
function CategoryDoughnut({
  summary,
  onPick,
}: {
  summary: Record<RotCategory, { count: number; bytes: number }>
  onPick: (c: RotCategory) => void
}) {
  const total = CATEGORIES.reduce((n, c) => n + summary[c].count, 0)
  const [hover, setHover] = useState<RotCategory | null>(null)
  const r = 15.9155 // circumference 100
  let offset = 25
  const focus = hover ?? null
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <svg viewBox="0 0 42 42" className="size-44 shrink-0" aria-label="ROT classification breakdown">
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--muted)" strokeWidth="6" />
        {total > 0 &&
          CATEGORIES.map((c) => {
            const share = (summary[c].count / total) * 100
            const el = (
              <circle
                key={c}
                cx="21"
                cy="21"
                r={r}
                fill="none"
                stroke={CATEGORY_COLOUR[c]}
                strokeWidth={focus === c ? 7.5 : 6}
                strokeDasharray={`${share} ${100 - share}`}
                strokeDashoffset={offset}
                className="cursor-pointer transition-all"
                onMouseEnter={() => setHover(c)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onPick(c)}
              >
                <title>{`${c}: ${summary[c].count.toLocaleString()} files · ${formatBytes(summary[c].bytes)}`}</title>
              </circle>
            )
            offset -= share
            return el
          })}
        <text x="21" y="20" textAnchor="middle" className="fill-foreground text-[5px] font-semibold">
          {(focus ? summary[focus].count : total).toLocaleString()}
        </text>
        <text x="21" y="25.5" textAnchor="middle" className="fill-muted-foreground text-[2.6px]">
          {focus ? `${focus} · ${formatBytes(summary[focus].bytes)}` : 'ROT candidates'}
        </text>
      </svg>
      <ul className="flex w-full flex-col gap-2">
        {CATEGORIES.map((c) => (
          <li key={c}>
            <button
              type="button"
              onClick={() => onPick(c)}
              onMouseEnter={() => setHover(c)}
              onMouseLeave={() => setHover(null)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/60"
              title={`Show ${c.toLowerCase()} files in File Intelligence`}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: CATEGORY_COLOUR[c] }} aria-hidden />
              <span className="flex-1 text-foreground">{c}</span>
              <span className="text-muted-foreground tabular-nums">{summary[c].count.toLocaleString()}</span>
              <span className="w-20 text-right text-muted-foreground tabular-nums">{formatBytes(summary[c].bytes)}</span>
            </button>
          </li>
        ))}
        <li className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground" title="Protection and exclusion aren't tracked by the assessment yet">
          <span className="size-2.5 shrink-0 rounded-full border border-border" aria-hidden />
          <span className="flex-1">Protected or excluded</span>
          <span>Not available</span>
        </li>
      </ul>
    </div>
  )
}

/** Horizontal bars; `null` values render "Not available" (never as zero). */
function Bars({ rows }: { rows: { label: string; bytes: number | null; colour: string; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.bytes ?? 0))
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.label} className="flex flex-col gap-1 text-sm" title={r.note}>
          <span className="flex justify-between gap-2">
            <span className="text-foreground">{r.label}</span>
            <span className="text-muted-foreground tabular-nums">{r.bytes == null ? 'Not available' : formatBytes(r.bytes)}</span>
          </span>
          <span className="block h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
            {r.bytes != null && <span className="block h-full rounded-full" style={{ width: `${(r.bytes / max) * 100}%`, background: r.colour }} />}
          </span>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------- page */

export function RotDetectionPage({ navigate }: { navigate: Navigate }) {
  const history = useAssessmentHistory()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { assessment, setAssessment, error } = useAssessment(selectedId, history.reload)
  const [tab, setTab] = useState<Tab>('overview')

  // File Intelligence state.
  const [category, setCategory] = useState<'all' | RotCategory>('all')
  const [confidence, setConfidence] = useState<'all' | RotConfidence>('all')
  const [decisionFilter, setDecisionFilter] = useState<'all' | 'open' | RotDecision>('all')
  const [library, setLibrary] = useState('all')
  const [fileType, setFileType] = useState('all')
  const [sizeFilter, setSizeFilter] = useState<'all' | 'small' | 'medium' | 'large'>('all')
  const [ageFilter, setAgeFilter] = useState<'all' | '1' | '3' | '5'>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'size', dir: -1 })
  const [page, setPage] = useState(0)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<RotItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  // An assessment handed over from Pre-Migration Assessment, else the latest completed one.
  useEffect(() => {
    if (selectedId !== null || !history.items) return
    const handed = readHandoff()
    const latest = history.items.find((a) => a.status === 'Completed') ?? history.items[0]
    setSelectedId(handed ?? latest?.id ?? null)
  }, [history.items, selectedId])

  useEffect(() => {
    setChecked(new Set())
    setPage(0)
  }, [selectedId, category, confidence, decisionFilter, library, fileType, sizeFilter, ageFilter, query, sort])

  const decisions = useMemo(() => assessment?.decisions ?? {}, [assessment])
  const items = useMemo(() => assessment?.rot?.items ?? [], [assessment])
  const summary = assessment?.rot?.summary
  const libraries = useMemo(() => [...new Set(items.map((i) => i.library))].sort(), [items])
  const types = useMemo(() => [...new Set(items.map((i) => ext(i.name)))].sort(), [items])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const now = Date.now()
    const out = items.filter((i) => {
      const d = decisions[i.id]?.decision
      if (category !== 'all' && i.category !== category) return false
      if (confidence !== 'all' && i.confidence !== confidence) return false
      if (decisionFilter === 'open' && d) return false
      if (decisionFilter !== 'all' && decisionFilter !== 'open' && d !== decisionFilter) return false
      if (library !== 'all' && i.library !== library) return false
      if (fileType !== 'all' && ext(i.name) !== fileType) return false
      if (sizeFilter === 'small' && i.size >= 1024 * 1024) return false
      if (sizeFilter === 'medium' && (i.size < 1024 * 1024 || i.size >= 100 * 1024 * 1024)) return false
      if (sizeFilter === 'large' && i.size < 100 * 1024 * 1024) return false
      if (ageFilter !== 'all') {
        const years = i.modified ? (now - new Date(i.modified).getTime()) / (365 * 864e5) : 0
        if (years < Number(ageFilter)) return false
      }
      if (q && !`${i.name} ${i.path} ${i.reason}`.toLowerCase().includes(q)) return false
      return true
    })
    const rank: Record<RotConfidence, number> = { High: 3, Medium: 2, Low: 1 }
    out.sort((a, b) => {
      const k = sort.key
      const va = k === 'confidence' ? rank[a.confidence] : k === 'modified' ? a.modified ?? '' : (a[k] as string | number)
      const vb = k === 'confidence' ? rank[b.confidence] : k === 'modified' ? b.modified ?? '' : (b[k] as string | number)
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir
    })
    return out
  }, [items, decisions, category, confidence, decisionFilter, library, fileType, sizeFilter, ageFilter, query, sort])

  const agreed = items.filter((i) => decisions[i.id]?.decision === 'remediate-later')
  const agreedBytes = agreed.reduce((n, i) => n + i.size, 0)
  const decided = items.filter((i) => decisions[i.id]).length
  const completed = history.items?.filter((a) => a.status === 'Completed') ?? []
  const latest = history.items?.[0]

  const decide = async (ids: string[], decision: RotDecision | null) => {
    if (!assessment || ids.length === 0) return
    setSaving(true)
    setSaveError(null)
    try {
      const updated = await decideRot(assessment.id, ids, decision)
      setAssessment(updated)
      setChecked(new Set())
      if (open) setOpen(updated.rot?.items.find((i) => i.id === open.id) ?? open)
    } catch (e) {
      setSaveError(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const exportReport = async () => {
    if (!assessment) return
    setExporting(true)
    try {
      await downloadAssessmentCsv(assessment.id)
    } catch (e) {
      setSaveError(errorText(e))
    } finally {
      setExporting(false)
    }
  }

  const pickCategory = (c: RotCategory) => {
    setCategory(c)
    setTab('files')
  }

  const ready = assessment?.status === 'Completed' && assessment.rot && summary

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5" data-testid="rot-intelligence">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 max-w-3xl flex-col gap-1">
          <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">AI ROT Intelligence</h1>
          <p className="text-sm text-muted-foreground">
            Discover redundant, obsolete and trivial content across your workspaces. Analyse, review and safely remediate
            files before migration or as part of ongoing governance.
          </p>
          {latest && (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid="rot-latest-status">
              Latest scan:
              <StatusIndicator tone={latest.status === 'Completed' ? 'success' : latest.status === 'Failed' ? 'danger' : 'info'}>
                {latest.status}
              </StatusIndicator>
              {latest.source.label} · {formatDateTime(latest.createdAt)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setTab('scan')} data-testid="rot-new-scan">
            <ScanSearch /> New scan
          </Button>
          <Button variant="outline" onClick={exportReport} disabled={!assessment || exporting} title="Download the selected assessment's findings and decisions as CSV">
            <Download /> {exporting ? 'Exporting…' : 'Export report'}
          </Button>
          <Button variant="outline" onClick={() => setTab('history')}>
            <History /> Scan history
          </Button>
        </div>
      </div>

      <NoDeletionNote />

      {!isApiConfigured && (
        <Alert>
          <AlertTitle>No API configured</AlertTitle>
          <AlertDescription>Set NEXT_PUBLIC_POLARIS_API_URL to run ROT detection.</AlertDescription>
        </Alert>
      )}

      {/* The assessment in view */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border/70 bg-card px-4 py-3 shadow-xs">
        <Field label="Assessment" hint="ROT results come from a completed pre-migration assessment." className="min-w-72 flex-1">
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
        {ready && (
          <div className="flex flex-wrap items-center gap-2 pb-1 text-xs text-muted-foreground">
            <ToneBadge tone="governance">{assessment.rot!.engine}</ToneBadge>
            {assessment.inventorySource === 'demo' && <ToneBadge tone="warning">Demo inventory</ToneBadge>}
            <span>Obsolete after {assessment.rot!.obsoleteYears} years</span>
          </div>
        )}
        {history.error && <p className="w-full text-sm text-destructive">{history.error}</p>}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>The assessment couldn&apos;t be loaded</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {assessment && assessment.status !== 'Completed' && <AssessmentStatusBanner assessment={assessment} />}
      {saveError && <p className="text-sm text-destructive">{saveError}</p>}

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="scan">Scan configuration</TabsTrigger>
          <TabsTrigger value="files" data-testid="rot-tab-files">File intelligence</TabsTrigger>
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
          <TabsTrigger value="remediation">Remediation</TabsTrigger>
          <TabsTrigger value="history">Scan history</TabsTrigger>
        </TabsList>

        {/* ---------------------------------------------------------- overview */}
        <TabsContent value="overview" className="flex flex-col gap-4">
          {selectedId && !assessment && !error && <Skeleton className="h-40 w-full" />}
          {!selectedId && history.items && (
            <Section title="No assessment yet" description="Run a scan to see ROT intelligence for a workspace, site or file share.">
              <Button className="w-fit" onClick={() => setTab('scan')}>
                <ScanSearch /> New scan
              </Button>
            </Section>
          )}
          {ready && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6" data-testid="rot-kpis">
                <Kpi icon={<Files className="size-5" />} label="Files analysed" value={assessment.totals.items.toLocaleString()} sub={`1 source · ${assessment.source.label}`} />
                <Kpi icon={<Copy className="size-5" />} label="Redundant files" value={summary.byCategory.Redundant.count.toLocaleString()} sub={formatBytes(summary.byCategory.Redundant.bytes)} />
                <Kpi icon={<Clock className="size-5" />} label="Obsolete files" value={summary.byCategory.Obsolete.count.toLocaleString()} sub={formatBytes(summary.byCategory.Obsolete.bytes)} />
                <Kpi icon={<FileSearch className="size-5" />} label="Trivial files" value={summary.byCategory.Trivial.count.toLocaleString()} sub={formatBytes(summary.byCategory.Trivial.bytes)} />
                <Kpi
                  accent="success"
                  icon={<HardDrive className="size-5" />}
                  label="Potential storage savings"
                  value={formatBytes(summary.bytes)}
                  sub={`${summary.percentOfStorage}% of analysed storage · potential, not guaranteed`}
                />
                <Kpi
                  accent="success"
                  icon={<CircleCheck className="size-5" />}
                  label="Agreed to remediate"
                  value={agreed.length.toLocaleString()}
                  sub={`${formatBytes(agreedBytes)} · owner decisions; approvals not available yet`}
                />
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
                <Section title="ROT classification breakdown" description="Hover for counts and sizes; click a category to see its files.">
                  <CategoryDoughnut summary={summary.byCategory} onPick={pickCategory} />
                </Section>
                <Section title="Storage savings opportunities" description="Potential savings are estimates; realised savings appear only once remediation runs.">
                  <Bars
                    rows={[
                      ...CATEGORIES.map((c) => ({ label: `${c} storage`, bytes: summary.byCategory[c].bytes, colour: CATEGORY_COLOUR[c] })),
                      { label: 'Agreed to remediate (decisions)', bytes: agreedBytes, colour: 'var(--success)' },
                      { label: 'Completed remediation', bytes: null, colour: 'var(--success)', note: 'Remediation execution is not built yet' },
                    ]}
                  />
                </Section>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <SitesRequiringAttention
                  summaries={completed}
                  onView={(id) => {
                    setSelectedId(id)
                    setTab('files')
                  }}
                />
                <Section title="Approval status" description="Owner decisions are real; the approval workflow isn't built yet.">
                  <ul className="flex flex-col divide-y divide-border/60 text-sm">
                    {[
                      ['Not yet decided', (items.length - decided).toLocaleString()],
                      ['Reviewed', items.filter((i) => decisions[i.id]?.decision === 'reviewed').length.toLocaleString()],
                      ['Keep', items.filter((i) => decisions[i.id]?.decision === 'keep').length.toLocaleString()],
                      ['Remediate later', agreed.length.toLocaleString()],
                    ].map(([label, v]) => (
                      <li key={label} className="flex justify-between py-2"><span>{label}</span><span className="font-medium tabular-nums">{v}</span></li>
                    ))}
                    {['Pending owner approval', 'Pending governance approval', 'Approved', 'Rejected', 'Completed'].map((label) => (
                      <li key={label} className="flex justify-between py-2 text-muted-foreground"><span>{label}</span><span>Not available</span></li>
                    ))}
                  </ul>
                </Section>
              </div>

              <RecentScans
                summaries={(history.items ?? []).slice(0, 5)}
                onView={(id) => {
                  setSelectedId(id)
                  setTab('files')
                }}
              />
            </>
          )}
        </TabsContent>

        {/* ------------------------------------------------- scan configuration */}
        <TabsContent value="scan" className="flex flex-col gap-4">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Section title="Source and threshold" description="Runs a full read-only assessment; its ROT results appear on this page.">
              <RunAssessmentForm
                runLabel="Start scan"
                onStarted={(a) => {
                  setSelectedId(a.id)
                  history.reload()
                  setTab('overview')
                }}
              />
              <p className="text-xs text-muted-foreground">
                Sources available now: a RenOrisX workspace, a SharePoint site, a file share, or an existing assessment
                (choose it above). <span className="font-medium">Entire SharePoint tenant</span>: <Soon>Coming later</Soon>
              </p>
            </Section>
            <Section title="Schedule" description="Scans run when you start them; scheduled runs need a backend scheduler.">
              <ul className="flex flex-col gap-2 text-sm">
                <li className="flex items-center justify-between rounded-lg border border-primary/30 bg-brand-muted/40 px-3 py-2">
                  <span className="flex items-center gap-2"><Play className="size-4 text-primary" /> Run now</span>
                  <ToneBadge tone="success">Available</ToneBadge>
                </li>
                {['Weekly', 'Monthly', 'Custom schedule'].map((s) => (
                  <li key={s} className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2 text-muted-foreground">
                    <span className="flex items-center gap-2"><CalendarClock className="size-4" /> {s}</span>
                    <Soon />
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Progress shows here and on Overview while a scan runs. Cancelling a running scan: <Soon /></p>
            </Section>
          </div>
          <Section title="Scanning rules" description="Which checks a scan runs. The working checks always run; the rest are listed so you can see what's planned.">
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {[
                ['Exact duplicate detection', 'Identical content hash (SharePoint quickXorHash / SHA-1), else the same name and size.', true],
                ['Temporary file detection', '~$ lock files, .tmp, Thumbs.db and similar.', true],
                ['Obsolete content detection', 'Not modified for longer than the threshold above, or superseded by a later version.', true],
                ['Trivial file detection', 'Empty files, shortcuts and tiny placeholders.', true],
                ['Large file detection', 'Reported in the Pre-Migration Assessment (files over 250 MB).', true],
                ['Inactivity threshold in days (90 / 180)', 'The API takes whole years today (1, 2, 3, 5, 7 or 10).', false],
                ['Near-duplicate detection', 'Similar but not identical documents.', false],
                ['AI semantic classification', 'A model scoring content meaning; the classifier hook exists, no model is connected.', false],
                ['Sensitive information checks', 'Purview sensitive information types.', false],
                ['Retention and records checks', 'Purview retention labels and legal holds.', false],
              ].map(([name, help, on]) => (
                <div key={name as string} className={cn('flex items-start gap-3 rounded-lg border px-3 py-2.5', on ? 'border-border/80' : 'border-dashed border-border/80')}>
                  {on ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" /> : <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                      {name}
                      {on ? <ToneBadge tone="success">Active</ToneBadge> : <Soon />}
                    </span>
                    <span className="text-xs text-muted-foreground">{help}</span>
                  </span>
                </div>
              ))}
            </div>
          </Section>
        </TabsContent>

        {/* --------------------------------------------------- file intelligence */}
        <TabsContent value="files" className="flex flex-col gap-4">
          {!ready ? (
            <p className="text-sm text-muted-foreground">Choose a completed assessment above to explore its files.</p>
          ) : (
            <Section
              title="File intelligence"
              description={`${filtered.length.toLocaleString()} shown · ${formatBytes(filtered.reduce((n, i) => n + i.size, 0))}${
                assessment.rot!.itemsTotal > items.length ? ` · first ${items.length.toLocaleString()} of ${assessment.rot!.itemsTotal.toLocaleString()} (export for all)` : ''
              }`}
              action={<ToneBadge tone="governance">Reasons: rules-based, not AI-generated</ToneBadge>}
            >
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
                <Field label="Category">
                  <select className={selectClass} value={category} onChange={(e) => setCategory(e.target.value as typeof category)} data-testid="rot-filter-category">
                    <option value="all">All categories</option>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Confidence">
                  <select className={selectClass} value={confidence} onChange={(e) => setConfidence(e.target.value as typeof confidence)}>
                    <option value="all">Any confidence</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </Field>
                <Field label="Decision">
                  <select className={selectClass} value={decisionFilter} onChange={(e) => setDecisionFilter(e.target.value as typeof decisionFilter)}>
                    <option value="all">Any decision</option>
                    <option value="open">Not yet decided</option>
                    <option value="reviewed">Reviewed</option>
                    <option value="keep">Keep</option>
                    <option value="remediate-later">Remediate later</option>
                  </select>
                </Field>
                <Field label="Library">
                  <select className={selectClass} value={library} onChange={(e) => setLibrary(e.target.value)}>
                    <option value="all">All libraries</option>
                    {libraries.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </Field>
                <Field label="File type">
                  <select className={selectClass} value={fileType} onChange={(e) => setFileType(e.target.value)}>
                    <option value="all">All types</option>
                    {types.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Size">
                  <select className={selectClass} value={sizeFilter} onChange={(e) => setSizeFilter(e.target.value as typeof sizeFilter)}>
                    <option value="all">Any size</option>
                    <option value="small">Under 1 MB</option>
                    <option value="medium">1–100 MB</option>
                    <option value="large">Over 100 MB</option>
                  </select>
                </Field>
                <Field label="Last modified">
                  <select className={selectClass} value={ageFilter} onChange={(e) => setAgeFilter(e.target.value as typeof ageFilter)}>
                    <option value="all">Any date</option>
                    <option value="1">Over 1 year ago</option>
                    <option value="3">Over 3 years ago</option>
                    <option value="5">Over 5 years ago</option>
                  </select>
                </Field>
                <Field label="Search">
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, folder or reason" />
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-y border-border/70 py-2">
                <span className="text-sm text-muted-foreground">
                  {checked.size ? `${checked.size} selected:` : 'Select files to record a decision for several at once.'}
                </span>
                {DECISIONS.map((d) => (
                  <Button key={d.value} variant="outline" size="sm" disabled={!checked.size || saving} onClick={() => decide([...checked], d.value)} title={d.help}>
                    <d.icon /> {d.label}
                  </Button>
                ))}
                <Button variant="ghost" size="sm" disabled={!checked.size || saving} onClick={() => decide([...checked], null)}>
                  <Undo2 /> Clear decision
                </Button>
              </div>

              <FileTable
                rows={filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)}
                source={assessment.source.label}
                decisions={decisions}
                checked={checked}
                setChecked={setChecked}
                sort={sort}
                setSort={setSort}
                saving={saving}
                onDecide={(id, d) => decide([id], d)}
                onOpen={setOpen}
              />
              {filtered.length === 0 && (
                <p className="py-4 text-sm text-muted-foreground">{items.length ? 'Nothing matches these filters.' : 'No redundant, obsolete or trivial content was found.'}</p>
              )}
              {filtered.length > PAGE_SIZE && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString()}
                  </span>
                  <span className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                    <Button variant="outline" size="sm" disabled={(page + 1) * PAGE_SIZE >= filtered.length} onClick={() => setPage((p) => p + 1)}>Next</Button>
                  </span>
                </div>
              )}
            </Section>
          )}
        </TabsContent>

        {/* ----------------------------------------------------------- approvals */}
        <TabsContent value="approvals" className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {['Pending', 'Approved', 'Rejected', 'Awaiting governance review'].map((l) => (
              <Kpi key={l} icon={<Lock className="size-5" />} label={l} value={NA} />
            ))}
          </div>
          <Section title="Approval workflow" description="Not enabled: the approval API and its persistence don't exist yet, so nothing can be approved from here.">
            <ol className="grid gap-2 text-sm md:grid-cols-2 xl:grid-cols-4">
              {[
                ['RenOrisX identifies ROT candidates', true],
                ['The site owner reviews and decides (Keep / Remediate later)', true],
                ['Archive or Delete requests submitted for approval', false],
                ['Governance reviews high-risk or sensitive items', false],
                ['Approved actions become eligible for remediation', false],
                ['Completed actions recorded in the audit trail', false],
              ].map(([step, on], i) => (
                <li key={step as string} className={cn('flex items-start gap-2 rounded-lg border px-3 py-2', on ? 'border-border/80' : 'border-dashed border-border/80 text-muted-foreground')}>
                  <span className="font-semibold tabular-nums">{i + 1}.</span>
                  <span className="flex-1">{step}</span>
                  {on ? <ToneBadge tone="success">Available</ToneBadge> : <Soon />}
                </li>
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">
              Needed: an approvals API (request, approve, reject with reason, approver rules by risk), stored with the
              assessment and audited. The preview below is enabled by the <code>NEXT_PUBLIC_ROT_APPROVALS_ENABLED</code> flag
              {featureFlags.rotApprovalsEnabled ? ' (on).' : ' (off).'}
            </p>
          </Section>
          {featureFlags.rotApprovalsEnabled && ready && (
            <Section title="Candidates for approval (preview)" description="Files agreed for remediation; requesting approval comes with the approvals API.">
              <SimpleQueue rows={agreed} source={assessment.source.label} decisions={decisions} onOpen={setOpen} approval="Not requested" execution="—" />
            </Section>
          )}
        </TabsContent>

        {/* --------------------------------------------------------- remediation */}
        <TabsContent value="remediation" className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi icon={<Clock className="size-5" />} label="Pending remediation" value={agreed.length.toLocaleString()} sub={formatBytes(agreedBytes)} />
            <Kpi icon={<Lock className="size-5" />} label="Approved for archive" value={NA} />
            <Kpi icon={<Lock className="size-5" />} label="Approved for deletion" value={NA} />
            <Kpi icon={<CircleCheck className="size-5" />} label="Completed" value={NA} />
            <Kpi icon={<Lock className="size-5" />} label="Failed" value={NA} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Section title="Remediation queue" description="Files decided “Remediate later”. Nothing runs from here: archive and delete need approvals, retention and legal-hold checks first.">
              {ready ? (
                <SimpleQueue rows={agreed} source={assessment.source.label} decisions={decisions} onOpen={setOpen} approval="Not requested" execution="Not started" />
              ) : (
                <p className="text-sm text-muted-foreground">Choose a completed assessment above.</p>
              )}
            </Section>
            <Section title="Storage recovery" description="Each file is counted once; archived content isn't the same as storage reclaimed in SharePoint.">
              {ready && (
                <Bars
                  rows={[
                    { label: 'Potential savings', bytes: summary.bytes, colour: 'var(--chart-1)' },
                    { label: 'Agreed (decisions)', bytes: agreedBytes, colour: 'var(--success)' },
                    { label: 'Approved savings', bytes: null, colour: 'var(--success)' },
                    { label: 'Completed savings', bytes: null, colour: 'var(--success)' },
                    { label: 'Actual recovered storage', bytes: null, colour: 'var(--success)' },
                  ]}
                />
              )}
              <p className="text-xs text-muted-foreground">
                Keep and Remediate later are recorded today. Archive will use the RenOrisX archive engine once it's
                production-ready; Delete will only run with approvals, authorisation, retention and legal-hold checks and
                revalidation of the file.
              </p>
            </Section>
          </div>
        </TabsContent>

        {/* ---------------------------------------------------------- history */}
        <TabsContent value="history" className="flex flex-col gap-4">
          <ScanHistory
            summaries={history.items}
            onView={(id) => {
              setSelectedId(id)
              setTab('overview')
            }}
          />
        </TabsContent>
      </Tabs>

      <FileDrawer
        item={open}
        source={assessment?.source.label ?? ''}
        decision={open ? decisions[open.id] ?? null : null}
        saving={saving}
        onClose={() => setOpen(null)}
        onDecide={(d) => open && decide([open.id], d)}
      />
    </div>
  )
}

/* ----------------------------------------------------------- file explorer */

function SortHead({ label, k, sort, setSort, className }: { label: string; k: SortKey; sort: { key: SortKey; dir: 1 | -1 }; setSort: (s: { key: SortKey; dir: 1 | -1 }) => void; className?: string }) {
  const active = sort.key === k
  return (
    <th className={cn('px-3 py-2 font-medium', className)}>
      <button
        type="button"
        className={cn('inline-flex items-center gap-1 hover:text-foreground', active && 'text-foreground')}
        onClick={() => setSort({ key: k, dir: active ? ((-sort.dir) as 1 | -1) : k === 'name' || k === 'category' ? 1 : -1 })}
      >
        {label}
        {active && (sort.dir === 1 ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />)}
      </button>
    </th>
  )
}

function FileTable({
  rows,
  source,
  decisions,
  checked,
  setChecked,
  sort,
  setSort,
  saving,
  onDecide,
  onOpen,
}: {
  rows: RotItem[]
  source: string
  decisions: Record<string, { decision: RotDecision; by: string }>
  checked: Set<string>
  setChecked: (s: Set<string>) => void
  sort: { key: SortKey; dir: 1 | -1 }
  setSort: (s: { key: SortKey; dir: 1 | -1 }) => void
  saving: boolean
  onDecide: (id: string, d: RotDecision | null) => void
  onOpen: (i: RotItem) => void
}) {
  const allChecked = rows.length > 0 && rows.every((r) => checked.has(r.id))
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1180px] text-sm" data-testid="rot-files">
        <thead>
          <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
            <th className="w-8 px-3 py-2">
              <Checkbox aria-label="Select all on this page" checked={allChecked} onCheckedChange={(v) => setChecked(v ? new Set([...checked, ...rows.map((r) => r.id)]) : new Set())} />
            </th>
            <SortHead label="File" k="name" sort={sort} setSort={setSort} />
            <th className="px-3 py-2 font-medium">Workspace / site</th>
            <SortHead label="Classification" k="category" sort={sort} setSort={setSort} />
            <SortHead label="Confidence" k="confidence" sort={sort} setSort={setSort} />
            <th className="min-w-64 px-3 py-2 font-medium">Reason (rules-based)</th>
            <SortHead label="Size" k="size" sort={sort} setSort={setSort} className="text-right" />
            <SortHead label="Last modified" k="modified" sort={sort} setSort={setSort} />
            <th className="px-3 py-2 font-medium" title="File owners aren't returned by the assessment API yet">Owner</th>
            <th className="px-3 py-2 font-medium">Recommended action</th>
            <th className="px-3 py-2 font-medium">Decision</th>
            <th className="px-3 py-2 font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => {
            const d = decisions[item.id]
            return (
              <tr key={item.id} className={cn('border-b border-border/60 last:border-0 hover:bg-muted/30', checked.has(item.id) && 'bg-brand-muted/40')} data-testid="rot-file-row">
                <td className="px-3 py-2">
                  <Checkbox
                    aria-label={`Select ${item.name}`}
                    checked={checked.has(item.id)}
                    onCheckedChange={(v) => {
                      const next = new Set(checked)
                      if (v) next.add(item.id)
                      else next.delete(item.id)
                      setChecked(next)
                    }}
                  />
                </td>
                <td className="max-w-64 px-3 py-2">
                  <button type="button" onClick={() => onOpen(item)} className="flex w-full min-w-0 flex-col text-left" title="Open details">
                    <span className="truncate font-medium text-foreground hover:text-primary">{item.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{item.path}</span>
                  </button>
                </td>
                <td className="max-w-48 px-3 py-2 text-muted-foreground">
                  <span className="block truncate" title={`${source} · ${item.library}`}>{source} · {item.library}</span>
                </td>
                <td className="px-3 py-2">
                  <span className="inline-flex items-center gap-1.5" title={CATEGORY_HELP[item.category]}>
                    <span className="size-2 rounded-full" style={{ background: CATEGORY_COLOUR[item.category] }} aria-hidden />
                    {item.category}
                  </span>
                </td>
                <td className="px-3 py-2"><StatusIndicator tone={confidenceTone[item.confidence]}>{item.confidence}</StatusIndicator></td>
                <td className="min-w-64 px-3 py-2 text-[13px] whitespace-normal">{item.reason}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{formatBytes(item.size)}</td>
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{formatDate(item.modified)}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground" title="Not returned by the assessment API yet">Not available</td>
                <td className="px-3 py-2 whitespace-nowrap">{RECOMMENDED[item.category]}</td>
                <td className="px-3 py-2">
                  {d ? (
                    <span title={`By ${d.by}`}><StatusIndicator tone={decisionTone[d.decision]}>{decisionLabel[d.decision]}</StatusIndicator></span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Not decided</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-0.5">
                    {DECISIONS.filter((x) => x.value !== d?.decision).map((x) => (
                      <Tooltip key={x.value}>
                        <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label={`${x.label}: ${item.name}`} disabled={saving} onClick={() => onDecide(item.id, x.value)} />}>
                          <x.icon />
                        </TooltipTrigger>
                        <TooltipContent>{x.label} — {x.help}</TooltipContent>
                      </Tooltip>
                    ))}
                    {d && (
                      <Tooltip>
                        <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label={`Clear decision: ${item.name}`} disabled={saving} onClick={() => onDecide(item.id, null)} />}>
                          <Undo2 />
                        </TooltipTrigger>
                        <TooltipContent>Clear the decision</TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function FileDrawer({
  item,
  source,
  decision,
  saving,
  onClose,
  onDecide,
}: {
  item: RotItem | null
  source: string
  decision: { decision: RotDecision; by: string; at: string; note: string | null } | null
  saving: boolean
  onClose: () => void
  onDecide: (d: RotDecision | null) => void
}) {
  const duplicateOf = item?.reason.match(/Duplicate of (.+?) \(/)?.[1]
  return (
    <Sheet open={Boolean(item)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg" data-testid="rot-file-drawer">
        {item && (
          <>
            <SheetHeader>
              <SheetTitle className="pr-6 break-words">{item.name}</SheetTitle>
              <SheetDescription className="break-words">{source} · {item.library}{item.path}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4 pb-6 text-sm">
              <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-y-1.5">
                <dt className="text-muted-foreground">Size</dt><dd>{formatBytes(item.size)}</dd>
                <dt className="text-muted-foreground">Last modified</dt><dd>{formatDate(item.modified)}</dd>
                <dt className="text-muted-foreground">Classification</dt>
                <dd className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: CATEGORY_COLOUR[item.category] }} aria-hidden />{item.category}</dd>
                <dt className="text-muted-foreground">Confidence</dt><dd><StatusIndicator tone={confidenceTone[item.confidence]}>{item.confidence}</StatusIndicator></dd>
                <dt className="text-muted-foreground">Recommended</dt><dd>{RECOMMENDED[item.category]}</dd>
                <dt className="text-muted-foreground">Owner</dt><dd className="text-muted-foreground">Not available</dd>
                <dt className="text-muted-foreground">Retention / sensitivity</dt><dd className="text-muted-foreground">Not available</dd>
                <dt className="text-muted-foreground">Review status</dt>
                <dd>{decision ? `${decisionLabel[decision.decision]} · ${decision.by} · ${formatDateTime(decision.at)}` : 'Not decided'}</dd>
              </dl>
              <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                <p className="mb-1 flex items-center gap-2 text-xs font-semibold text-foreground">
                  Why it was flagged <ToneBadge tone="governance">Rules-based</ToneBadge>
                </p>
                <p>{item.reason}</p>
                <p className="mt-1 text-xs text-muted-foreground">{CATEGORY_HELP[item.category]}</p>
              </div>
              {duplicateOf && (
                <div className="rounded-lg border border-border/70 p-3">
                  <p className="text-xs font-semibold text-foreground">Matching file (kept)</p>
                  <p className="break-words">{duplicateOf}</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {DECISIONS.map((x) => (
                  <Button key={x.value} size="sm" variant={decision?.decision === x.value ? 'default' : 'outline'} disabled={saving} onClick={() => onDecide(x.value)} title={x.help}>
                    <x.icon /> {x.label}
                  </Button>
                ))}
                {decision && (
                  <Button size="sm" variant="ghost" disabled={saving} onClick={() => onDecide(null)}>
                    <Undo2 /> Clear
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled title="The approval workflow isn't built yet">
                  <Lock /> Submit for approval
                </Button>
                <Button size="sm" variant="outline" disabled title="File links aren't returned by the assessment API yet">
                  <ExternalLink /> View in SharePoint
                </Button>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

/* --------------------------------------------------------- overview pieces */

function SitesRequiringAttention({ summaries, onView }: { summaries: AssessmentSummary[]; onView: (id: string) => void }) {
  // The latest completed assessment per source.
  const latest = new Map<string, AssessmentSummary>()
  for (const s of summaries) if (!latest.has(s.source.label)) latest.set(s.source.label, s)
  const rows = [...latest.values()].sort((a, b) => b.rotBytes - a.rotBytes).slice(0, 6)
  const risk = (s: AssessmentSummary): Tone => {
    const p = pct(s.rotBytes, s.totals.bytes)
    return p >= 30 ? 'danger' : p >= 15 ? 'warning' : 'success'
  }
  const riskLabel: Record<string, string> = { danger: 'High', warning: 'Medium', success: 'Low' }
  return (
    <Section title="Sites requiring attention" description="Latest completed assessment per source, by reclaimable storage. Risk: ROT share of storage (≥30% high, ≥15% medium).">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No completed assessments.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Workspace / site</th>
                <th className="px-3 py-2 font-medium">ROT files</th>
                <th className="px-3 py-2 font-medium">Potential reclaimable</th>
                <th className="px-3 py-2 font-medium">Risk</th>
                <th className="py-2 pl-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="border-b border-border/60 last:border-0">
                  <td className="py-2 pr-3 font-medium text-foreground">{s.source.label}</td>
                  <td className="px-3 py-2 tabular-nums">{s.rotCount.toLocaleString()}</td>
                  <td className="px-3 py-2 tabular-nums">{formatBytes(s.rotBytes)} <span className="text-xs text-muted-foreground">({pct(s.rotBytes, s.totals.bytes)}%)</span></td>
                  <td className="px-3 py-2"><StatusIndicator tone={risk(s)}>{riskLabel[risk(s)]}</StatusIndicator></td>
                  <td className="py-2 pl-3 text-right"><Button size="sm" variant="ghost" onClick={() => onView(s.id)}>View findings</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

function RecentScans({ summaries, onView }: { summaries: AssessmentSummary[]; onView: (id: string) => void }) {
  return (
    <Section title="Recent scans">
      <HistoryTable rows={summaries} onView={onView} compact />
    </Section>
  )
}

function statusTone(s: string): Tone {
  return s === 'Completed' ? 'success' : s === 'Failed' ? 'danger' : 'info'
}

function HistoryTable({ rows, onView, compact }: { rows: AssessmentSummary[]; onView: (id: string) => void; compact?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No scans yet.</p>
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full text-sm', compact ? 'min-w-[720px]' : 'min-w-[1000px]')} data-testid="rot-history">
        <thead>
          <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
            {!compact && <th className="py-2 pr-3 font-medium">Scan ID</th>}
            <th className="py-2 pr-3 font-medium">Source</th>
            <th className="px-3 py-2 font-medium">Started</th>
            {!compact && <th className="px-3 py-2 font-medium">Completed</th>}
            {!compact && <th className="px-3 py-2 font-medium">Scan type</th>}
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 text-right font-medium">Files</th>
            <th className="px-3 py-2 text-right font-medium">ROT candidates</th>
            {!compact && <th className="px-3 py-2 text-right font-medium">Potential savings</th>}
            <th className="py-2 pl-3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className="border-b border-border/60 last:border-0">
              {!compact && <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{s.id}</td>}
              <td className="py-2 pr-3 font-medium text-foreground">
                {s.source.label}
                {s.inventorySource === 'demo' && <span className="ml-1.5 text-xs text-muted-foreground">demo</span>}
              </td>
              <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{formatDateTime(s.createdAt)}</td>
              {!compact && <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{s.completedAt ? formatDateTime(s.completedAt) : '—'}</td>}
              {!compact && <td className="px-3 py-2 text-muted-foreground">Assessment · rules-based ROT</td>}
              <td className="px-3 py-2"><StatusIndicator tone={statusTone(s.status)}>{s.status}</StatusIndicator></td>
              <td className="px-3 py-2 text-right tabular-nums">{s.totals.items.toLocaleString()}</td>
              <td className="px-3 py-2 text-right tabular-nums">{s.status === 'Completed' ? s.rotCount.toLocaleString() : '—'}</td>
              {!compact && <td className="px-3 py-2 text-right tabular-nums">{s.status === 'Completed' ? formatBytes(s.rotBytes) : '—'}</td>}
              <td className="py-2 pl-3 text-right">
                <Button size="sm" variant="ghost" disabled={s.status !== 'Completed'} onClick={() => onView(s.id)}>View results</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ScanHistory({ summaries, onView }: { summaries: AssessmentSummary[] | null; onView: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [since, setSince] = useState('')
  if (!summaries) return <Skeleton className="h-40 w-full" />
  const rows = summaries.filter(
    (s) =>
      (!q || s.source.label.toLowerCase().includes(q.toLowerCase())) &&
      (status === 'all' || s.status === status) &&
      (!since || s.createdAt.slice(0, 10) >= since),
  )
  return (
    <Section title="Scan history" description="Every assessment you've run (or can see as an owner or governance admin).">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Workspace or site" className="min-w-56 flex-1"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by source" /></Field>
        <Field label="Status" className="w-40">
          <select className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">Any status</option>
            <option value="Completed">Completed</option>
            <option value="Running">Running</option>
            <option value="Failed">Failed</option>
          </select>
        </Field>
        <Field label="Started on or after" className="w-48"><Input type="date" value={since} onChange={(e) => setSince(e.target.value)} /></Field>
      </div>
      <HistoryTable rows={rows} onView={onView} />
    </Section>
  )
}

function SimpleQueue({
  rows,
  source,
  decisions,
  onOpen,
  approval,
  execution,
}: {
  rows: RotItem[]
  source: string
  decisions: Record<string, { at: string }>
  onOpen: (i: RotItem) => void
  approval: string
  execution: string
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No files are agreed for remediation yet. Decide “Remediate later” in File intelligence.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm" data-testid="rot-queue">
        <thead>
          <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
            <th className="py-2 pr-3 font-medium">File</th>
            <th className="px-3 py-2 font-medium">Site</th>
            <th className="px-3 py-2 font-medium">Requested action</th>
            <th className="px-3 py-2 font-medium">Approval status</th>
            <th className="px-3 py-2 font-medium">Execution status</th>
            <th className="px-3 py-2 text-right font-medium">Size</th>
            <th className="px-3 py-2 font-medium">Last updated</th>
            <th className="py-2 pl-3" />
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 200).map((r) => (
            <tr key={r.id} className="border-b border-border/60 last:border-0">
              <td className="max-w-56 py-2 pr-3"><span className="block truncate font-medium text-foreground" title={r.name}>{r.name}</span></td>
              <td className="px-3 py-2 text-muted-foreground">{source}</td>
              <td className="px-3 py-2">Remediate later</td>
              <td className="px-3 py-2 text-muted-foreground">{approval}</td>
              <td className="px-3 py-2 text-muted-foreground">{execution}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatBytes(r.size)}</td>
              <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{decisions[r.id] ? formatDateTime(decisions[r.id].at) : '—'}</td>
              <td className="py-2 pl-3 text-right"><Button size="sm" variant="ghost" onClick={() => onOpen(r)}>Details</Button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
