'use client'

import { useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowRight,
  BookOpenText,
  FileOutput,
  FileSearch,
  FolderClock,
  History,
  House,
  Info,
  LibraryBig,
  MessagesSquare,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { PlatformChrome } from '@/components/platform/platform-chrome'
import { AskView, ExtractView, GenerateView } from '@/components/platform/ai/ai-workflows'
import { TEMPLATES, type AiTemplate } from '@/lib/platform/ai-sample'

/**
 * RenOrisX AI: UI preview (front end only).
 *
 * No model, search index, OCR, transcription or document generation is
 * connected, and nothing is sent anywhere. The screens use labelled sample
 * data (`lib/platform/ai-sample.ts`) so the design can be reviewed before the
 * backend in docs/design/renorisx-ai-architecture.md is built.
 */

export type AiView = 'home' | 'ask' | 'extract' | 'generate' | 'templates' | 'documents' | 'history'

const NAV: { id: AiView; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'ask', label: 'Ask AI', icon: MessagesSquare },
  { id: 'extract', label: 'Extract & Analyse', icon: FileSearch },
  { id: 'generate', label: 'Generate Document', icon: FileOutput },
  { id: 'templates', label: 'Template Library', icon: LibraryBig },
  { id: 'documents', label: 'My Documents', icon: FolderClock },
  { id: 'history', label: 'History', icon: History },
]

