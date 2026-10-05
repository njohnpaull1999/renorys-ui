'use client'

import { useMemo, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowUp,
  AudioLines,
  Check,
  CircleAlert,
  CircleCheck,
  FileText,
  FileUp,
  Film,
  Image as ImageIcon,
  Info,
  Play,
  Quote,
  RefreshCw,
  ScrollText,
  TriangleAlert,
  X,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { SharePointLogo } from '@/components/shared/sharepoint-logo'
import {
  MEMO_SECTIONS,
  SAMPLE_ANALYSIS,
  SAMPLE_FIELDS,
  SAMPLE_SOURCES,
  sourceName,
  type Evidence,
  type ExtractedField,
  type FieldState,
} from '@/lib/platform/ai-sample'

// --- shared pieces -----------------------------------------------------------

function Steps({ steps, current, onStep }: { steps: string[]; current: number; onStep: (i: number) => void }) {
  return (
    <ol aria-label="Workflow steps" className="flex flex-wrap items-start gap-y-3">
      {steps.map((label, i) => {
        const done = i < current
        const active = i === current
        return (
          <li key={label} className="flex items-start" aria-current={active ? 'step' : undefined}>
            <button type="button" onClick={() => onStep(i)} className="flex w-24 flex-col items-center gap-1.5">
              <span
                className={cn(
                  'flex size-8 items-center justify-center rounded-full border text-sm font-semibold',
                  done && 'border-success bg-success text-white',
                  active && 'border-primary bg-primary text-primary-foreground ring-4 ring-primary/15',
                  !done && !active && 'border-border bg-card text-foreground',
                )}
              >
                {done ? <Check className="size-4" strokeWidth={3} aria-label="done" /> : i + 1}
              </span>
              <span className={cn('text-center text-xs leading-tight', active ? 'font-semibold text-primary' : 'text-foreground/75')}>{label}</span>
            </button>
            {i < steps.length - 1 && <span className={cn('mt-4 h-px w-3 md:w-5', done ? 'bg-success' : 'bg-border')} aria-hidden />}
          </li>
        )
      })}
    </ol>
  )
}

const stateTint: Record<FieldState, string> = {
  Verified: 'bg-success-muted text-success',
  'Source supported': 'bg-success-muted text-success',
  'Multiple sources': 'bg-brand-muted text-primary',
  Conflict: 'bg-destructive-muted text-destructive',
  Missing: 'bg-muted text-muted-foreground',
  'Review required': 'bg-warning-muted text-warning-foreground',
}

function StatePill({ state }: { state: FieldState }) {
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', stateTint[state])}>{state}</span>
}

const kindIcon: Record<string, LucideIcon> = {
  pdf: FileText,
  pptx: FileText,
  xlsx: FileText,
  docx: FileText,
  image: ImageIcon,
  audio: AudioLines,
  video: Film,
  transcript: ScrollText,
}

function where(e: Evidence) {
  if (e.timestamp) return `${e.timestamp}${e.speaker ? ` — ${e.speaker}` : ''}`
  if (e.sheet) return `${e.sheet}!${e.cell}`
  return e.page ? `page ${e.page}` : ''
}

/** "Where did this value come from?" — the provenance of one field. */
function EvidencePanel({ field, onClose }: { field: ExtractedField; onClose: () => void }) {
  const items = field.candidates ? field.candidates.map((c) => c.evidence) : field.evidence
  return (
    <aside className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-card p-5 shadow-sm" aria-label="Source evidence">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Source evidence</p>
          <h3 className="text-base font-semibold text-foreground">{field.label}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close evidence" className="rounded-md p-1 text-muted-foreground hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>
      {items.length === 0 && <p className="text-sm text-muted-foreground">No evidence found in the selected sources.</p>}
      {items.map((e, i) => {
        const src = SAMPLE_SOURCES.find((s) => s.id === e.sourceId)
        const Icon = kindIcon[src?.kind ?? 'pdf']
        return (
          <div key={i} className="flex flex-col gap-2 rounded-lg border border-border/70 p-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Icon className="size-4 text-primary" aria-hidden />
              {sourceName(e.sourceId)}
            </span>
            <span className="text-xs text-muted-foreground">{where(e)} · {src?.origin}</span>
            <blockquote className="flex gap-2 rounded-md bg-muted/50 px-3 py-2 text-[13px] text-foreground/85">
              <Quote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              {e.quote}
            </blockquote>
            {e.timestamp && (
              <Button size="sm" variant="outline" className="w-fit bg-card" disabled title="Playback comes with the media service">
                <Play data-icon="inline-start" />
                Play from {e.timestamp}
              </Button>
            )}
          </div>
        )
      })}
    </aside>
  )
}

function SampleNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      {children}
    </p>
  )
}

