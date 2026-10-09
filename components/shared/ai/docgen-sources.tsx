'use client'

import { useRef, useState } from 'react'
import {
  AudioLines,
  ChevronDown,
  ClipboardPaste,
  FileText,
  FileUp,
  Folder,
  FolderTree,
  Globe,
  Library,
  Plus,
  Trash2,
  Video,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  addAiSource,
  deleteAiSource,
  fileSourceBody,
  looksLikeUrl,
  SOURCE_KIND_LABEL,
  type AiSource,
  type AiSourceBody,
  type SourceKind,
} from '@/lib/api/ai'
import { ApiError } from '@/lib/api/client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ToneBadge, type Tone } from '@/components/shared/status'

export const SOURCE_INPUT_PLACEHOLDER = 'Paste a SharePoint site, library, folder or file URL, or add another source'

const TEXT_ACCEPT = '.txt,.md,.vtt,.srt,.docx'
const AUDIO_ACCEPT = '.mp3,.wav,.m4a,.aac,.ogg,.wma,.flac,audio/*'
const VIDEO_ACCEPT = '.mp4,.mov,.avi,.mkv,.wmv,.webm,video/*'

const SP_HINTS: Record<string, string> = {
  'sharepoint-site': 'https://cloudaventa.sharepoint.com/sites/<site>',
  'sharepoint-library': 'https://cloudaventa.sharepoint.com/sites/<site>/<library>',
  'sharepoint-folder': 'https://cloudaventa.sharepoint.com/sites/<site>/<library>/<folder>',
  'sharepoint-file': 'https://cloudaventa.sharepoint.com/sites/<site>/<library>/<file>.docx',
}

export const statusTone: Record<AiSource['status'], Tone> = {
  ready: 'success',
  'needs-transcription': 'warning',
  unreadable: 'danger',
}

const statusLabel: Record<AiSource['status'], string> = {
  ready: 'Ready',
  'needs-transcription': 'Needs transcription',
  unreadable: "Couldn't read",
}

const statusHint: Record<AiSource['status'], string> = {
  ready: 'The text is available; every AI action can use this source.',
  'needs-transcription': 'Audio and video need a transcription service before the AI can read them.',
  unreadable: "This source couldn't be turned into text. See the message under it.",
}

function message(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Something went wrong. Try again.'
}

/**
 * The one large input (URL or pasted text) plus the "Add source" menu.
 * Calls `onAdded` with every source the user adds.
 */
export function SourceAdder({
  onAdded,
  sampleAvailable,
  kinds = 'all',
  compact = false,
}: {
  onAdded: (source: AiSource) => void
  sampleAvailable: boolean
  /** "basic" offers only Upload File, Paste Transcript, Upload Audio, Upload Video (the wizard). */
  kinds?: 'all' | 'basic'
  compact?: boolean
}) {
  const [value, setValue] = useState('')
  const [hint, setHint] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const textFile = useRef<HTMLInputElement>(null)
  const audioFile = useRef<HTMLInputElement>(null)
  const videoFile = useRef<HTMLInputElement>(null)

  async function add(body: AiSourceBody) {
    setBusy(true)
    setError(null)
    try {
      const source = await addAiSource(body)
      onAdded(source)
      return true
    } catch (err) {
      setError(message(err))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function submit() {
    const text = value.trim()
    if (!text) return
    const ok = looksLikeUrl(text) ? await add({ url: text }) : await add({ kind: 'paste-transcript', text })
    if (ok) {
      setValue('')
      setHint(null)
    }
  }

  async function pick(input: HTMLInputElement | null, kind: SourceKind) {
    const file = input?.files?.[0]
    if (!input || !file) return
    input.value = ''
    if (kind === 'upload-file') {
      try {
        await add(await fileSourceBody(file))
      } catch {
        setError(`${file.name} couldn't be read in the browser.`)
      }
    } else {
      // Only the name is sent: the service reports that transcription isn't configured.
      await add({ kind, filename: file.name })
    }
  }

  function focusFor(kind: string) {
    setHint(SP_HINTS[kind] ?? null)
    inputRef.current?.focus()
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        {!compact && (
          <Input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit()
            }}
            placeholder={SOURCE_INPUT_PLACEHOLDER}
            aria-label="Source URL or text"
            className="h-11 flex-1 text-base md:text-sm"
            disabled={busy}
            data-testid="ai-source-input"
          />
        )}
        <div className="flex gap-2">
          {!compact && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button className="h-11" onClick={() => void submit()} disabled={busy || !value.trim()} />
                }
              >
                Add
              </TooltipTrigger>
              <TooltipContent>Add the URL (or the pasted text) as a source</TooltipContent>
            </Tooltip>
          )}
          {compact ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy} onClick={() => textFile.current?.click()}>
                <FileUp className="size-4" /> Upload File
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setPasteOpen(true)}>
                <ClipboardPaste className="size-4" /> Paste Transcript
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => audioFile.current?.click()}>
                <AudioLines className="size-4" /> Upload Audio
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => videoFile.current?.click()}>
                <Video className="size-4" /> Upload Video
              </Button>
            </div>
          ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" className="h-11" disabled={busy} data-testid="ai-add-source" />}
            >
              <Plus className="size-4" />
              Add source
              <ChevronDown className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Files and transcripts</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => textFile.current?.click()}>
                  <FileUp className="size-4" /> Upload File
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPasteOpen(true)}>
                  <ClipboardPaste className="size-4" /> Paste Transcript
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => audioFile.current?.click()}>
                  <AudioLines className="size-4" /> Upload Audio
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => videoFile.current?.click()}>
                  <Video className="size-4" /> Upload Video
                </DropdownMenuItem>
              </DropdownMenuGroup>
              {kinds === 'all' && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>SharePoint (paste the URL)</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => focusFor('sharepoint-site')}>
                      <Globe className="size-4" /> SharePoint Site URL
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => focusFor('sharepoint-library')}>
                      <Library className="size-4" /> SharePoint Library URL
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => focusFor('sharepoint-folder')}>
                      <Folder className="size-4" /> SharePoint Folder URL
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => focusFor('sharepoint-file')}>
                      <FileText className="size-4" /> SharePoint File URL
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          )}
          {sampleAvailable && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    className="h-11"
                    disabled={busy}
                    onClick={() => void add({ sample: true })}
                    data-testid="ai-use-sample"
                  />
                }
              >
                Use sample transcript
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                Adds the bundled demo meeting transcript (Client Document Intake Automation) so you can try every
                step.
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
      {hint && (
        <p className="text-xs text-muted-foreground">
          Paste a URL like <span className="font-mono">{hint}</span> and press Enter. The type is worked out from the
          URL.
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <input ref={textFile} type="file" accept={TEXT_ACCEPT} className="hidden" onChange={(e) => void pick(e.currentTarget, 'upload-file')} />
      <input ref={audioFile} type="file" accept={AUDIO_ACCEPT} className="hidden" onChange={(e) => void pick(e.currentTarget, 'upload-audio')} />
      <input ref={videoFile} type="file" accept={VIDEO_ACCEPT} className="hidden" onChange={(e) => void pick(e.currentTarget, 'upload-video')} />
      <PasteTranscriptDialog
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        busy={busy}
        onSubmit={async (name, text) => {
          if (await add({ kind: 'paste-transcript', name: name || undefined, text })) setPasteOpen(false)
        }}
      />
    </div>
  )
}