export function AiModule() {
  const [view, setView] = useState<AiView>('home')
  return (
    <PlatformChrome section="ai">
      <div className="flex w-full max-w-7xl flex-col gap-5 px-4 py-6 md:px-8">
        <div className="flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
          <img src="/brand/renorisx/ai.png" alt="" width={48} height={48} className="size-12 object-contain" />
          <div>
            <h1 className="text-[26px] leading-8 font-semibold tracking-tight text-foreground">RenOrisX AI</h1>
            <p className="text-sm text-muted-foreground">
              Turn enterprise knowledge into trusted answers, structured insight and controlled business documents.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-primary/15 bg-brand-muted/50 px-4 py-2.5 text-[13px] text-foreground/80">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <p>
            <b>UI preview.</b> No AI model, search, OCR, transcription or document generation is connected yet. Sources,
            extracted values and documents shown here are sample data for review; nothing is read from or sent to your
            tenant.
          </p>
        </div>

        <nav aria-label="RenOrisX AI" className="flex gap-1 overflow-x-auto border-b border-border/70 [scrollbar-width:none]">
          {NAV.map((n) => {
            const Icon = n.icon
            const active = view === n.id
            return (
              <button
                key={n.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setView(n.id)}
                className={cn(
                  'relative flex shrink-0 items-center gap-2 px-3.5 py-2.5 text-sm font-medium',
                  active ? 'text-primary' : 'text-foreground/75 hover:text-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden />
                {n.label}
                {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />}
              </button>
            )
          })}
          <span className="ml-auto hidden shrink-0 items-center px-3 text-xs text-muted-foreground lg:flex" title="Administrators only, later">
            AI Administration · later
          </span>
        </nav>

        {view === 'home' && <AiHome onGo={setView} />}
        {view === 'ask' && <AskView />}
        {view === 'extract' && <ExtractView />}
        {view === 'generate' && <GenerateView />}
        {view === 'templates' && <TemplateLibrary onUse={() => setView('generate')} />}
        {view === 'documents' && <MyDocuments onOpen={() => setView('generate')} />}
        {view === 'history' && <HistoryView onOpen={() => setView('ask')} />}
      </div>
    </PlatformChrome>
  )
}

function AiHome({ onGo }: { onGo: (v: AiView) => void }) {
  const cards: { view: AiView; icon: LucideIcon; title: string; body: string; action: string }[] = [
    { view: 'ask', icon: MessagesSquare, title: 'Ask RenOrisX AI', body: 'Ask questions across your authorised Microsoft 365 knowledge.', action: 'Ask a question' },
    { view: 'extract', icon: FileSearch, title: 'Extract & Analyse', body: 'Extract structured information from documents, images, recordings and meeting content.', action: 'Start analysis' },
    { view: 'generate', icon: FileOutput, title: 'Generate Document', body: 'Create controlled business documents using approved templates and verified source information.', action: 'Create document' },
  ]
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 md:grid-cols-3">
        {cards.map((c) => {
          const Icon = c.icon
          return (
            <button
              key={c.view}
              type="button"
              onClick={() => onGo(c.view)}
              className="group flex min-h-56 flex-col rounded-2xl border border-border/70 bg-card p-6 text-left shadow-xs transition-all hover:border-primary/40 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              <span className="flex size-12 items-center justify-center rounded-xl bg-brand-muted text-primary" aria-hidden> {/* design-ok: action icon tile, as in the design */}
                <Icon className="size-6" /> {/* design-ok: action icon */}
              </span>
              <span className="mt-4 text-lg font-semibold text-foreground">{c.title}</span>
              <span className="mt-1 flex-1 text-sm text-muted-foreground">{c.body}</span>
              <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
                {c.action}
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => onGo('templates')}
        className="flex items-center gap-4 rounded-2xl border border-border/70 bg-card px-6 py-4 text-left shadow-xs hover:border-primary/40"
      >
        <LibraryBig className="size-6 shrink-0 text-primary" aria-hidden /> {/* design-ok: section icon */}
        <span className="flex flex-1 flex-col">
          <span className="text-base font-semibold text-foreground">Template Library</span>
          <span className="text-sm text-muted-foreground">Browse and manage approved RenOrisX AI document templates.</span>
        </span>
        <ArrowRight className="size-5 text-muted-foreground" aria-hidden />
      </button>
    </div>
  )
}

function TemplateLibrary({ onUse }: { onUse: () => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {TEMPLATES.map((t) => (
        <TemplateCard key={t.id} t={t} onUse={onUse} />
      ))}
    </div>
  )
}

function TemplateCard({ t, onUse }: { t: AiTemplate; onUse: () => void }) {
  const first = t.status === 'First template'
  return (
    <article className={cn('flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-xs', first ? 'border-primary/40' : 'border-border/70')} data-testid="ai-template">
      <div className="flex items-start gap-3">
        <BookOpenText className={cn('mt-0.5 size-5 shrink-0', first ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="text-base font-semibold text-foreground">{t.name}</h3>
          <p className="text-[13px] text-muted-foreground">{t.description}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Category</dt>
        <dd className="text-foreground">{t.category}</dd>
        <dt className="text-muted-foreground">Output</dt>
        <dd className="text-foreground">{t.output}</dd>
        <dt className="text-muted-foreground">Approval</dt>
        <dd className="text-foreground">{t.approval}</dd>
        <dt className="text-muted-foreground">Owner</dt>
        <dd className="text-foreground">{t.owner}</dd>
      </dl>
      <div className="mt-auto flex items-center justify-between gap-2 pt-2">
        <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', first ? 'bg-brand-muted text-primary' : 'bg-muted text-muted-foreground')}>
          {first ? 'First template · in build' : 'Coming next'}
        </span>
        <span className="flex gap-2">
          <Button size="sm" variant="outline" className="bg-card" disabled title="Preview needs the template service">
            Preview
          </Button>
          <Button size="sm" disabled={!first} onClick={onUse}>
            Use template
          </Button>
        </span>
      </div>
    </article>
  )
}

function MyDocuments({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-xs">
      <table className="w-full text-sm" aria-label="My documents">
        <thead>
          <tr className="border-b border-border/70 bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
            <th className="px-4 py-2.5">Name</th>
            <th className="px-4 py-2.5">Template</th>
            <th className="px-4 py-2.5">Created</th>
            <th className="px-4 py-2.5">Status</th>
            <th className="px-4 py-2.5">Sources</th>
            <th className="px-4 py-2.5">Output</th>
            <th className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr className="hover:bg-muted/30">
            <td className="px-4 py-3 font-semibold text-foreground">Investment Memo — Project Apollo</td>
            <td className="px-4 py-3">Investment Memo</td>
            <td className="px-4 py-3 text-muted-foreground">Sample</td>
            <td className="px-4 py-3"><span className="rounded-full bg-warning-muted px-2.5 py-1 text-xs font-semibold text-warning-foreground">Review required</span></td>
            <td className="px-4 py-3">11</td>
            <td className="px-4 py-3 text-muted-foreground">Not exported</td>
            <td className="px-4 py-3 text-right">
              <Button size="sm" variant="outline" className="bg-card" onClick={onOpen}>Continue review</Button>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">Sample data · documents you generate will be listed here, only yours.</p>
    </section>
  )
}

function HistoryView({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-card p-5 shadow-xs">
      <h2 className="text-base font-semibold text-foreground">Recent conversations</h2>
      <button type="button" onClick={onOpen} className="flex items-center justify-between rounded-lg px-3 py-2.5 text-left hover:bg-muted/50">
        <span className="text-sm font-medium text-foreground">Project Apollo — revenue and integration risk</span>
        <span className="text-xs text-muted-foreground">Sample</span>
      </button>
      <p className="px-3 text-xs text-muted-foreground">Conversations are private to you: rename and delete come with the conversation service.</p>
    </section>
  )
}
