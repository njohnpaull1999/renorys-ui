'use client'

/**
 * A small formatted-text editor (text styles, bold, italic, underline, lists, links, fields) for
 * email templates and, later, the Terms of Use. The result is HTML; the API cleans it against an
 * allow-list on save and again when it is shown (app/domain/rich_text.py), so this editor is a
 * convenience, never the safety boundary.
 */

import { useEffect, useRef, useState, type RefObject } from 'react'
import { Bold, Italic, Link2, Link2Off, List, ListOrdered, Underline } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

function run(command: string, value?: string) {
  // execCommand is deprecated but still the only cross-browser way to format a contentEditable.
  document.execCommand(command, false, value)
}

/** Lets a page put text (a dynamic field) at the editor's caret from outside its toolbar. */
export interface RichTextControls {
  insertText: (text: string) => void
}

export function RichTextEditor({
  value,
  onChange,
  labelId,
  fields = [],
  testId,
  minHeight = 220,
  controls,
  onFocus,
}: {
  value: string
  onChange: (html: string) => void
  labelId: string
  fields?: string[]
  testId?: string
  minHeight?: number
  /** Filled with this editor's controls (inserting at the remembered caret). */
  controls?: RefObject<RichTextControls | null>
  /** Called when the text gets the caret, so a page knows where "Insert dynamic field" goes. */
  onFocus?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const saved = useRef<Range | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkText, setLinkText] = useState('')
  const [linkUrl, setLinkUrl] = useState('https://')
  const [linkError, setLinkError] = useState<string | null>(null)

  // Load outside content (another template, restore default) without fighting the caret.
  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value
  }, [value])

  const emit = () => onChange(ref.current?.innerHTML ?? '')
  const keep = () => {
    const sel = window.getSelection()
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) saved.current = sel.getRangeAt(0).cloneRange()
  }
  const restore = () => {
    ref.current?.focus()
    const sel = window.getSelection()
    if (saved.current && sel) {
      sel.removeAllRanges()
      sel.addRange(saved.current)
    }
  }
  const act = (command: string, v?: string) => {
    restore()
    run(command, v)
    emit()
    keep() // the caret now sits after what was inserted, for the next insertion
  }
  // At the caret where the person left it in the text (the end when they never clicked in it).
  const insertText = (text: string) => {
    if (!saved.current && ref.current) {
      const end = document.createRange()
      end.selectNodeContents(ref.current)
      end.collapse(false)
      saved.current = end
    }
    act('insertText', text)
  }
  useEffect(() => {
    if (controls) controls.current = { insertText }
  })

  const openLink = () => {
    keep()
    setLinkText(saved.current?.toString() ?? '')
    setLinkUrl('https://')
    setLinkError(null)
    setLinkOpen(true)
  }
  const insertLink = () => {
    const url = linkUrl.trim()
    const ok = /^https:\/\/\S+$/i.test(url) || /^mailto:\S+@\S+$/i.test(url) || /^\{\{\s*link\s*\}\}$/.test(url)
    if (!ok) {
      setLinkError('Use an https:// or mailto: address.')
      return
    }
    restore()
    const text = linkText.trim() || url
    const sel = window.getSelection()
    if (sel && sel.toString()) run('createLink', url)
    else {
      const a = document.createElement('a')
      a.href = url
      a.textContent = text
      run('insertHTML', a.outerHTML)
    }
    setLinkOpen(false)
    emit()
  }

  const tool = 'size-9'
  return (
    <div className="relative rounded-md border border-input bg-background" data-testid={testId}>
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b border-border/70 bg-muted/40 px-1.5 py-1">
        <select
          aria-label="Text style"
          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
          onMouseDown={keep}
          onChange={(e) => {
            act('formatBlock', e.target.value)
            e.target.value = ''
          }}
          defaultValue=""
        >
          <option value="" disabled>Text style</option>
          <option value="p">Paragraph</option>
          <option value="h2">Heading</option>
          <option value="h3">Subheading</option>
        </select>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Button type="button" variant="ghost" className={tool} aria-label="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => act('bold')}><Bold /></Button>
        <Button type="button" variant="ghost" className={tool} aria-label="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => act('italic')}><Italic /></Button>
        <Button type="button" variant="ghost" className={tool} aria-label="Underline" onMouseDown={(e) => e.preventDefault()} onClick={() => act('underline')}><Underline /></Button>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Button type="button" variant="ghost" className={tool} aria-label="Bulleted list" onMouseDown={(e) => e.preventDefault()} onClick={() => act('insertUnorderedList')}><List /></Button>
        <Button type="button" variant="ghost" className={tool} aria-label="Numbered list" onMouseDown={(e) => e.preventDefault()} onClick={() => act('insertOrderedList')}><ListOrdered /></Button>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Button type="button" variant="ghost" className={tool} aria-label="Insert link" aria-expanded={linkOpen} onMouseDown={(e) => e.preventDefault()} onClick={openLink} data-testid="rte-link"><Link2 /></Button>
        <Button type="button" variant="ghost" className={tool} aria-label="Remove link" onMouseDown={(e) => e.preventDefault()} onClick={() => act('unlink')}><Link2Off /></Button>
        {fields.length > 0 && (
          <>
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            <select
              aria-label="Insert field"
              className="h-8 rounded-md border border-input bg-background px-2 text-sm"
              onMouseDown={keep}
              onChange={(e) => {
                if (e.target.value) insertText(`{{${e.target.value}}}`)
                e.target.value = ''
              }}
              defaultValue=""
              data-testid="rte-field"
            >
              <option value="" disabled>Insert field</option>
              {fields.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </>
        )}
      </div>
      {linkOpen && (
        <div role="dialog" aria-label="Insert link" className="absolute top-12 right-3 z-10 flex w-80 flex-col gap-2 rounded-lg border border-border bg-popover p-4 shadow-lg" data-testid="rte-link-dialog">
          <p className="text-sm font-semibold">Insert link</p>
          <label className="flex flex-col gap-1 text-xs font-medium">Text to display
            <Input value={linkText} onChange={(e) => setLinkText(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">Address
            <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} data-testid="rte-link-url" />
          </label>
          <p className="text-xs text-muted-foreground">Only https:// and mailto: links are allowed. Links open in a new tab.</p>
          {linkError && <p className="text-xs text-destructive" role="alert">{linkError}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setLinkOpen(false)}>Cancel</Button>
            <Button type="button" onClick={insertLink} data-testid="rte-link-insert">Insert</Button>
          </div>
        </div>
      )}
      <div
        ref={ref}
        role="textbox"
        aria-multiline="true"
        aria-labelledby={labelId}
        contentEditable
        suppressContentEditableWarning
        onInput={emit}
        onBlur={() => {
          keep()
          emit()
        }}
        onKeyUp={keep}
        onMouseUp={keep}
        onFocus={onFocus}
        className="prose-sm max-w-none px-4 py-3 text-sm leading-6 outline-none [&_a]:text-primary [&_a]:underline [&_h2]:mt-3 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
        style={{ minHeight }}
        data-testid={testId ? `${testId}-body` : undefined}
      />
    </div>
  )
}
