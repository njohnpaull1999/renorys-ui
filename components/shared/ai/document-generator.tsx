'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { getAiActions, getAiEngine, listAiSources, type AiAction, type AiDraft, type AiEngineInfo, type AiSource } from '@/lib/api/ai'
import { ApiError, isApiConfigured } from '@/lib/api/client'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Navigate } from '@/components/shared/views'
import {
  AskPanel,
  CapabilitySelector,
  GeneratePanel,
  SearchPanel,
  SummarisePanel,
} from '@/components/shared/ai/docgen-actions'
import { EngineBadge } from '@/components/shared/ai/docgen-draft'
import { SourceAdder, SourceList } from '@/components/shared/ai/docgen-sources'
import { CreateAiOutputWizard } from '@/components/shared/ai/docgen-wizard'

/**
 * AI Document Generator (services/api/app/api/routes/ai.py): add a source,
 * choose what the AI should do with it, and turn the result into a Word,
 * PowerPoint, Excel or PDF file or a document in a workspace.
 */
export function AiDocumentGeneratorPage(_: { navigate: Navigate }) {
  const [engine, setEngine] = useState<AiEngineInfo | null>(null)
  const [actions, setActions] = useState<AiAction[]>([])
  const [sources, setSources] = useState<AiSource[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [action, setAction] = useState<string | null>(null)
  const [tab, setTab] = useState('assistant')
  const [error, setError] = useState<string | null>(null)
  // One draft per action/source, so switching back and forth keeps the work.
  const [drafts, setDrafts] = useState<Record<string, AiDraft>>({})

  const load = useCallback(async () => {
    if (!isApiConfigured) return
    try {
      const [e, a, s] = await Promise.all([getAiEngine(), getAiActions(), listAiSources()])
      setEngine(e)
      setActions(a)
      setSources(s)
      setSelectedId((cur) => cur ?? s.find((x) => x.status === 'ready')?.id ?? null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The AI Document Generator could not be loaded.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const selected = useMemo(() => sources.find((s) => s.id === selectedId) ?? null, [sources, selectedId])
  const usable = selected?.status === 'ready'
  const draftKey = (a: string) => `${a}:${selectedId}`

  function added(s: AiSource) {
    setSources((cur) => [s, ...cur.filter((x) => x.id !== s.id)])
    setSelectedId(s.id)
  }

  function removed(id: string) {
    setSources((cur) => cur.filter((x) => x.id !== id))
    if (selectedId === id) setSelectedId(null)
  }

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5" data-testid="ai-document-generator">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">AI Document Generator</h1>
          <p className="text-sm text-muted-foreground">
            Turn a transcript, file or SharePoint content into answers, summaries and governed documents.
          </p>
        </div>
        {engine && <EngineBadge engine={engine.engine} isModel={engine.isModel} />}
      </div>

      {!isApiConfigured && (
        <Alert>
          <AlertTitle>No API configured</AlertTitle>
          <AlertDescription>
            Set NEXT_PUBLIC_POLARIS_API_URL to the PolarisX API to use the AI Document Generator.
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {engine && !engine.isModel && (
        <Alert>
          <AlertDescription>
            No AI model is connected, so the demo engine is running: it fills sections with sentences quoted from your
            source and never adds facts of its own. Anything it can&apos;t find is marked “Not stated in the source”.
          </AlertDescription>
        </Alert>
      )}

      {isApiConfigured && !engine && !error && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {engine && (
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList>
            <TabsTrigger value="assistant">Work with a source</TabsTrigger>
            <TabsTrigger value="wizard" data-testid="ai-tab-wizard">
              Create AI Output
            </TabsTrigger>
          </TabsList>

          <TabsContent value="assistant" className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add source</CardTitle>
                <CardDescription>
                  Paste a SharePoint URL (site, library, folder or file) or text, or add a file, transcript, audio or
                  video. The selected source is what the AI works on.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <SourceAdder onAdded={added} sampleAvailable={!!engine.sample} />
                <SourceList sources={sources} selectedId={selectedId} onSelect={setSelectedId} onRemoved={removed} />
              </CardContent>
            </Card>

            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-base font-semibold text-foreground">What should the AI do?</h2>
                <p className="text-sm text-muted-foreground">
                  {selected
                    ? usable
                      ? `Working on “${selected.name}”.`
                      : `“${selected.name}” has no readable text yet — ${selected.message || 'choose another source.'}`
                    : 'Add or select a source first.'}
                </p>
              </div>
              <CapabilitySelector actions={actions} selected={action} onSelect={setAction} disabled={!usable} />
            </div>

            {usable && selectedId && action === 'answer' && <AskPanel key={selectedId} sourceId={selectedId} />}
            {usable && selectedId && action === 'search' && <SearchPanel key={selectedId} sourceId={selectedId} />}
            {usable && selectedId && action === 'summarise' && (
              <SummarisePanel
                key={selectedId}
                sourceId={selectedId}
                draft={drafts[draftKey('summarise')] ?? null}
                onDraft={(d) => setDrafts((cur) => ({ ...cur, [draftKey('summarise')]: d }))}
              />
            )}
            {usable && selectedId && action === 'generate' && (
              <GeneratePanel
                key={selectedId}
                sourceId={selectedId}
                templates={engine.templates}
                draft={drafts[draftKey('generate')] ?? null}
                onDraft={(d) => setDrafts((cur) => ({ ...cur, [draftKey('generate')]: d }))}
              />
            )}
          </TabsContent>

          <TabsContent value="wizard">
            <CreateAiOutputWizard
              engine={engine}
              sources={sources}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onSourceAdded={added}
              onSourceRemoved={removed}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}
