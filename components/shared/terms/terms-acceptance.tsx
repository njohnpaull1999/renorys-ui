'use client'

/**
 * Terms of Use acceptance (design: docs/design/customer-branding-email-templates-terms.md, section 5;
 * the approved "acceptance card" screen).
 *
 * The service decides when acceptance is needed: only the nominated person deciding their own stage
 * (workspace creation, a Business Owner addition or replacement, guest creation, a sponsor nomination),
 * and an acknowledgement on guest renewal. A decision sent without it is refused with 409 and the terms
 * to show. `useTermsGate` turns that refusal into this card: the person reads, ticks the box and the
 * same decision is sent again with the version they accepted. With no terms published, nothing changes.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { errorText } from '@/components/shared/governance/kit-page'
import {
  acceptanceOf,
  getCurrentTerms,
  termsRequiredBy,
  type PublishedTerms,
  type ReaderBranding,
  type TermsAcceptance,
} from '@/lib/api/terms'

/** What the placeholders in the terms are filled with. */
export interface TermsContext {
  workspaceName?: string | null
  classification?: string | null
  guestName?: string | null
  /** e.g. "Primary Business Owner"; defaults to the template's audience. */
  role?: string | null
  /** Shown under the title, e.g. "Workspace: Project Atlas · Request REQ-123". */
  meta?: string | null
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** The terms' formatted text with each `{{field}}` replaced by its (escaped) value; unknown fields are left as they are. */
export function fillTermsPlaceholders(html: string, values: Record<string, string | null | undefined>): string {
  return html.replace(/\{\{\s*([a-z.]+)\s*\}\}/gi, (whole, key: string) => {
    const v = values[key.toLowerCase()]
    return v == null || v === '' ? whole : escapeHtml(v)
  })
}

export interface TermsAcceptanceCardProps {
  terms: PublishedTerms
  branding: ReaderBranding | null
  context?: TermsContext
  /** Shown above the card, e.g. that the terms changed while the page was open. */
  message?: string | null
  acceptLabel?: string
  declineLabel?: string
  busy?: boolean
  error?: string | null
  onAccept: () => void
  onDecline: () => void
}

/** The acceptance card itself: branded header, the terms, the version, a checkbox and the two buttons. */
export function TermsAcceptanceCard({
  terms, branding, context, message, acceptLabel = 'Accept & Approve', declineLabel = 'Reject', busy, error, onAccept, onDecline,
}: TermsAcceptanceCardProps) {
  const [ticked, setTicked] = useState(false)
  // A new version (changed while open) must be read and ticked again.
  useEffect(() => setTicked(false), [terms.version, terms.hash])
  const colour = branding?.brandColour || '#1f4e79'
  const company = branding?.companyName || ''
  const body = fillTermsPlaceholders(terms.body, {
    'workspace.name': context?.workspaceName,
    'workspace.classification': context?.classification,
    'guest.name': context?.guestName,
    'company.name': company,
    role: context?.role || terms.audience,
  })
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-card" data-testid="terms-card">
      <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ backgroundColor: colour }}>
        {branding?.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL from the customer's branding
          <img src={branding.logo} alt={company ? `${company} logo` : 'Logo'} className="max-h-8 max-w-[160px] rounded bg-white/95 p-0.5" />
        ) : null}
        <span className="text-sm font-semibold">{company || 'RENORYS'}</span>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <div>
          <DialogTitle className="text-base font-semibold text-foreground" data-testid="terms-title">{terms.title}</DialogTitle>
          <p className="text-xs text-muted-foreground">
            {terms.templateName} · {context?.role || terms.audience}
            {context?.meta ? ` · ${context.meta}` : ''}
          </p>
        </div>
        {message && (
          <Alert data-testid="terms-message">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        <div
          className="prose prose-sm max-h-72 max-w-none overflow-y-auto rounded-md border border-border/70 bg-background p-3 text-sm dark:prose-invert [&_a]:text-primary [&_a]:underline"
          // Cleaned by the service (allow-listed tags, https/mailto links only); placeholders are escaped above.
          dangerouslySetInnerHTML={{ __html: body }}
          tabIndex={0}
          aria-label="Terms of Use"
          data-testid="terms-body"
        />
        <p className="text-xs text-muted-foreground" data-testid="terms-version">Terms of Use · Version {terms.version}</p>
        <label className="flex items-start gap-2 text-sm text-foreground">
          <Checkbox checked={ticked} onCheckedChange={(v) => setTicked(v === true)} className="mt-0.5" data-testid="terms-accept-check" />
          <span>
            I have read and understood the Terms of Use and accept my responsibilities as a {terms.audience}.
          </span>
        </label>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={onDecline} data-testid="terms-decline">{declineLabel}</Button>
          <Button disabled={busy || !ticked} onClick={onAccept} data-testid="terms-accept">
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />} {acceptLabel}
          </Button>
        </div>
      </div>
      {(branding?.footerText || branding?.supportContact) && (
        <div className="border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
          {branding?.footerText}
          {branding?.footerText && branding?.supportContact ? ' · ' : ''}
          {branding?.supportContact}
        </div>
      )}
    </div>
  )
}

