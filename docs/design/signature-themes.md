# Signature Light and Signature Dark themes

Status: built on `feature/information-barriers` and tested locally on 27 December 2026. **Not deployed:** UAT
deployment is held until the controlled ownership review has been approved.

## What they are

- Two **optional** themes, added beside **RENORYS Classic** and **RENORYS Modern**, which are unchanged: their names,
  logos, colours, layouts, behaviour, the default (Modern) and saved choices all stay as they were.
- They use the **Modern screens**, so all four themes share the same components, business logic, functionality
  and navigation. Only colour, typeface and branding differ.
- They follow the supplied Signature mock-ups (Workspace governance and AI governance, light and dark).

## Branding

- The **official RENORYS shield** is unchanged. It is the dark-background artwork (`public/brand/renorys/mark-dark.webp`),
  on the deep-navy navigation rail in both themes, so it is clearly visible in Light and Dark.
- **Lettering:** "RENORYS" in the Signature typeface (Inter, extra bold) with a golden chevron
  (`components/shared/signature-brand.tsx`). The old lettering (blue O) is not used in these themes.
- **Tagline:** CREATE. GOVERN. PROTECT. in golden yellow, under the lettering.
- The same lettering appears in the Home welcome banner and on the sign-in card.

## How it works

- **Choice:** the theme menu (account menu) and Settings → This app list all four. While a Signature theme is
  chosen, a **Signature Light / Signature Dark** switch appears in the top bar.
- **Storage:** the per-browser preference uses the same key as before (`polaris-ui-theme`), with the values
  `signature-light` and `signature-dark`. Existing `modern` and `classic` choices are read as before.
- **Document attributes:**
  - `<html data-ui="modern">` for both Signature themes, so every screen behaves as Modern;
  - `data-signature="light|dark"`, only while a Signature theme is chosen;
  - `class="dark"` for Signature Dark only.

  The head script in `app/layout.tsx` sets them before paint.
- **Colours:** `app/globals.css` holds token sets scoped to `:root[data-signature=…]`. They don't apply to Classic or
  Modern. RenSpace pages follow the Signature colours while a Signature theme is chosen.
- **Navigation:** the current page shows a golden edge and golden text on the rail.
- **Typeface:** Inter is loaded through `next/font` without preloading, so Classic and Modern pages load as before.

## Contrast

Measured values are in the comment above the Signature block in `app/globals.css` (WCAG AA). In Light, gold is used
only for fills, bars and edges; text uses navy, or the darker gold `#8A5F00`.

## Not included

The AI governance page in the mock-ups is a roadmap concept with illustrative data. It is not built. The report
charts keep their fixed colours, which are legible on both surfaces.
