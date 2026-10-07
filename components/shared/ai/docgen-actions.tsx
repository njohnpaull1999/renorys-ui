'use client'

import { useState } from 'react'
import { FileStack, ListChecks, MessageSquareText, Plug, Search, Workflow } from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  askAiSource,
  createAiDraft,
  searchAiSource,
  summariseAiSource,
  type AiAction,
  type AiAnswer,
  type AiDraft,
  type AiSearchResult,
  type AiTemplate,
} from '@/lib/api/ai'
import { ApiError } from '@/lib/api/client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DraftEditor } from '@/components/shared/ai/docgen-draft'

const actionIcon: Record<string, typeof Search> = {
  answer: MessageSquareText,
  summarise: ListChecks,
  generate: FileStack,
  search: Search,
  'power-automate': Workflow,
  'approved-systems': Plug,
}

function errorText(err: unknown) {
  return err instanceof ApiError ? err.message : 'Something went wrong. Try again.'
}

/** "What do you want the AI to do?" — one card per configured action. */
export function CapabilitySelector({
  actions,
  selected,
  onSelect,
  disabled,
}: {
  actions: AiAction[]
  selected: string | null
  onSelect: (id: string) => void
  disabled: boolean
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="ai-capabilities">
      {actions.map((a) => {
        const Icon = actionIcon[a.id] ?? FileStack
        const active = selected === a.id
        const usable = a.available && !disabled
        return (
          <Tooltip key={a.id}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-pressed={active}
                  disabled={!usable}
                  onClick={() => onSelect(a.id)}
                  className={cn(
                    'flex flex-col items-start gap-1.5 rounded-xl border bg-card p-4 text-left transition-colors',
                    'outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                    usable ? 'hover:bg-muted/50' : 'cursor-not-allowed opacity-60',
                    active && 'border-primary ring-1 ring-primary',
                  )}
                />
              }
            >
              <span className="flex w-full items-center gap-2">
                <Icon className="size-4 text-muted-foreground" aria-hidden />
                <span className="text-sm font-medium text-foreground">{a.label}</span>
                {!a.available && (
                  <Badge variant="outline" className="ml-auto text-muted-foreground">
                    Not connected
                  </Badge>
                )}
              </span>
              <span className="text-xs text-muted-foreground">{a.available ? a.description : a.status}</span>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs">
              {!a.available ? a.status : disabled ? 'Add a source with readable text first.' : a.description}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}

export function AskPanel({ sourceId }: { sourceId: string }) {
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<(AiAnswer & { question: string })[]>([])

  async function ask() {
    const q = question.trim()
    if (!q) return
    setBusy(true)
    setError(null)
    try {
      const answer = await askAiSource(sourceId, q)
      setHistory((h) => [{ ...answer, question: q }, ...h])
      setQuestion('')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Answer questions</CardTitle>
        <CardDescription>Answers come only from the selected source, with the sentences they rely on.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex gap-2">
          <Input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void ask()
            }}
            placeholder="e.g. What is the cost? Who owns the project? What are the risks?"
            aria-label="Question"
            data-testid="ai-question"
          />
          <Button disabled={busy || !question.trim()} onClick={() => void ask()}>
            {busy ? 'Asking…' : 'Ask'}
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {busy && <Skeleton className="h-16 w-full" />}
        {history.map((h, i) => (
          <div key={i} className="flex flex-col gap-1.5 rounded-lg border p-3">
            <p className="text-sm font-medium text-foreground">{h.question}</p>
            <p className="text-sm whitespace-pre-wrap text-foreground">{h.answer}</p>
            {h.evidence.length > 0 && (
              <ul className="flex flex-col gap-1 border-l-2 pl-3">
                {h.evidence.map((e, j) => (
                  <li key={j} className="text-xs text-muted-foreground">
                    {e}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export function SearchPanel({ sourceId }: { sourceId: string }) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AiSearchResult | null>(null)

  async function search() {
    if (!query.trim()) return
    setBusy(true)
    setError(null)
    try {
      setResult(await searchAiSource(sourceId, query.trim()))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Search workspace</CardTitle>
        <CardDescription>
          Keyword search over the selected source and the names of workspaces you belong to.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void search()
            }}
            placeholder="e.g. SharePoint metadata"
            aria-label="Search"
          />
          <Button disabled={busy || !query.trim()} onClick={() => void search()}>
            Search
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {result && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <h3 className="text-sm font-semibold text-foreground">
                In the source ({result.total} match{result.total === 1 ? '' : 'es'})
              </h3>
              {result.passages.length ? (
                <ul className="flex flex-col gap-1.5">
                  {result.passages.map((p, i) => (
                    <li key={i} className="rounded-md border px-3 py-2 text-sm text-foreground">
                      {p}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No matching passages.</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="text-sm font-semibold text-foreground">Your workspaces</h3>
              {result.workspaces.length ? (
                <ul className="flex flex-col gap-1">
                  {result.workspaces.map((w) => (
                    <li key={w.id} className="text-sm text-foreground">
                      {w.siteUrl ? (
                        <a className="text-primary underline-offset-4 hover:underline" href={w.siteUrl} target="_blank" rel="noreferrer">
                          {w.displayName}
                        </a>
                      ) : (
                        w.displayName
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No workspace names match.</p>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function SummarisePanel({
  sourceId,
  draft,
  onDraft,
}: {
  sourceId: string
  draft: AiDraft | null
  onDraft: (d: AiDraft) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function summarise() {
    setBusy(true)
    setError(null)
    try {
      onDraft(await summariseAiSource(sourceId))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Summarise content</CardTitle>
          <CardDescription>Summary, key decisions, actions, owners, dates, risks and recommendations.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <div>
            <Button disabled={busy} onClick={() => void summarise()} data-testid="ai-summarise">
              {busy ? 'Summarising…' : draft ? 'Summarise again' : 'Summarise'}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>
      {busy && !draft && <Skeleton className="h-64 w-full" />}
      {draft && (
        <DraftEditor
          draft={draft}
          onChange={onDraft}
          refineLabel="Ask AI to update this output…"
          refinePlaceholder="Ask AI to update this output… e.g. “Make the executive summary shorter” or “Add more detail about project risks”"
        />
      )}
    </div>
  )
}

/** Template choice (incl. Custom Template section names). */
export function TemplatePicker({
  templates,
  value,
  onChange,
  customSections,
  onCustomSections,
}: {
  templates: AiTemplate[]
  value: string
  onChange: (id: string) => void
  customSections: string
  onCustomSections: (v: string) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup value={value} onValueChange={(v) => onChange(String(v))} className="grid gap-2 sm:grid-cols-2">
        {templates
          .filter((t) => t.id !== 'summary')
          .map((t) => (
            <label
              key={t.id}
              htmlFor={`tpl-${t.id}`}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3 hover:bg-muted/50',
                value === t.id && 'border-primary',
              )}
            >
              <RadioGroupItem id={`tpl-${t.id}`} value={t.id} className="mt-0.5" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{t.name}</span>
                <span className="text-xs text-muted-foreground">{t.description}</span>
                {t.fields.length > 0 && (
                  <Tooltip>
                    <TooltipTrigger render={<span className="w-fit cursor-help text-xs text-muted-foreground underline decoration-dotted underline-offset-4" />}>
                      {t.fields.length} sections
                    </TooltipTrigger>
                    <TooltipContent className="max-w-sm">{t.fields.join(', ')}</TooltipContent>
                  </Tooltip>
                )}
              </span>
            </label>
          ))}
      </RadioGroup>
      {value === 'custom' && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="custom-sections" className="text-sm font-medium text-foreground">
            Section names
          </label>
          <Input
            id="custom-sections"
            value={customSections}
            onChange={(e) => onCustomSections(e.target.value)}
            placeholder="e.g. Background, Goals, Risks, Next steps"
          />
          <p className="text-xs text-muted-foreground">Separate with commas. Each section is filled from the source.</p>
        </div>
      )}
    </div>
  )
}

export const parseSections = (text: string) =>
  text
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)

export function GeneratePanel({
  sourceId,
  templates,
  draft,
  onDraft,
}: {
  sourceId: string
  templates: AiTemplate[]
  draft: AiDraft | null
  onDraft: (d: AiDraft) => void
}) {
  const [template, setTemplate] = useState('project-proposal')
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function generate() {
    setBusy(true)
    setError(null)
    try {
      onDraft(
        await createAiDraft({
          sourceId,
          template,
          customSections: template === 'custom' ? parseSections(custom) : undefined,
        }),
      )
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Generate documents</CardTitle>
          <CardDescription>Choose a template; each section is filled from the selected source.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <TemplatePicker
            templates={templates}
            value={template}
            onChange={setTemplate}
            customSections={custom}
            onCustomSections={setCustom}
          />
          <div>
            <Button
              disabled={busy || (template === 'custom' && !parseSections(custom).length)}
              onClick={() => void generate()}
              data-testid="ai-generate"
            >
              {busy ? 'Generating…' : 'Generate draft'}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>
      {busy && !draft && <Skeleton className="h-64 w-full" />}
      {draft && <DraftEditor draft={draft} onChange={onDraft} />}
    </div>
  )
}
