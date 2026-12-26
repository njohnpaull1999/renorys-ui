/**
 * A governance policy refusal, laid out (both themes). The service sends one plain-text message per
 * refused person (``access_policy_service.message``):
 *
 *   Access blocked — Governance policy violation
 *   User: …
 *   Workspace: …
 *   The following restrictions apply:
 *   • Information Barrier: …
 *   • Workspace template restriction: …
 *   Access cannot be granted.
 *
 * Every restriction that applies is listed. Any other message is shown as it is.
 */

import { ShieldAlert } from 'lucide-react'

export const POLICY_TITLE = 'Access blocked — Governance policy violation'

function One({ lines }: { lines: string[] }) {
  const field = (label: string) => lines.find((l) => l.startsWith(`${label}:`))?.slice(label.length + 1).trim()
  const bullets = lines.filter((l) => l.startsWith('• ')).map((l) => l.slice(2))
  const ending = lines.filter((l) => l && !l.startsWith('• ') && !/^(User|Group|Workspace):/.test(l) && l !== 'The following restrictions apply:').at(-1)
  return (
    <div className="flex flex-col gap-1.5 text-sm text-foreground" data-testid="policy-violation">
      <p className="flex items-center gap-2 font-semibold text-destructive">
        <ShieldAlert className="size-4 shrink-0" aria-hidden />
        {POLICY_TITLE}
      </p>
      {(['User', 'Group'] as const).map(
        (label) =>
          field(label) && (
            <p key={label}>
              <span className="font-semibold">{label}:</span> {field(label)}
            </p>
          ),
      )}
      {field('Workspace') && (
        <p>
          <span className="font-semibold">Workspace:</span> {field('Workspace')}
        </p>
      )}
      <p className="font-semibold">The following restrictions apply:</p>
      <ul className="ml-5 list-disc space-y-1">
        {bullets.map((b) => {
          const at = b.indexOf(':')
          return (
            <li key={b} data-testid="policy-violation-item">
              {at > 0 ? (
                <>
                  <span className="text-destructive">{b.slice(0, at + 1)}</span>
                  {b.slice(at + 1)}
                </>
              ) : (
                b
              )}
            </li>
          )
        })}
      </ul>
      {ending && <p>{ending}</p>}
    </div>
  )
}

/** The message, laid out when it is a governance policy refusal (one or several); otherwise as it is. */
export function PolicyMessage({ text }: { text: string }) {
  if (!text.includes(POLICY_TITLE)) return <>{text}</>
  const [before, ...parts] = text.split(POLICY_TITLE)
  return (
    <div className="flex flex-col gap-3">
      {before.trim() && <p className="whitespace-pre-line">{before.trim()}</p>}
      {parts.map((p, i) => (
        <One key={i} lines={p.split('\n').map((l) => l.trim()).filter(Boolean)} />
      ))}
    </div>
  )
}

export const isPolicyMessage = (text: string | null | undefined) => !!text && text.includes(POLICY_TITLE)

/** A governance policy refusal on its own card, as an alert. */
export function PolicyError({ text }: { text: string }) {
  return (
    <div role="alert" className="rounded-lg border border-border bg-card px-4 py-3 shadow-xs">
      <PolicyMessage text={text} />
    </div>
  )
}
