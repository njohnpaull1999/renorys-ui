/**
 * Display-only normalisation of the product name in text the service returns.
 *
 * The API, the migration engine and stored records still say "Polaris" in
 * some human-readable messages (errors, step labels, audit details). The
 * product is shown as RenOrisX, so text is passed through `displayText` at
 * the point it is rendered. The source value is never changed: this returns
 * a new string and nothing is written back.
 *
 * Only the product name in prose is replaced. Left exactly as they are:
 * - anything in quotes ('Imported/Ledgers', "…"), which messages use for
 *   names and paths;
 * - URLs, e-mail addresses, paths and dotted identifiers
 *   (`Polaris.Migration.Requested`, `x-polaris-user`, `sg-…`);
 * - names of Microsoft 365 / Entra objects RenOrisX creates, which keep the
 *   names they were created with (see `PROTECTED_NAMES`);
 * - "PolarisX" (an older name in stored text), so it never becomes "RenOrisXX";
 *   it is shown as RenOrisX too.
 */

/** Real object names in the tenant that must be shown as they are. */
const PROTECTED_NAMES: RegExp[] = [
  /Polaris exception · [^\n]*?(?= denied|$)(?: denied)?/g, // exception security groups
  /Polaris Workspace Governance/g, // app / site permission identity
  /Polaris Migration POC (?:Source|Destination)/g, // tenant site names
  /Polaris Exchange labels/g, // certificate subject
  /Polaris access group for [^\n.]*/g, // access group descriptions
  /Created by Polaris migration \S+/g, // exception group descriptions
  /governed by Polaris \(request [^)]*\)/g, // Microsoft 365 group descriptions
]

/** Spans that are values rather than prose. */
const PROTECTED_SPANS: RegExp[] = [
  /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, // URLs
  /\S+@\S+/g, // e-mail addresses, UPNs
  /(?<=^|[\s(:[])'[^'\n]+'(?![A-Za-z])/g, // 'quoted' (not apostrophes)
  /"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’/g,
  ...PROTECTED_NAMES,
]

/** "Polaris" or "PolarisX" as a standalone word: not part of an identifier, path or URL. */
const PRODUCT_NAME = /(?<![\w.\-/@\\])PolarisX?(?![\w\-/@\\]|\.\w)/g

export function displayText(text: string): string
export function displayText(text: string | null | undefined): string | null | undefined
export function displayText(text: string | null | undefined): string | null | undefined {
  if (!text || !text.includes('Polaris')) return text

  const protectedRanges: [number, number][] = []
  for (const pattern of PROTECTED_SPANS) {
    for (const m of text.matchAll(new RegExp(pattern.source, pattern.flags))) {
      protectedRanges.push([m.index, m.index + m[0].length])
    }
  }
  const isProtected = (at: number) => protectedRanges.some(([s, e]) => at >= s && at < e)

  return text.replace(PRODUCT_NAME, (match, offset: number) =>
    isProtected(offset) ? match : 'RenOrisX',
  )
}