function PasteTranscriptDialog({
  open,
  onOpenChange,
  busy,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  onSubmit: (name: string, text: string) => void
}) {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Paste a transcript</DialogTitle>
          <DialogDescription>
            Paste meeting notes or a Teams transcript. Lines like “Name: what they said” are read as speakers.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" aria-label="Name" />
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the transcript here"
            aria-label="Transcript"
            className="max-h-[50vh] min-h-48"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={busy || !text.trim()}
            onClick={() => {
              onSubmit(name.trim(), text)
              setName('')
              setText('')
            }}
          >
            Add transcript
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const kindIcon: Record<SourceKind, typeof FileText> = {
  'upload-file': FileUp,
  'paste-transcript': ClipboardPaste,
  'upload-audio': AudioLines,
  'upload-video': Video,
  'sharepoint-site': Globe,
  'sharepoint-library': Library,
  'sharepoint-folder': FolderTree,
  'sharepoint-file': FileText,
}

/** Added sources; the selected one is what the AI actions work on. */
export function SourceList({
  sources,
  selectedId,
  onSelect,
  onRemoved,
}: {
  sources: AiSource[]
  selectedId: string | null
  onSelect: (id: string) => void
  onRemoved: (id: string) => void
}) {
  const [removing, setRemoving] = useState<string | null>(null)
  if (!sources.length) {
    return (
      <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
        No sources yet. Paste a URL above, add a file or transcript, or use the sample transcript.
      </p>
    )
  }
  return (
    <RadioGroup value={selectedId ?? ''} onValueChange={(v) => onSelect(String(v))} className="gap-2">
      {sources.map((s) => {
        const Icon = kindIcon[s.kind] ?? FileText
        const selected = s.id === selectedId
        return (
          <label
            key={s.id}
            htmlFor={`src-${s.id}`}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-lg border bg-card px-3 py-2.5 transition-colors hover:bg-muted/50',
              selected && 'border-primary bg-muted/40',
            )}
            data-testid="ai-source-row"
          >
            <RadioGroupItem id={`src-${s.id}`} value={s.id} className="mt-1" aria-label={`Use ${s.name}`} />
            <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium text-foreground">{s.name}</span>
                <Badge variant="outline" className="text-muted-foreground">
                  {SOURCE_KIND_LABEL[s.kind]}
                </Badge>
                <Tooltip>
                  <TooltipTrigger render={<span className="inline-flex" />}>
                    <ToneBadge tone={statusTone[s.status]}>{statusLabel[s.status]}</ToneBadge>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">{statusHint[s.status]}</TooltipContent>
                </Tooltip>
                {s.demo && (
                  <Tooltip>
                    <TooltipTrigger render={<Badge variant="secondary" />}>demo sample</TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      A sample bundled with PolarisX was used, not content read from your tenant.
                    </TooltipContent>
                  </Tooltip>
                )}
                {s.status === 'ready' && (
                  <span className="text-xs text-muted-foreground">{s.chars.toLocaleString()} characters</span>
                )}
              </div>
              {s.message && (
                <p className={cn('text-xs', s.status === 'ready' ? 'text-muted-foreground' : 'text-foreground')}>
                  {s.message}
                </p>
              )}
              {s.url && <p className="truncate font-mono text-xs text-muted-foreground">{s.url}</p>}
            </div>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${s.name}`}
                    disabled={removing === s.id}
                    onClick={async (e) => {
                      e.preventDefault()
                      setRemoving(s.id)
                      try {
                        await deleteAiSource(s.id)
                        onRemoved(s.id)
                      } finally {
                        setRemoving(null)
                      }
                    }}
                  />
                }
              >
                <Trash2 className="size-4" />
              </TooltipTrigger>
              <TooltipContent>Remove this source</TooltipContent>
            </Tooltip>
          </label>
        )
      })}
    </RadioGroup>
  )
}
