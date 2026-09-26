# Polaris design system

Polaris is a governance console: people use it to create Microsoft 365 sites,
prove who can reach them, and keep them compliant. The interface should read
like an instrument — calm, dense, precise — not like a marketing page or a
demo of AI. When in doubt, choose the option an auditor would trust.

This page is the source of truth. `scripts/check-design.mjs` enforces the
mechanical rules in CI (`web.yml`); the rest is for review.

## Foundations

- **Components.** Build from shadcn/ui (`components/ui`, style `base-nova`,
  Base UI underneath). Do not hand-roll a control shadcn provides: tabs,
  switch, checkbox, radio group, progress, alert, empty state, badge, sheet,
  dropdown, tooltip. Add missing ones with `pnpm dlx shadcn@latest add <name>`
  (then check the import uses `@/lib/utils`).
- **Spacing.** Unchanged from the existing layout: pages `p-6` with `gap-6`
  between blocks; cards use the card's own spacing; lists `gap-2`.
- **Colour.** Only theme tokens (`bg-card`, `text-muted-foreground`,
  `text-success`, …) — never raw hex or Tailwind palette colours. One brand
  colour (`primary`) for primary actions, selection and focus; status colours
  only to mean status.
- **Direction colours.** The one exception to "colour means status":
  migrations mark their source with `migration-source` (amber) and their
  destination with `teal`. Use them only through `DirectionSection`
  (`components/operations/migration-shared.tsx`), on the heading, its icon
  and the leading border. They are distinct from `warning` and `success` and
  never mean a status.
- **Radius.** `--radius` 0.5rem. Cards `rounded-xl` (shadcn default), controls
  `rounded-md`/`rounded-lg`, status badges fully rounded.

## Typography

| Role | Style |
|---|---|
| Page title (one per page, `h1`) | `text-xl font-semibold tracking-tight` |
| Page description | `text-sm text-muted-foreground` |
| Card title | shadcn `CardTitle` |
| Group label inside a card | `text-sm font-medium text-foreground` |
| Body / table text | `text-sm` |
| Metadata, hints | `text-xs text-muted-foreground` |
| Numbers that are compared | `tabular-nums` |

Sentence case everywhere. No all-caps, letter-spaced micro labels
(`uppercase tracking-…`) — they shout and are harder to read. Table headers
are sentence case too.

## Icons

One family (lucide), one stroke weight (1.75, set globally), sized to the text
beside it, one icon per concept. Guidance follows Fluent 2 / Carbon: icons are
for wayfinding and state, not decoration.

**Sizes** — only these:

| Class | Pixels | Use |
|---|---|---|
| `size-4` | 16 | Default: buttons, navigation, inputs, table actions, alerts |
| `size-3.5` | 14 | Inline with `text-xs` metadata and inside badges |
| `size-5` | 20 | Empty states and the page's single focal icon |

**Rules.**
1. **Icon + label** for actions. Icon-only is allowed only for universally
   known actions — close, more (⋯), search, settings, collapse sidebar — and
   must have an `aria-label` (and a tooltip where the meaning isn't obvious).
2. **No decoration.** Don't put an icon on every heading, card or KPI, and
   never inside a tinted square ("icon tile"). If removing the icon loses no
   meaning, remove it.
3. **Colour comes from text** (`currentColor`). Icons are coloured only when
   they *are* a status, and a status is never colour alone — it always has a
   word next to it.
4. **One concept, one icon, everywhere** — defined in `lib/icons.ts`. A
   certification is always `BadgeCheck`; a policy violation is always
   `TriangleAlert`. Don't pick a new icon for an existing concept.
5. **Literal metaphors.** Pick the icon for what it shows (shield, lock,
   clock), not for an abstract idea.
6. **AI is not a style.** The sparkle glyph is not used as decoration or
   branding. The assistant is identified by the Polaris mark.

## Status

Statuses use the shadcn `Badge` (`outline`) with a coloured dot and a word,
via `components/shared/status.tsx`. The word carries the meaning; the dot
helps scanning.

| Tone | Token | Means |
|---|---|---|
| `success` | `success` | Compliant, certified, completed |
| `warning` | `warning` | Needs attention soon: due, expiring |
| `danger` | `destructive` | Blocked, overdue, violation, failed |
| `info` | `primary` | In progress, awaiting someone |
| `neutral` | `muted-foreground` | Not applicable, draft, not enrolled |

Sensitivity labels are not statuses: they use `SensitivityBadge`, which
mirrors the Purview label names.

## Patterns

- **Page header** — `PageHeader`: title, one-line description, actions on the
  right. Every page starts with one.
- **Metrics** — `Stat`: label, value, optional hint. No icon, no tile. Tone
  only when the number itself is a status (e.g. overdue).
- **Notices** — shadcn `Alert` with one leading icon. Use for service state
  and preview disclaimers, not for marketing copy.
- **Empty states** — shadcn `Empty`.
- **Tables** over cards for lists people compare. Cards for things people
  configure one at a time.
- **Destructive actions** — `variant="destructive"`, stated consequence, and
  staged or confirmed before they apply.
