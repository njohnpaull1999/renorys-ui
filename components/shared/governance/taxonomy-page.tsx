'use client'

/**
 * Taxonomy (spec 16): why metadata matters for AI, how much of the estate is
 * tagged (the AI-readiness score), the term sets, and tagging a workspace.
 */

import { useCallback, useEffect, useState } from 'react'
import { BrainCircuit, Database } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { Panel } from '@/components/shared/panel'
import { ProgressBar } from '@/components/shared/progress-bar'
import { Stat } from '@/components/shared/stat'
import { ToneBadge, type Tone } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { TagWorkspacePanel } from '@/components/shared/governance/taxonomy-tagging'
import { TermSetsPanel } from '@/components/shared/governance/taxonomy-terms'
import { ApiError, isApiConfigured } from '@/lib/api/client'
import { getTaxonomyCoverage, listTermSets, type TaxonomyCoverage, type TermSet } from '@/lib/api/taxonomy'

function readinessTone(score: number): Tone {
  if (score >= 80) return 'success'
  if (score >= 50) return 'info'
  if (score > 0) return 'warning'
  return 'neutral'
}

export function TaxonomyPage(_: { navigate: Navigate }) {
  const [termSets, setTermSets] = useState<TermSet[] | null>(null)
  const [cov, setCov] = useState<TaxonomyCoverage | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadCoverage = useCallback(() => {
    if (!isApiConfigured) return
    getTaxonomyCoverage()
      .then(setCov)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'The coverage couldn’t be loaded.'))
  }, [])

  useEffect(() => {
    if (!isApiConfigured) return
    const ctrl = new AbortController()
    listTermSets(ctrl.signal)
      .then(setTermSets)
      .catch((e) => !ctrl.signal.aborted && setError(e instanceof ApiError ? e.message : 'The term sets couldn’t be loaded.'))
    loadCoverage()
    return () => ctrl.abort()
  }, [loadCoverage])

  const replaceSet = (ts: TermSet) => {
    setTermSets((sets) => sets?.map((s) => (s.id === ts.id ? ts : s)) ?? null)
    loadCoverage()
  }

  return (
    <div className="flex w-full flex-1 flex-col gap-4 p-4 md:px-6 md:py-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">Taxonomy</h1>
        <p className="text-sm text-muted-foreground">
          Shared term sets for tagging workspaces — the metadata that search, records management and AI rely on.
        </p>
      </div>

      <Alert data-testid="taxonomy-ai-explainer">
        <BrainCircuit />
        <AlertTitle>AI and Copilot Readiness</AlertTitle>
        <AlertDescription>
          Next-generation AI assistants such as Microsoft Copilot rely heavily on clean metadata. A well-defined taxonomy
          helps AI understand the context, relationships and business value of documents, resulting in more accurate
          search, summaries and answers.
        </AlertDescription>
      </Alert>

      {!isApiConfigured && (
        <Alert>
          <AlertTitle>No API configured</AlertTitle>
          <AlertDescription>Set NEXT_PUBLIC_POLARIS_API_URL to manage the taxonomy.</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertTitle>Taxonomy unavailable</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Panel
        title="Coverage and AI readiness"
        description="The readiness score is the average share of workspaces tagged from each core term set (Project / Deal is shown but not scored)."
      >
        {!cov ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                label="AI readiness"
                value={`${cov.readinessScore}%`}
                hint={<ToneBadge tone={readinessTone(cov.readinessScore)}>{cov.readinessLabel}</ToneBadge>}
              />
              <Stat label="Workspaces" value={cov.workspaces.toLocaleString()} hint="Governed, not deleted" />
              <Stat label="Tagged" value={cov.taggedWorkspaces.toLocaleString()} hint="At least one term" />
              <Stat label="Fully tagged" value={cov.fullyTagged.toLocaleString()} hint="Every scored term set" />
            </div>
            <ul className="grid gap-x-6 gap-y-3 md:grid-cols-2">
              {cov.termSets.map((r) => (
                <li key={r.id} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="font-medium">
                      {r.name}
                      {!r.countsTowardReadiness && <span className="font-normal text-muted-foreground"> · not scored</span>}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {r.tagged} of {r.total}
                    </span>
                  </div>
                  <ProgressBar value={r.percent} label={`${r.name} coverage`} tone={readinessTone(r.percent)} />
                </li>
              ))}
            </ul>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Database className="size-3.5" />
              Terms are kept in the {cov.provider.label}.
              {cov.provider.note ? ` ${cov.provider.note}` : ''}
            </p>
          </div>
        )}
      </Panel>

      {termSets === null ? (
        isApiConfigured && !error && <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <TermSetsPanel termSets={termSets} onChanged={replaceSet} />
          <TagWorkspacePanel termSets={termSets} onSaved={loadCoverage} />
        </div>
      )}
    </div>
  )
}
