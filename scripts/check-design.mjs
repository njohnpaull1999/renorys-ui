#!/usr/bin/env node
// Enforces the mechanical rules of docs/design-system.md on app/ and
// components/ (not components/ui, which is shadcn's own code).
//
//   node scripts/check-design.mjs        # exits 1 if any rule is broken
//
// Each rule names the section of the design system it enforces. A line can
// opt out with a trailing `// design-ok: <reason>` comment, which reviewers
// can then question.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// fileURLToPath, not URL.pathname: on Windows the pathname is `/C:/…`.
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const DIRS = ['app', 'components']
const SKIP = [join('components', 'ui')]

const rules = [
  {
    id: 'hand-rolled-control',
    why: 'Use the shadcn Switch / Checkbox / RadioGroup / Tabs instead of an ARIA role on a plain element (Foundations → Components).',
    test: /role="(switch|checkbox|radio|radiogroup|tab|tablist)"/,
  },
  {
    id: 'icon-tile',
    why: 'No icons inside tinted squares (Icons → rule 2). Render the icon inline, or not at all.',
    test: /flex size-(6|7|8|9|10|12) (shrink-0 )?items-center justify-center rounded-(md|lg|xl)/,
  },
  {
    id: 'icon-size',
    why: 'Icons are size-4 (16px), size-3.5 (14px) or size-5 (20px) (Icons → Sizes).',
    test: /<[A-Z][A-Za-z0-9]*\s+className="[^"]*\bsize-(2|2\.5|3|6|7|8)(?![\d.])/,
    // Avatars, marks and dots are not icons.
    allow: /Avatar|PolarisX?Mark|rounded-full|<span|<div/,
  },
  {
    id: 'micro-label',
    why: 'No all-caps, letter-spaced micro labels; use sentence case (Typography).',
    test: /\buppercase\b.*\btracking-|\btracking-[^\s"]*.*\buppercase\b/,
  },
  {
    id: 'arbitrary-text-size',
    why: 'Use the type scale (text-xs / text-sm / …), not arbitrary sizes (Typography).',
    test: /text-\[0\.\d+rem\]/,
  },
  {
    id: 'raw-colour',
    why: 'Only theme tokens, never raw hex or palette colours (Foundations → Colour).',
    test: /(?:bg|text|border|ring|fill|stroke)-(?:\[#|(?:red|blue|green|amber|yellow|slate|gray|zinc|neutral|emerald|sky|indigo)-\d)/,
  },
  {
    id: 'sparkle',
    why: 'The sparkle glyph is not a style or a brand; use PolarisMark (Icons → rule 6).',
    test: /\bSparkles\b/,
  },
]

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    const rel = relative(ROOT, path)
    if (SKIP.some((s) => rel.startsWith(s))) continue
    if (statSync(path).isDirectory()) yield* files(path)
    else if (/\.(tsx?|jsx?)$/.test(name)) yield path
  }
}

const problems = []
for (const dir of DIRS) {
  for (const path of files(join(ROOT, dir))) {
    const lines = readFileSync(path, 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (line.includes('design-ok:')) return
      for (const rule of rules) {
        if (rule.test.test(line) && !(rule.allow && rule.allow.test(line))) {
          problems.push({ file: relative(ROOT, path), line: i + 1, rule })
        }
      }
    })
  }
}

if (problems.length === 0) {
  console.log('Design check passed.')
  process.exit(0)
}
for (const p of problems) {
  console.log(`${p.file}:${p.line}  ${p.rule.id} — ${p.rule.why}`)
}
console.log(`\n${problems.length} design-system violation(s). See docs/design-system.md.`)
process.exit(1)
