// Create Workspace presentation capture (not part of the suite). Usage:
//   node perf/create-capture.mjs <webUrl> <outDir> [label]
import { chromium } from '@playwright/test'
import fs from 'node:fs'

const [web = 'http://localhost:3000', out = 'test-results/create-capture', label = 'now'] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const USERS = { user: 'tom.beckett@cloudaventa.onmicrosoft.com', admin: 'gov.admin@cloudaventa.onmicrosoft.com' }
const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  laptop: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
  zoom125: { viewport: { width: 1229, height: 614 }, deviceScaleFactor: 1.25 },
}
const browser = await chromium.launch()
const rows = []
for (const [who, upn] of Object.entries(USERS)) {
  for (const theme of ['modern', 'classic', 'unset']) {
    for (const [size, opts] of Object.entries(SIZES)) {
      if (theme === 'unset' && size !== 'desktop') continue
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      if (theme !== 'unset') await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      const calls = []
      await page.route('**/api/v1/**', (r) => {
        calls.push(new URL(r.request().url()).pathname.replace(/^\/api\/v1/, ''))
        return r.continue({ headers: { ...r.request().headers(), 'x-polaris-user': upn } })
      })
      const t0 = Date.now()
      await page.goto(`${web}/?view=create-workspace`)
      const start = page.getByRole('button', { name: /^(Start workspace request|Start)$/ })
      await start.waitFor({ timeout: 30000 })
      const ready = Date.now() - t0
      const base = `${out}/${label}-${who}-${theme}-${size}`
      await page.screenshot({ path: `${base}-1-start.png`, fullPage: true })
      const h1 = await page.evaluate(() => document.documentElement.scrollHeight)
      await start.click()
      await page.waitForTimeout(2500)
      await page.screenshot({ path: `${base}-2-flow.png`, fullPage: true })
      const h2 = await page.evaluate(() => document.documentElement.scrollHeight)
      const applied = await page.evaluate(() => document.documentElement.dataset.uiTheme ?? localStorage.getItem('polaris-ui-theme'))
      rows.push({ who, theme, size, applied, readyMs: ready, startHeight: h1, flowHeight: h2, calls: calls.length })
      await ctx.close()
    }
  }
}
await browser.close()
fs.writeFileSync(`${out}/${label}-summary.json`, JSON.stringify(rows, null, 2))
console.table(rows)