/** Not approved because the person closed the terms without accepting them. */
export class TermsNotAccepted extends Error {
  constructor() {
    super('Nothing was approved. To approve, accept the Terms of Use; to reject, give a reason and choose Reject.')
    this.name = 'TermsNotAccepted'
  }
}

export interface TermsGateOptions {
  context?: TermsContext
  acceptLabel?: string
  /** "Reject" opens the page's own rejection (which asks for a reason); without it the button is "Cancel". */
  onReject?: () => void
}

interface Pending {
  terms: PublishedTerms
  message: string | null
  options: TermsGateOptions
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run: (terms?: TermsAcceptance) => Promise<any>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  resolve: (value: any) => void
  reject: (cause: unknown) => void
}

/**
 * Wrap a decision so that, when the service asks for the Terms of Use, the acceptance card is shown and
 * the decision is sent again with the accepted version. Render `termsDialog` once in the page.
 *
 *   const { withTerms, termsDialog } = useTermsGate()
 *   act(() => withTerms((terms) => approveSponsorChange(id, comment, terms), { context: { guestName } }))
 *
 * The returned promise settles with the decision's result, or rejects with `TermsNotAccepted` when the
 * person closes the card, or with the decision's own error.
 */
export function useTermsGate(): {
  withTerms: <T>(run: (terms?: TermsAcceptance) => Promise<T>, options?: TermsGateOptions) => Promise<T>
  termsDialog: ReactNode
} {
  const [pending, setPending] = useState<Pending | null>(null)
  const [branding, setBranding] = useState<ReaderBranding | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loaded = useRef<string | null>(null)

  useEffect(() => {
    const template = pending?.terms.template
    if (!template || loaded.current === template) return
    const ctrl = new AbortController()
    getCurrentTerms(template, ctrl.signal)
      .then((r) => {
        loaded.current = template
        setBranding(r.branding)
      })
      .catch(() => undefined) // the card still shows the terms without the branding
    return () => ctrl.abort()
  }, [pending?.terms.template])

  const withTerms = useCallback(
    async <T,>(run: (terms?: TermsAcceptance) => Promise<T>, options: TermsGateOptions = {}): Promise<T> => {
      try {
        return await run(undefined)
      } catch (cause) {
        const needed = termsRequiredBy(cause)
        if (!needed) throw cause
        setError(null)
        return new Promise<T>((resolve, reject) =>
          setPending({ terms: needed.terms, message: null, options, run, resolve, reject }))
      }
    },
    [],
  )

  const accept = async () => {
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      const out = await pending.run(acceptanceOf(pending.terms))
      pending.resolve(out)
      setPending(null)
    } catch (cause) {
      const again = termsRequiredBy(cause)
      if (again) {
        // Changed while the card was open: show the new version, to read and tick again.
        setPending({ ...pending, terms: again.terms, message: again.message })
      } else if (cause instanceof Error && (cause as { status?: number }).status === 422) {
        setError(errorText(cause, "Couldn't approve."))
      } else {
        pending.reject(cause)
        setPending(null)
      }
    } finally {
      setBusy(false)
    }
  }

  const decline = () => {
    if (!pending) return
    const reject = pending.options.onReject
    pending.reject(new TermsNotAccepted())
    setPending(null)
    reject?.()
  }

  const termsDialog = (
    <Dialog open={pending !== null} onOpenChange={(open) => { if (!open && !busy) decline() }}>
      <DialogContent className="max-w-xl overflow-hidden p-0" showCloseButton={false}>
        {pending && (
          <TermsAcceptanceCard
            terms={pending.terms}
            branding={branding}
            context={pending.options.context}
            message={pending.message}
            acceptLabel={pending.options.acceptLabel}
            declineLabel={pending.options.onReject ? 'Reject' : 'Cancel'}
            busy={busy}
            error={error}
            onAccept={accept}
            onDecline={decline}
          />
        )}
      </DialogContent>
    </Dialog>
  )

  return { withTerms, termsDialog }
}