// --- sources -------------------------------------------------------------------

function SourcesStep() {
  const tiles: { label: string; icon: LucideIcon | 'sharepoint'; future?: boolean }[] = [
    { label: 'SharePoint', icon: 'sharepoint' },
    { label: 'Upload files', icon: FileUp },
    { label: 'Images', icon: ImageIcon },
    { label: 'Audio', icon: AudioLines },
    { label: 'Video', icon: Film },
    { label: 'Meeting transcript', icon: ScrollText },
  ]
  const future = ['OneDrive', 'Teams', 'Archive', 'File Share']
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((t) => {
          const Icon = t.icon
          return (
            <button key={t.label} type="button" disabled title="Adding sources comes with the ingestion service" className="flex flex-col items-center gap-2 rounded-xl border border-border/80 bg-card px-3 py-4 text-sm font-medium text-foreground disabled:opacity-100">
              {Icon === 'sharepoint' ? <SharePointLogo className="size-7" /> : <Icon className="size-6 text-primary" aria-hidden />} {/* design-ok: source tile icon */}
              {t.label}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">Future sources: {future.join(' · ')}</p>
      <div className="relative overflow-x-auto rounded-xl border border-border/70">
        <table className="w-full text-sm" aria-label="Selected sources">
          <thead>
            <tr className="border-b border-border/70 bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Source</th>
              <th className="px-3 py-2">Size</th>
              <th className="px-3 py-2">Modified</th>
              <th className="px-3 py-2">Processing</th>
            </tr>
          </thead>
          <tbody>
            {SAMPLE_SOURCES.map((s) => {
              const Icon = kindIcon[s.kind]
              return (
                <tr key={s.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-3 py-2"><span className="flex items-center gap-2 font-medium text-foreground"><Icon className="size-4 text-primary" aria-hidden />{s.name}</span></td>
                  <td className="px-3 py-2 uppercase text-muted-foreground">{s.kind}</td>
                  <td className="px-3 py-2">{s.origin}</td>
                  <td className="px-3 py-2 tabular-nums">{s.size}</td>
                  <td className="px-3 py-2 text-muted-foreground">{s.modified}</td>
                  <td className="px-3 py-2"><span className="rounded-full bg-success-muted px-2 py-0.5 text-[11px] font-semibold text-success">{s.status}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <SampleNote>Sample sources (the acceptance scenario): 5 PDFs, 2 PowerPoints, 1 workbook, 1 image, 1 MP4 meeting and 1 transcript.</SampleNote>
    </div>
  )
}

function ProcessingStep() {
  const lanes: [string, string[]][] = [
    ['Documents (PDF, PPTX, XLSX)', ['Native text', 'OCR where needed', 'Layout & tables', 'Chunking']],
    ['Image', ['OCR', 'Document understanding', 'Evidence']],
    ['Video (MP4)', ['Audio extraction', 'Speech-to-text', 'Timestamped transcript', 'Key frames → OCR']],
    ['Meeting transcript', ['Speakers', 'Topics', 'Decisions', 'Actions', 'Risks']],
  ]
  return (
    <div className="flex flex-col gap-3">
      {lanes.map(([name, stages]) => (
        <div key={name} className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card px-4 py-3">
          <span className="w-56 shrink-0 text-sm font-semibold text-foreground">{name}</span>
          {stages.map((st, i) => (
            <span key={st} className="flex items-center gap-2 text-[13px]">
              {i > 0 && <span className="text-muted-foreground">→</span>}
              <span className="flex items-center gap-1 rounded-md bg-success-muted px-2 py-0.5 text-success"><CircleCheck className="size-3.5" aria-hidden />{st}</span>
            </span>
          ))}
        </div>
      ))}
      <SampleNote>Illustration of the pipeline per media type: no processing runs in this preview.</SampleNote>
    </div>
  )
}

// --- extracted data --------------------------------------------------------------

function ExtractedDataStep() {
  const [open, setOpen] = useState<ExtractedField | null>(null)
  const [resolved, setResolved] = useState<Record<string, string>>({})
  const sections = useMemo(() => [...new Set(SAMPLE_FIELDS.map((f) => f.section))], [])
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="flex flex-col gap-4">
        {sections.map((section) => (
          <section key={section} className="rounded-2xl border border-border/70 bg-card shadow-xs">
            <h3 className="border-b border-border/70 px-4 py-2.5 text-sm font-semibold text-foreground">{section}</h3>
            <ul>
              {SAMPLE_FIELDS.filter((f) => f.section === section).map((f) => {
                const chosen = resolved[f.label]
                return (
                  <li key={f.label} className="flex flex-col gap-2 border-b border-border/60 px-4 py-3 last:border-b-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="w-48 shrink-0 text-[13px] text-muted-foreground">{f.label}</span>
                      <span className={cn('min-w-0 flex-1 text-sm font-semibold', f.value || chosen ? 'text-foreground' : 'text-muted-foreground')}>
                        {chosen ?? f.value ?? (f.state === 'Missing' ? 'Missing information' : '—')}
                      </span>
                      <StatePill state={chosen ? 'Verified' : f.state} />
                      {(f.evidence.length > 0 || f.candidates) && (
                        <Button size="sm" variant="ghost" className="text-primary" onClick={() => setOpen(f)}>View source</Button>
                      )}
                    </div>
                    {f.state === 'Conflict' && !chosen && f.candidates && (
                      <div className="flex flex-col gap-2 rounded-lg border border-destructive/25 bg-destructive-muted/40 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive"><TriangleAlert className="size-3.5" aria-hidden />Conflict — review required. Sources disagree; choose the correct value.</p>
                        {f.candidates.map((c) => (
                          <div key={c.value} className="flex flex-wrap items-center gap-3 text-[13px]">
                            <span className="w-16 font-semibold text-foreground">{c.value}</span>
                            <span className="flex-1 text-muted-foreground">{sourceName(c.evidence.sourceId)} · {where(c.evidence)}</span>
                            <Button size="sm" variant="outline" className="bg-card" onClick={() => setResolved({ ...resolved, [f.label]: c.value })}>Use this value</Button>
                          </div>
                        ))}
                      </div>
                    )}
                    {f.state === 'Missing' && (
                      <div className="flex flex-wrap gap-2">
                        {['Add value manually', 'Select another source', 'Leave blank', 'Not applicable'].map((a) => (
                          <Button key={a} size="sm" variant="outline" className="bg-card" disabled title="Comes with the review service">{a}</Button>
                        ))}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        <SampleNote>Sample values. Each one keeps its source, page, cell or timestamp; conflicts and gaps are never filled in silently.</SampleNote>
      </div>
      <div className="xl:sticky xl:top-20">
        {open ? (
          <EvidencePanel field={open} onClose={() => setOpen(null)} />
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card/60 p-5 text-sm text-muted-foreground">
            Choose <b>View source</b> on any value to see where it came from.
          </div>
        )}
      </div>
    </div>
  )
}

function AnalysisStep() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><CircleCheck className="size-4 text-success" aria-hidden />Source facts</h3>
        <p className="mb-3 text-xs text-muted-foreground">Stated in the sources, with evidence.</p>
        <ul className="flex flex-col gap-1.5 text-[13px]">
          {SAMPLE_FIELDS.filter((f) => f.value).slice(0, 6).map((f) => (
            <li key={f.label}><span className="text-muted-foreground">{f.label}:</span> <span className="font-medium text-foreground">{f.value}</span></li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl border border-primary/30 bg-brand-muted/30 p-5 shadow-xs">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-primary"><CircleAlert className="size-4" aria-hidden />AI analysis</h3>
        <p className="mb-3 text-xs text-muted-foreground">Inferred from the facts. Never presented as source fact; needs review.</p>
        <ul className="flex flex-col gap-2 text-[13px]">
          {SAMPLE_ANALYSIS.map((a) => (
            <li key={a.title} className="flex flex-col">
              <span><span className="font-semibold text-foreground">{a.kind}:</span> {a.title}</span>
              <span className="text-xs text-muted-foreground">Based on: {a.basis.map(sourceName).join(', ')}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

// --- views -----------------------------------------------------------------------

export function ExtractView() {
  const steps = ['Sources', 'Processing', 'Extracted Data', 'Analysis', 'Review']
  const [step, setStep] = useState(2)
  return (
    <section className="flex flex-col gap-5">
      <Steps steps={steps} current={step} onStep={setStep} />
      {step === 0 && <SourcesStep />}
      {step === 1 && <ProcessingStep />}
      {step === 2 && <ExtractedDataStep />}
      {step === 3 && <AnalysisStep />}
      {step === 4 && (
        <div className="rounded-2xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-xs">
          The reviewer confirms each value, resolves conflicts and fills gaps. Status moves Draft → Review required → Reviewed → Approved; AI output is never approved automatically.
        </div>
      )}
      <div className="flex justify-end gap-2">
        {step > 0 && <Button variant="outline" className="bg-card" onClick={() => setStep(step - 1)}>Back</Button>}
        {step < steps.length - 1 && <Button onClick={() => setStep(step + 1)}>Next</Button>}
      </div>
    </section>
  )
}

export function GenerateView() {
  const steps = ['Select template', 'Add sources', 'Process sources', 'Review extracted data', 'Review analysis', 'Generate draft', 'Review document', 'Export']
  const [step, setStep] = useState(5)
  const counts = { sources: 11, documents: 8, images: 1, recordings: 1, transcripts: 1 }
  const fields = SAMPLE_FIELDS.length
  const supported = SAMPLE_FIELDS.filter((f) => ['Verified', 'Source supported', 'Multiple sources'].includes(f.state)).length
  const review = SAMPLE_FIELDS.filter((f) => f.state === 'Review required' || f.state === 'Conflict').length
  const missing = SAMPLE_FIELDS.filter((f) => f.state === 'Missing').length
  return (
    <section className="flex flex-col gap-5">
      <Steps steps={steps} current={step} onStep={setStep} />
      {step === 0 && <p className="text-sm text-muted-foreground">Template: <b className="text-foreground">Investment Memo</b> (the first template in build; others are coming next).</p>}
      {step === 1 && <SourcesStep />}
      {step === 2 && <ProcessingStep />}
      {step === 3 && <ExtractedDataStep />}
      {step === 4 && <AnalysisStep />}
      {step >= 5 && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <section className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
            <h3 className="text-base font-semibold text-foreground">Investment Memo — Project Apollo</h3>
            <span className="w-fit rounded-full bg-warning-muted px-2.5 py-1 text-xs font-semibold text-warning-foreground">Draft · review required</span>
            <dl className="grid grid-cols-2 gap-y-1.5 text-[13px]">
              <dt className="text-muted-foreground">Sources</dt><dd className="font-semibold">{counts.sources}</dd>
              <dt className="text-muted-foreground">Documents</dt><dd>{counts.documents}</dd>
              <dt className="text-muted-foreground">Images</dt><dd>{counts.images}</dd>
              <dt className="text-muted-foreground">Meeting recordings</dt><dd>{counts.recordings}</dd>
              <dt className="text-muted-foreground">Transcripts</dt><dd>{counts.transcripts}</dd>
              <dt className="mt-2 text-muted-foreground">Extracted fields</dt><dd className="mt-2 font-semibold">{fields}</dd>
              <dt className="text-muted-foreground">Source supported</dt><dd className="text-success">{supported}</dd>
              <dt className="text-muted-foreground">Review required</dt><dd className="text-warning-foreground">{review}</dd>
              <dt className="text-muted-foreground">Missing</dt><dd className="text-muted-foreground">{missing}</dd>
            </dl>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="bg-card" onClick={() => setStep(3)}>Review extracted data</Button>
              <Button size="sm" disabled title="Needs the LLM and template services">Generate draft</Button>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3">
              {['Preview', 'Review sources', 'Export DOCX', 'Export PDF'].map((a) => (
                <Button key={a} size="sm" variant="outline" className="bg-card" disabled title="Needs the document generation service">{a}</Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Future: Save to SharePoint.</p>
          </section>
          <section className="rounded-2xl border border-border/70 bg-card shadow-xs">
            <h3 className="border-b border-border/70 px-4 py-2.5 text-sm font-semibold text-foreground">Sections</h3>
            <ul>
              {MEMO_SECTIONS.map((s) => (
                <li key={s.name} className="flex items-center gap-3 border-b border-border/60 px-4 py-2 last:border-b-0">
                  <span className="flex-1 text-sm text-foreground">{s.name}</span>
                  <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', s.state === 'Review required' ? 'bg-warning-muted text-warning-foreground' : s.state === 'Not generated' ? 'bg-muted text-muted-foreground' : 'bg-brand-muted text-primary')}>
                    {s.state}
                  </span>
                  <Button size="sm" variant="ghost" className="text-primary" disabled title="Section regeneration comes with the generation service">
                    <RefreshCw data-icon="inline-start" />
                    Regenerate section
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      <SampleNote>Sample counts from the sample sources. Nothing is generated or exported in this preview.</SampleNote>
    </section>
  )
}

export function AskView() {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="flex flex-col gap-1 rounded-2xl border border-border/70 bg-card p-3 shadow-xs">
        <Button size="sm" className="mb-2" disabled title="Needs the conversation service">New conversation</Button>
        <p className="px-2 text-xs font-semibold text-muted-foreground">Recent</p>
        <span className="rounded-lg bg-brand-muted/60 px-2 py-2 text-sm font-medium text-primary">Project Apollo — revenue</span>
      </aside>
      <section className="flex flex-col gap-4 rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
        <div className="ml-auto max-w-[80%] rounded-2xl rounded-tr-md bg-primary px-4 py-3 text-[15px] text-primary-foreground">
          What was Project Apollo&apos;s revenue last year, and what did management say about integration?
        </div>
        <div className="flex flex-col gap-2 rounded-2xl rounded-tl-md border border-border/70 bg-card px-4 py-3 text-[15px] leading-relaxed text-foreground">
          <p>
            The sources disagree on FY2025 revenue: the annual report states <b>£480m</b><sup className="text-primary">[1]</sup>, while the financial model shows <b>£492m</b><sup className="text-primary">[2]</sup>. On integration, the CFO said it is expected to take 18–24 months<sup className="text-primary">[3]</sup>.
          </p>
          <ol className="mt-1 flex flex-col gap-1 border-t border-border/70 pt-2 text-xs text-muted-foreground">
            <li>[1] FY2025 Annual Report.pdf · page 47</li>
            <li>[2] Financial Model v7.xlsx · P&amp;L!D14</li>
            <li>[3] Management Meeting.mp4 · 00:38:14 — CFO</li>
          </ol>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-input bg-background px-3 py-2">
          <input disabled placeholder="Ask about your authorised Microsoft 365 knowledge…" className="flex-1 bg-transparent text-sm outline-none" aria-label="Ask RenOrisX AI" />
          <Button size="icon-sm" disabled aria-label="Send"><ArrowUp /></Button>
        </div>
        <SampleNote>Example conversation: answers will only ever use content you are authorised to see, with citations.</SampleNote>
      </section>
    </div>
  )
}
