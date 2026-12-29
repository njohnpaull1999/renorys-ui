'use client'

/**
 * Administration → Customer Branding and Email Templates (approved UI designs, 20 Dec 2026;
 * docs/design/customer-branding-email-templates-terms.md, sections 4 and 6). Service
 * Administrators only; the API checks every request and audits every change.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { CircleAlert } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ToneBadge } from '@/components/shared/status'
import type { Navigate } from '@/components/shared/views'
import { ActionError, GovernancePage, LoadingRows, errorText, formatWhen, useLoad } from '@/components/shared/governance/kit-page'
import { RichTextEditor, type RichTextControls } from '@/components/shared/administration/rich-text-editor'
import {
  type Branding,
  type BrandingInput,
  type EmailPreview,
  type EmailTemplate,
  getBranding,
  getEmailTemplate,
  getEmailTemplates,
  previewEmailTemplate,
  restoreDefaultBranding,
  restoreDefaultEmailTemplate,
  saveBranding,
  saveEmailTemplate,
  sendTestEmail,
} from '@/lib/api/branding'

// --------------------------------------------------------------------------- contrast

export function contrastWithWhite(hex: string): number | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null
  const ch = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  const lum = 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5)
  return Math.round((1.05 / (lum + 0.05)) * 100) / 100
}

const SWATCHES = [
  ['#0F6E6E', 'Teal'],
  ['#1F4E8C', 'Navy'],
  ['#7A2E8E', 'Plum'],
  ['#12233D', 'RENORYS default'],
] as const

function Field({ label, hint, htmlFor, children }: { label: React.ReactNode; hint?: React.ReactNode; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-foreground">{label}</label>
      {children}
      {hint && <p className="text-xs leading-5 text-muted-foreground">{hint}</p>}
    </div>
  )
}

function LogoMark({ branding, colour, inverse }: { branding: { companyName: string; logoUrl: string | null }; colour: string; inverse?: boolean }) {
  if (branding.logoUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={branding.logoUrl} alt={branding.companyName} className="h-8 max-w-[160px] rounded-sm bg-white object-contain p-0.5" />
  return (
    <span className="grid size-8 place-items-center rounded-md text-sm font-bold" style={inverse ? { background: '#fff', color: colour } : { background: colour, color: '#fff' }} aria-hidden>
      {(branding.companyName || '?').slice(0, 1).toUpperCase()}
    </span>
  )
}

// --------------------------------------------------------------------------- Customer Branding

export function CustomerBrandingPage(_: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad((signal) => getBranding(signal))
  return (
    <GovernancePage
      title="Customer Branding"
      description="Applies to every notification email. The RENORYS interface itself is unchanged. Only Service Administrators can change these settings, and every change is audited."
      error={error}
      testId="customer-branding"
    >
      {loading && !data ? <LoadingRows rows={6} /> : data ? <BrandingForm initial={data} onSaved={reload} /> : null}
    </GovernancePage>
  )
}

function BrandingForm({ initial, onSaved }: { initial: Branding; onSaved: () => void }) {
  const [form, setForm] = useState<BrandingInput>({
    companyName: initial.companyName,
    brandColour: initial.brandColour,
    headerText: initial.headerText,
    footerText: initial.footerText,
    supportContact: initial.supportContact,
  })
  const [logo, setLogo] = useState<{ contentType: string; data: string; url: string } | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const colour = form.brandColour || initial.defaultBrandColour
  const ratio = contrastWithWhite(colour)
  const passes = ratio !== null && ratio >= initial.limits.minContrast
  const company = form.companyName.trim() || initial.defaultCompanyName
  const logoUrl = removeLogo ? null : logo?.url ?? initial.logo?.dataUrl ?? null
  const mark = { companyName: company, logoUrl }
  const set = (k: keyof BrandingInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value })

  const pick = (file: File | undefined) => {
    setFailure(null)
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setFailure('The logo must be a PNG or JPEG image. SVG and other formats are not accepted.')
      return
    }
    if (file.size > initial.limits.logoBytes) {
      setFailure(`The logo is ${Math.ceil(file.size / 1024)} KB; at most ${initial.limits.logoBytes / 1024} KB is allowed.`)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      setLogo({ contentType: file.type, data: url.split(',')[1] ?? '', url })
      setRemoveLogo(false)
    }
    reader.readAsDataURL(file)
  }

  const save = async () => {
    setBusy(true)
    setFailure(null)
    setMessage(null)
    try {
      await saveBranding({ ...form, logo: logo ? { contentType: logo.contentType, data: logo.data } : null, removeLogo })
      setMessage('Customer Branding saved. New emails use it.')
      setLogo(null)
      setRemoveLogo(false)
      onSaved()
    } catch (e) {
      setFailure(errorText(e, "Couldn't save Customer Branding."))
    } finally {
      setBusy(false)
    }
  }
  const restore = async () => {
    if (!window.confirm('Restore the RENORYS default branding? Your logo, colour, header and footer are removed.')) return
    setBusy(true)
    setFailure(null)
    try {
      await restoreDefaultBranding()
      setMessage('RENORYS default branding restored.')
      onSaved()
    } catch (e) {
      setFailure(errorText(e, "Couldn't restore the default."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-5">
      <section aria-label="Branding settings" className="flex min-w-0 flex-[3_1_460px] flex-col gap-5 rounded-lg border border-border/70 bg-card p-5 shadow-xs">
        <Field label="Company name" htmlFor="brand-company" hint={`Up to ${initial.limits.companyName} characters. Used in emails. Blank: ${initial.defaultCompanyName}.`}>
          <Input id="brand-company" value={form.companyName} maxLength={initial.limits.companyName} onChange={set('companyName')} placeholder={initial.defaultCompanyName} data-testid="brand-company" />
        </Field>
        <Field label="Logo" hint={`PNG or JPEG, up to ${initial.limits.logoBytes / 1024} KB and ${initial.limits.logoWidth} × ${initial.limits.logoHeight} px. SVG is not accepted.`}>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-20 w-60 items-center justify-center gap-2 rounded-md border border-dashed border-border bg-muted/30 px-3" data-testid="brand-logo-preview">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt={`${company} logo`} className="max-h-16 max-w-full object-contain" />
              ) : (
                <span className="text-xs text-muted-foreground">No logo: the company name is shown</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="sr-only" aria-label="Choose a logo file" onChange={(e) => pick(e.target.files?.[0])} data-testid="brand-logo-file" />
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>{logoUrl ? 'Replace logo' : 'Upload logo'}</Button>
              {logoUrl && <Button type="button" variant="outline" onClick={() => { setLogo(null); setRemoveLogo(true) }}>Remove</Button>}
            </div>
          </div>
        </Field>
        <Field label="Brand colour" hint={`Used for the email header bar, links and buttons. Checked against white text (WCAG AA, ${initial.limits.minContrast}:1). A colour that fails cannot be saved.`}>
          <div className="flex flex-wrap items-center gap-2.5">
            {SWATCHES.map(([hex, name]) => (
              <button
                key={hex}
                type="button"
                aria-label={`${name} ${hex}${colour.toUpperCase() === hex ? ', selected' : ''}`}
                aria-pressed={colour.toUpperCase() === hex}
                onClick={() => setForm({ ...form, brandColour: hex })}
                className="size-11 cursor-pointer rounded-md"
                style={{ background: hex, border: colour.toUpperCase() === hex ? '3px solid var(--foreground)' : '1px solid var(--border)', boxShadow: colour.toUpperCase() === hex ? 'inset 0 0 0 2px #fff' : 'none' }}
              />
            ))}
            <Input aria-label="Brand colour hex value" value={form.brandColour} onChange={set('brandColour')} placeholder={initial.defaultBrandColour} className="w-32 font-mono" data-testid="brand-colour" />
            <span data-testid="brand-contrast">
              {ratio === null ? (
                <ToneBadge tone="neutral">Enter a hex colour such as #0F6E6E</ToneBadge>
              ) : (
                <ToneBadge tone={passes ? 'success' : 'danger'}>{passes ? 'Passes AA' : 'Fails AA'} · {ratio.toFixed(1)}:1</ToneBadge>
              )}
            </span>
          </div>
        </Field>
        <Field label={<>Email header text <span className="font-normal text-muted-foreground">(optional)</span></>} htmlFor="brand-header">
          <Input id="brand-header" value={form.headerText} maxLength={initial.limits.headerText} onChange={set('headerText')} data-testid="brand-header" />
        </Field>
        <Field label="Email footer text" htmlFor="brand-footer" hint={`Plain text, up to ${initial.limits.footerText} characters.`}>
          <Textarea id="brand-footer" rows={3} value={form.footerText} maxLength={initial.limits.footerText} onChange={set('footerText')} data-testid="brand-footer" />
        </Field>
        <Field label={<>Support contact <span className="font-normal text-muted-foreground">(optional, email or https:// link)</span></>} htmlFor="brand-support">
          <Input id="brand-support" value={form.supportContact} maxLength={initial.limits.supportContact} onChange={set('supportContact')} data-testid="brand-support" />
        </Field>
        <ActionError message={failure} />
        {message && <p className="text-sm text-success" role="status">{message}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/70 pt-4">
          <Button type="button" variant="destructive" onClick={restore} disabled={busy || !initial.configured} data-testid="brand-restore">Restore RENORYS default</Button>
          <Button type="button" onClick={save} disabled={busy || (ratio !== null && !passes) || (!!form.brandColour && ratio === null)} data-testid="brand-save">Save changes</Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {initial.updatedBy ? `Last changed by ${initial.updatedBy} · ${formatWhen(initial.updatedAt)}` : 'Not configured: emails use the RENORYS default.'}
        </p>
      </section>

      <aside aria-label="Live preview" className="flex min-w-0 flex-[2_1_320px] flex-col gap-3">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Live preview</p>
        <div className="overflow-hidden rounded-lg border border-border/70 bg-white text-[#12233d] shadow-xs" data-testid="brand-email-preview">
          <div className="flex items-center gap-2.5 px-4 py-3.5 text-white" style={{ background: colour }}>
            <LogoMark branding={mark} colour={colour} inverse />
            <div>
              <div className="text-[15px] font-bold">{company}</div>
              {form.headerText && <div className="text-xs opacity-90">{form.headerText}</div>}
            </div>
          </div>
          <div className="px-4 py-4 text-sm leading-6">
            <div className="mb-1 font-semibold">Your approval is needed</div>
            <div className="text-[#3d4f69]">[Template text]</div>
            <span className="mt-3 inline-block rounded-md px-4 py-2 text-[13px] font-semibold text-white" style={{ background: colour }}>Review &amp; Approve</span>
          </div>
          <div className="border-t border-[#e6ebf2] bg-[#f6f8fb] px-4 py-3 text-center text-[11.5px] leading-5 whitespace-pre-line text-[#506078]" data-testid="brand-email-footer">
            {form.footerText && <>{form.footerText}{'\n'}</>}
            {form.supportContact && <>Support: {form.supportContact.replace(/^https:\/\//, '')}{'\n'}</>}
            <div className={`text-[12.5px] font-semibold text-[#12233d] ${form.footerText || form.supportContact ? 'mt-2' : ''}`}>
              Create. Govern. Protect.
            </div>
            <div className="text-[#6a7a90]">Sent by RENORYS | Powered by REN-IT</div>
          </div>
        </div>
      </aside>
    </div>
  )
}

// --------------------------------------------------------------------------- Email Templates

export function EmailTemplatesPage(_: { navigate: Navigate }) {
  const { data, error, loading, reload } = useLoad((signal) => getEmailTemplates(signal))
  const [kind, setKind] = useState<string | null>(null)
  const first = data?.families[0]?.templates[0]?.kind ?? null
  const selected = kind ?? first
  return (
    <GovernancePage
      title="Email Templates"
      description="Every notification email is available with its RENORYS default. Select one to customise its subject and text; the branding header and footer are added automatically."
      error={error}
      testId="email-templates"
    >
      {loading && !data ? (
        <LoadingRows rows={8} />
      ) : data ? (
        <div className="flex flex-wrap items-start gap-5">
          <nav aria-label="Notification templates" className="flex max-w-[320px] flex-[1_1_260px] flex-col rounded-lg border border-border/70 bg-card px-3 pt-1 pb-3 shadow-xs" data-testid="email-template-list">
            {data.families.map((f) => (
              <div key={f.family}>
                <p className="mt-3 mb-1 px-1 text-[11.5px] font-bold tracking-wider text-muted-foreground uppercase">{f.family}</p>
                {f.templates.map((t) => (
                  <button
                    key={t.kind}
                    type="button"
                    aria-current={t.kind === selected ? 'page' : undefined}
                    onClick={() => setKind(t.kind)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-[13.5px] ${t.kind === selected ? 'bg-primary/10 font-semibold text-primary' : 'text-foreground hover:bg-muted'}`}
                    data-testid={`email-template-${t.kind}`}
                  >
                    <span>{t.label}</span>
                    <ToneBadge tone={t.customised ? 'success' : 'neutral'}>{t.customised ? 'Customised' : 'Default'}</ToneBadge>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          {selected && <TemplateEditor key={selected} kind={selected} onSaved={reload} />}
        </div>
      ) : null}
    </GovernancePage>
  )
}

function TemplateEditor({ kind, onSaved }: { kind: string; onSaved: () => void }) {
  const { data, error, loading, reload } = useLoad((signal) => getEmailTemplate(kind, signal))
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [preview, setPreview] = useState<EmailPreview | null>(null)
  const [plain, setPlain] = useState(false)
  const [nameless, setNameless] = useState(false)
  const shownPreview = preview && (nameless && preview.withoutNames ? preview.withoutNames : preview)
  const subjectRef = useRef<HTMLInputElement>(null)
  const bodyControls = useRef<RichTextControls | null>(null)
  // Where "Insert dynamic field" goes: the field that last had the cursor (the subject until the
  // text is clicked). The chips don't take the focus, so the cursor stays where it was.
  const target = useRef<'subject' | 'body'>('subject')

  useEffect(() => {
    if (data) {
      setSubject(data.subject)
      setBody(data.body)
    }
  }, [data])
  const dirty = useMemo(() => !!data && (subject !== data.subject || body !== data.body), [data, subject, body])

  if (error) return <ActionError message={error} />
  if (loading || !data) return <div className="flex-[999_1_560px]"><LoadingRows rows={6} /></div>
  const t: EmailTemplate = data

  const step = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    setFailure(null)
    setMessage(null)
    try {
      await fn()
      setMessage(done)
    } catch (e) {
      setFailure(errorText(e, 'That did not work.'))
    } finally {
      setBusy(false)
    }
  }
  const insertField = (name: string) => {
    const token = `{{${name}}}`
    if (target.current === 'body' && bodyControls.current) {
      bodyControls.current.insertText(token)
      return
    }
    const el = subjectRef.current
    const at = el?.selectionStart ?? subject.length
    const end = el?.selectionEnd ?? at
    setSubject(subject.slice(0, at) + token + subject.slice(end))
    // Keep the cursor in the subject, just after the inserted field.
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(at + token.length, at + token.length)
    })
  }

  return (
    <section aria-label={t.label} className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 rounded-lg border border-border/70 bg-card p-5 shadow-xs" data-testid="email-template-editor">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t.label}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Sent to: {t.recipients} · {t.customised ? `Customised · version ${t.version} · last saved by ${t.updatedBy} · ${formatWhen(t.updatedAt)}` : 'RENORYS default'}
          </p>
        </div>
        <Button
          type="button"
          variant="destructive"
          disabled={busy || !t.customised}
          onClick={() => {
            if (window.confirm('Restore the RENORYS default for this email? Your changes to it are removed.'))
              void step(async () => { await restoreDefaultEmailTemplate(kind); reload(); onSaved() }, 'Default restored.')
          }}
          data-testid="email-template-restore"
        >
          Restore default
        </Button>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="tpl-subject" className="text-sm font-semibold">Subject</label>
        <Input id="tpl-subject" ref={subjectRef} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)}
          onFocus={() => { target.current = 'subject' }} data-testid="email-template-subject" />
      </div>
      <div className="flex flex-col gap-1.5">
        <span id="tpl-body-label" className="text-sm font-semibold">Text</span>
        <RichTextEditor value={body} onChange={setBody} labelId="tpl-body-label" fields={t.fields.map((f) => f.name)} testId="email-template-body"
          controls={bodyControls} onFocus={() => { target.current = 'body' }} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold" id="tpl-fields-label">Insert dynamic field</span>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="tpl-fields-label" data-testid="email-template-fields">
          {t.fields.map((f) => (
            <button key={f.name} type="button" title={f.description}
              // Keep the cursor where it is: the field goes into the subject or the text, whichever had it.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertField(f.name)} className="rounded-md border border-input bg-muted/40 px-2.5 py-1.5 font-mono text-xs hover:bg-muted">
              {f.name}
            </button>
          ))}
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          Click in the subject or the text, then choose a field: it goes in where the cursor is. The Insert field menu in the toolbar does the same for the text. Fields are filled when the email is sent. Only these fields can be used. Values are escaped; templates cannot run code. The email always ends with a button named for what it opens, such as “Review & Approve”, “View Request” or “View Workspace”; it only opens RENORYS, where the person signs in to act.
        </p>
      </div>
      {!t.emailOn && (
        <div className="flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning/10 px-3.5 py-3 text-[13px]" role="note" data-testid="email-off-note">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span><strong>Send test email</strong> is unavailable: email sending is off in this environment. When it is on, a test goes only to your own mailbox, at most {t.testsPerHour} an hour.</span>
        </div>
      )}
      <ActionError message={failure} />
      {message && <p className="text-sm text-success" role="status">{message}</p>}
      <div className="flex flex-wrap justify-end gap-2.5 border-t border-border/70 pt-4">
        <Button type="button" variant="outline" disabled={busy || !t.emailOn} onClick={() => void step(async () => { const r = await sendTestEmail(kind, { subject, body }); setMessage(`Test sent to ${r.sentTo}.`) }, 'Test sent.')} data-testid="email-template-test">
          Send test email
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void step(async () => setPreview(await previewEmailTemplate(kind, { subject, body })), 'Preview below, with sample values.')} data-testid="email-template-preview">
          Preview
        </Button>
        <Button type="button" variant="outline" disabled={busy || !dirty} onClick={() => { setSubject(t.subject); setBody(t.body) }}>Discard changes</Button>
        <Button type="button" disabled={busy || !dirty} onClick={() => void step(async () => { await saveEmailTemplate(kind, subject, body); reload(); onSaved() }, 'Template saved. New emails use it.')} data-testid="email-template-save">
          Save template
        </Button>
      </div>
      {preview && (
        <div className="flex flex-col gap-3 rounded-lg border border-border/70 p-4" data-testid="email-preview">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm"><span className="text-muted-foreground">Subject: </span><strong>{shownPreview!.subject}</strong></p>
            {preview.withoutNames && (
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <input type="checkbox" checked={nameless} onChange={(e) => setNameless(e.target.checked)} data-testid="email-preview-nameless" />
                Recipient without a first or last name in the directory
              </label>
            )}
            <div role="group" aria-label="Preview format" className="flex gap-1 rounded-md bg-muted p-1">
              <Button type="button" size="sm" variant={plain ? 'ghost' : 'outline'} aria-pressed={!plain} onClick={() => setPlain(false)}>HTML</Button>
              <Button type="button" size="sm" variant={plain ? 'outline' : 'ghost'} aria-pressed={plain} onClick={() => setPlain(true)} data-testid="email-preview-plain">Plain text</Button>
            </div>
          </div>
          <p className="rounded-md bg-primary/10 px-3 py-2 text-xs">
            Sample values are shown. The real email uses each notification's own details, and the recipient's names as the
            directory records them: a name that isn't recorded is left out. Nothing is sent from the preview.
          </p>
          {plain ? (
            <pre className="max-h-[520px] overflow-auto rounded-md bg-muted/40 p-4 font-mono text-[13px] leading-6 whitespace-pre-wrap" data-testid="email-preview-text">{shownPreview!.text}</pre>
          ) : (
            <iframe title="Email preview" sandbox="" srcDoc={shownPreview!.html} className="h-[560px] w-full rounded-md border border-border/70 bg-[#eef1f5]" data-testid="email-preview-html" />
          )}
        </div>
      )}
    </section>
  )
}
