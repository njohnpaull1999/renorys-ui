'use client'

import { useEffect, useState } from 'react'
import { Download, ExternalLink, Lock, Monitor } from 'lucide-react'

import { ApiError, downloadDmsFile, getDmsPreview } from '@/lib/api/client'
import type { DmsItem, DmsPreview } from '@/lib/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * The Office app for a file, and links to open it there.
 *
 * Polaris holds a DMS document's content as the template it was created from
 * (public/dms-templates/), so the links open that file: in the browser through
 * Microsoft's Office viewer, or in the desktop app through its URI scheme
 * (`ms-word:ofv|u|<url>`, open for viewing). The Office viewer needs a public
 * URL, so it works on the deployed site but not on localhost.
 */
const OFFICE_APPS: Record<string, { app: string; scheme: string }> = {
  docx: { app: 'Word', scheme: 'ms-word' },
  xlsx: { app: 'Excel', scheme: 'ms-excel' },
  pptx: { app: 'PowerPoint', scheme: 'ms-powerpoint' },
}

export function officeLinks(item: DmsItem): { app: string; online: string; desktop: string } | null {
  const office = item.fileType ? OFFICE_APPS[item.fileType] : undefined
  if (!office || !item.template || typeof window === 'undefined') return null
  const file = `${window.location.origin}/dms-templates/${encodeURIComponent(item.template)}`
  return {
    app: office.app,
    online: `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(file)}`,
    desktop: `${office.scheme}:ofv|u|${file}`,
  }
}

/** View a document in RENORYS: its text, properties and history, with Open in Office and Download. */
export function DocumentViewer({
  workspaceId,
  item,
  onClose,
}: {
  workspaceId: string
  item: DmsItem
  onClose: () => void
}) {
  const [preview, setPreview] = useState<DmsPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const links = officeLinks(item)
  const isPdf = item.fileType === 'pdf'

  useEffect(() => {
    const controller = new AbortController()
    getDmsPreview(workspaceId, item.id, controller.signal)
      .then(setPreview)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e instanceof ApiError ? e.message : String(e))
      })
    return () => controller.abort()
  }, [workspaceId, item.id])

  const download = () =>
    downloadDmsFile(workspaceId, item.id).catch((e) => setError(e instanceof ApiError ? e.message : String(e)))

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[88vh] flex-col sm:max-w-3xl" data-testid="dms-viewer">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{item.name}</DialogTitle>
          <DialogDescription>
            {item.library}
            {item.record.isRecord && ' · Record (locked)'}
            {isPdf && ' · PDF record copy'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border/70 bg-muted/30 px-5 py-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {!preview && !error && (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          )}
          {preview && (
            <article className="flex flex-col gap-4 text-sm leading-relaxed text-foreground">
              {item.record.isRecord && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-governance">
                  <Lock className="size-3.5" aria-hidden />
                  Record: this copy is locked and can&apos;t be edited or deleted.
                </p>
              )}
              {preview.sections.length === 0 && (
                <p className="text-muted-foreground">
                  This document has no content in RENORYS yet; its properties are below.
                </p>
              )}
              {preview.sections.map((s, i) => (
                <section key={i}>
                  {s.heading && <h3 className="mb-1 font-semibold">{s.heading}</h3>}
                  <p className="whitespace-pre-line text-foreground/90">{s.text}</p>
                </section>
              ))}
              <section className="border-t border-border/70 pt-3">
                <h3 className="mb-1 font-semibold">Properties</h3>
                <p className="whitespace-pre-line text-muted-foreground">{preview.properties}</p>
              </section>
              {preview.history && (
                <section>
                  <h3 className="mb-1 font-semibold">History</h3>
                  <p className="whitespace-pre-line text-muted-foreground">{preview.history}</p>
                </section>
              )}
            </article>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {links && (
              <>
                <a
                  href={links.online}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: 'outline' })}
                  data-testid="dms-open-online"
                >
                  <ExternalLink data-icon="inline-start" />
                  Open in {links.app} Online
                </a>
                <a href={links.desktop} className={buttonVariants({ variant: 'outline' })} data-testid="dms-open-desktop">
                  <Monitor data-icon="inline-start" />
                  Open in {links.app}
                </a>
              </>
            )}
          </div>
          <Button onClick={download} disabled={!isPdf && !item.template} data-testid="dms-download">
            <Download data-icon="inline-start" />
            {isPdf ? 'Download PDF' : 'Download'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
