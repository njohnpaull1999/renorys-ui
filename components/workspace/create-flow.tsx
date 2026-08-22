'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, Sparkles, X } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import {
  flowScripts,
  type FlowOption,
} from '@/components/workspace/flow-scripts'
import {
  type FlowStatus,
  WorkspaceSummaryPanel,
} from '@/components/workspace/workspace-summary-panel'

interface Message {
  id: number
  role: 'assistant' | 'user'
  text: string
}

export function CreateFlow({
  intent,
  seedPrompt,
  onClose,
}: {
  intent: string
  seedPrompt?: string
  onClose: () => void
}) {
  const script = flowScripts[intent] ?? flowScripts.create

  const [messages, setMessages] = useState<Message[]>([])
  const [summary, setSummary] = useState<Record<string, string>>({})
  const [stepIndex, setStepIndex] = useState(0)
  const [status, setStatus] = useState<FlowStatus>('collecting')
  const [typing, setTyping] = useState(false)
  const [provisioningIndex, setProvisioningIndex] = useState(0)
  const [draft, setDraft] = useState('')

  const idRef = useRef(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const nextId = () => ++idRef.current

  // initialise the conversation
  useEffect(() => {
    const openerMsg: Message = {
      id: nextId(),
      role: 'assistant',
      text: script.opener,
    }
    const initial: Message[] = [openerMsg]
    if (seedPrompt?.trim()) {
      initial.push({ id: nextId(), role: 'user', text: seedPrompt.trim() })
    }
    setMessages(initial)
    setTyping(true)
    const t = setTimeout(() => {
      setMessages((m) => [
        ...m,
        { id: nextId(), role: 'assistant', text: script.steps[0].assistant },
      ])
      setTyping(false)
    }, 650)
    timers.current.push(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent])

  // cleanup timers on unmount
  useEffect(() => {
    return () => timers.current.forEach(clearTimeout)
  }, [])

  // autoscroll
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages, typing, status])

  const currentStep = script.steps[stepIndex]

  function answer(reply: string, patch: Record<string, string>) {
    if (typing || status !== 'collecting') return
    setMessages((m) => [...m, { id: nextId(), role: 'user', text: reply }])
    if (Object.keys(patch).length) {
      setSummary((s) => ({ ...s, ...patch }))
    }

    const isLast = stepIndex >= script.steps.length - 1
    setTyping(true)
    const t = setTimeout(() => {
      if (isLast) {
        setMessages((m) => [
          ...m,
          {
            id: nextId(),
            role: 'assistant',
            text: `Everything checks out against policy. Review the summary on the right — when you're ready I'll ${script.primaryCta.toLowerCase()}.`,
          },
        ])
        setStatus('ready')
      } else {
        const next = stepIndex + 1
        setMessages((m) => [
          ...m,
          {
            id: nextId(),
            role: 'assistant',
            text: script.steps[next].assistant,
          },
        ])
        setStepIndex(next)
      }
      setTyping(false)
    }, 650)
    timers.current.push(t)
  }

  function handleOption(opt: FlowOption) {
    answer(opt.reply, opt.patch)
  }

  function handleTextSubmit() {
    const value = draft.trim()
    if (!value || !currentStep || currentStep.kind !== 'text') return
    const reply = `${currentStep.replyPrefix ?? ''}${value}`
    answer(reply, currentStep.field ? { [currentStep.field]: value } : {})
    setDraft('')
  }

  function runProvisioning() {
    setStatus('provisioning')
    setProvisioningIndex(0)
    script.provisioningSteps.forEach((_, i) => {
      const t = setTimeout(
        () => {
          setProvisioningIndex(i + 1)
          if (i === script.provisioningSteps.length - 1) {
            const done = setTimeout(() => {
              setStatus('done')
              setMessages((m) => [
                ...m,
                {
                  id: nextId(),
                  role: 'assistant',
                  text: `${script.successTitle}. ${script.successBody}`,
                },
              ])
            }, 700)
            timers.current.push(done)
          }
        },
        (i + 1) * 900,
      )
      timers.current.push(t)
    })
  }

  const showChips =
    status === 'collecting' && !typing && currentStep?.kind === 'options'
  const showComposer =
    status === 'collecting' && !typing && currentStep?.kind === 'text'

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background animate-in fade-in duration-200">
      {/* header */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4 md:px-6">
        <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Sparkles className="size-4" />
        </span>
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold text-foreground">
            {script.title}
          </span>
          <span className="text-xs text-muted-foreground">
            Guided by Polaris · policy-aware
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto"
          onClick={onClose}
          aria-label="Close"
        >
          <X className="size-4" />
        </Button>
      </header>

      {/* split body */}
      <div className="flex min-h-0 flex-1">
        {/* conversation */}
        <div className="flex min-w-0 flex-1 flex-col">
          <ScrollArea className="min-h-0 flex-1">
            <div
              ref={scrollRef}
              className="mx-auto flex h-full max-w-2xl flex-col gap-4 px-4 py-6 md:px-6"
            >
              {messages.map((msg) => (
                <ChatBubble key={msg.id} role={msg.role} text={msg.text} />
              ))}
              {typing && <TypingBubble />}
            </div>
          </ScrollArea>

          {/* composer / actions */}
          <div className="shrink-0 border-t border-border bg-card/60 px-4 py-4 md:px-6">
            <div className="mx-auto max-w-2xl">
              {showChips && currentStep?.options && (
                <div className="flex flex-wrap gap-2">
                  {currentStep.options.map((opt) => (
                    <button
                      key={opt.label}
                      onClick={() => handleOption(opt)}
                      className="rounded-full border border-border bg-background px-3.5 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-brand-muted hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {showComposer && (
                <InputGroup className="h-auto rounded-xl bg-background">
                  <InputGroupTextarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing &&
                        e.keyCode !== 229
                      ) {
                        e.preventDefault()
                        handleTextSubmit()
                      }
                    }}
                    placeholder={currentStep?.placeholder}
                    className="min-h-11 py-3"
                    autoFocus
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      variant="default"
                      size="icon-sm"
                      onClick={handleTextSubmit}
                      disabled={!draft.trim()}
                      aria-label="Send"
                    >
                      <ArrowUp className="size-4" />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              )}

              {status === 'ready' && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    All required details captured and policy-checked.
                  </p>
                  <Button onClick={runProvisioning}>
                    <Sparkles data-icon="inline-start" />
                    {script.primaryCta}
                  </Button>
                </div>
              )}

              {status === 'provisioning' && (
                <p className="text-center text-sm text-muted-foreground">
                  Working through the steps — see progress on the right…
                </p>
              )}

              {status === 'done' && (
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-sm font-medium text-success">
                    <span className="flex size-5 items-center justify-center rounded-full bg-success text-success-foreground">
                      <Check className="size-3" />
                    </span>
                    {script.successTitle}
                  </p>
                  <Button variant="outline" onClick={onClose}>
                    Back to Home
                  </Button>
                </div>
              )}

              {typing && status === 'collecting' && (
                <p className="text-sm text-muted-foreground">Polaris is thinking…</p>
              )}
            </div>
          </div>
        </div>

        {/* live summary */}
        <div className="hidden w-[380px] shrink-0 border-l border-border md:block lg:w-[420px]">
          <WorkspaceSummaryPanel
            script={script}
            summary={summary}
            status={status}
            provisioningIndex={provisioningIndex}
          />
        </div>
      </div>
    </div>
  )
}

function ChatBubble({
  role,
  text,
}: {
  role: 'assistant' | 'user'
  text: string
}) {
  const isUser = role === 'user'
  return (
    <div
      className={cn(
        'flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300',
        isUser && 'flex-row-reverse',
      )}
    >
      {!isUser && (
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Sparkles className="size-3.5" />
        </span>
      )}
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed',
          isUser
            ? 'rounded-tr-sm bg-primary text-primary-foreground'
            : 'rounded-tl-sm bg-muted text-foreground',
        )}
      >
        {text}
      </div>
    </div>
  )
}

function TypingBubble() {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        <Sparkles className="size-3.5" />
      </span>
      <div className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-muted px-4 py-3">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 animate-bounce rounded-full bg-muted-foreground/50"
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </div>
    </div>
  )
}
