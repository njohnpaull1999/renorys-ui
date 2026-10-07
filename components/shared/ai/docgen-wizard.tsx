'use client'

import { useState } from 'react'
import { CheckCircle2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import { createAiDraft, downloadDraft, type AiDraft, type AiEngineInfo, type AiSource, type ExportFormat } from '@/lib/api/ai'
import { ApiError } from '@/lib/api/client'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { parseSections, TemplatePicker } from '@/components/shared/ai/docgen-actions'
import { DraftEditor } from '@/components/shared/ai/docgen-draft'
import { SourceAdder, SourceList } from '@/components/shared/ai/docgen-sources'

const FORMATS: { id: ExportFormat; label: string; hint: string }[] = [
  { id: 'docx', label: 'Word', hint: 'A .docx document with a heading per section' },
  { id: 'pptx', label: 'PowerPoint', hint: 'A .pptx deck: a title slide, then a slide per section' },
  { id: 'xlsx', label: 'Excel', hint: 'A .xlsx sheet with one row per section (Field | Value)' },
  { id: 'pdf', label: 'PDF', hint: 'A paginated PDF' },
]

const CLASSIFICATION_HINT: Record<string, string> = {
  Internal: 'For anyone inside the organisation.',
  Confidential: 'For named teams or people only.',
  'Strictly Confidential': 'The most sensitive: a small, named audience.',
}

function Step({ n, title, done, active }: { n: number; title: string; done: boolean; active: boolean }) {
  return (
    <li className="flex items-center gap-2">
      {done ? (
        <CheckCircle2 className="size-5 text-primary" aria-hidden />
      ) : (
        <span
          className={cn(
            'flex size-5 items-center justify-center rounded-full border text-xs',
            active ? 'border-primary text-primary' : 'text-muted-foreground',
          )}
          aria-hidden
        >
          {n}
        </span>
      )}
      <span className={cn('text-sm', active || done ? 'font-medium text-foreground' : 'text-muted-foreground')}>
        Step {n}: {title}
      </span>
    </li>
  )
}

/** Create AI Output: add source → choose template → generate → edit with AI. */
export function CreateAiOutputWizard({
  engine,
  sources,
  selectedId,
  onSelect,
  onSourceAdded,
  onSourceRemoved,
}: {
  engine: AiEngineInfo
  sources: AiSource[]
  selectedId: string | null
  onSelect: (id: string) => void
  onSourceAdded: (s: AiSource) => void
  onSourceRemoved: (id: string) => void
}) {
  const [template, setTemplate] = useState('project-proposal')
  const [custom, setCustom] = useState('')
  const [format, setFormat] = useState<ExportFormat>('docx')
  const [classification, setClassification] = useState('Internal')
  const [include, setInclude] = useState<string[]>(engine.summarySections)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [draft, setDraft] = useState<AiDraft | null>(null)

  const source = sources.find((s) => s.id === selectedId)
  const ready = source?.status === 'ready'
  const templateOk = template !== 'custom' || parseSections(custom).length > 0

  async function generate() {
    if (!source) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const d = await createAiDraft({
        sourceId: source.id,
        template,
        customSections: template === 'custom' ? parseSections(custom) : undefined,
        include,
        classification,
      })
      setDraft(d)
      const name = await downloadDraft(d.id, format)
      setNotice(`Generated and downloaded ${name}. Review it below and use Edit with AI to refine it.`)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Progress">
        <Step n={1} title="Add source" done={!!ready} active={!ready} />
        <Step n={2} title="Choose template" done={!!ready && templateOk && !!draft} active={!!ready && !draft} />
        <Step n={3} title="Generate draft" done={!!draft} active={!!ready && templateOk && !draft} />
        <Step n={4} title="Edit with AI" done={false} active={!!draft} />
      </ol>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Step 1: Add source</CardTitle>
              <CardDescription>Upload a file or transcript, or pick a source you added earlier.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <SourceAdder
                compact
                kinds="basic"
                sampleAvailable={!!engine.sample}
                onAdded={(s) => {
                  onSourceAdded(s)
                  setDraft(null)
                }}
              />
              <SourceList
                sources={sources}
                selectedId={selectedId}
                onSelect={(id) => {
                  onSelect(id)
                  setDraft(null)
                }}
                onRemoved={onSourceRemoved}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Step 2: Choose template</CardTitle>
              <CardDescription>The document type to produce from the source.</CardDescription>
            </CardHeader>
            <CardContent>
              <TemplatePicker
                templates={engine.templates}
                value={template}
                onChange={setTemplate}
                customSections={custom}
                onCustomSections={setCustom}
              />
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit lg:sticky lg:top-4">
          <CardHeader>
            <CardTitle className="text-base">Output settings</CardTitle>
            <CardDescription>Format, classification and what to include.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-foreground">Format</legend>
              <RadioGroup value={format} onValueChange={(v) => setFormat(v as ExportFormat)} className="grid grid-cols-2 gap-2">
                {FORMATS.map((f) => (
                  <Tooltip key={f.id}>
                    <TooltipTrigger
                      render={<label htmlFor={`fmt-${f.id}`} className="flex items-center gap-2 text-sm text-foreground" />}
                    >
                      <RadioGroupItem id={`fmt-${f.id}`} value={f.id} /> {f.label}
                    </TooltipTrigger>
                    <TooltipContent>{f.hint}</TooltipContent>
                  </Tooltip>
                ))}
              </RadioGroup>
            </fieldset>
            <Separator />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-foreground">Classification</legend>
              <RadioGroup value={classification} onValueChange={(v) => setClassification(String(v))} className="gap-2">
                {engine.classifications.map((c) => (
                  <Tooltip key={c}>
                    <TooltipTrigger
                      render={<label htmlFor={`cls-${c}`} className="flex items-center gap-2 text-sm text-foreground" />}
                    >
                      <RadioGroupItem id={`cls-${c}`} value={c} /> {c}
                    </TooltipTrigger>
                    <TooltipContent>{CLASSIFICATION_HINT[c] ?? c} Printed in the header and footer.</TooltipContent>
                  </Tooltip>
                ))}
              </RadioGroup>
            </fieldset>
            <Separator />
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-foreground">Include</legend>
              {engine.summarySections.map((s) => (
                <label key={s} htmlFor={`inc-${s}`} className="flex items-center gap-2 text-sm text-foreground">
                  <Checkbox
                    id={`inc-${s}`}
                    checked={include.includes(s)}
                    onCheckedChange={(checked) =>
                      setInclude((cur) =>
                        checked ? engine.summarySections.filter((x) => x === s || cur.includes(x)) : cur.filter((x) => x !== s),
                      )
                    }
                  />
                  {s}
                </label>
              ))}
              <p className="text-xs text-muted-foreground">Added after the template&apos;s own sections.</p>
            </fieldset>
            <Button
              disabled={!ready || !templateOk || busy}
              onClick={() => void generate()}
              data-testid="ai-generate-document"
            >
              {busy ? 'Generating…' : 'Generate Document'}
            </Button>
            {!ready && <p className="text-xs text-muted-foreground">Select a source with readable text first.</p>}
          </CardContent>
        </Card>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
      {draft && (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-foreground">Step 3 and 4: review and edit with AI</h2>
          <DraftEditor draft={draft} onChange={setDraft} />
        </div>
      )}
    </div>
  )
}
