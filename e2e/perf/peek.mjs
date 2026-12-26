import { chromium } from '@playwright/test'
const [web, out] = process.argv.slice(2)
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
await ctx.addInitScript(() => localStorage.setItem('polaris-ui-theme', 'modern'))
const p = await ctx.newPage()
p.route('**/api/v1/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-polaris-user': 'gov.admin@cloudaventa.onmicrosoft.com' } }))
p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text().slice(0, 200)))
await p.goto(web + '/'); await p.waitForTimeout(6000); await p.screenshot({ path: out }); console.log(p.url()); await b.close()
