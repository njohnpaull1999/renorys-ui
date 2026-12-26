// Final screenshots for the Part 5 report (not part of the suite). Usage:
//   node perf/final-shots.mjs <webUrl> <outDir>
import { chromium } from '@playwright/test'
import fs from 'node:fs'

const [web = 'http://localhost:3000', out = 'shots'] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const SOFIA = 'sofia.marchetti@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'

const browser = await chromium.launch()
async function open(upn, theme, view, height = 900) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height } })
  const page = await ctx.newPage()
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-polaris-user': upn } }))
  await page.goto(`${web}/${view ? `?view=${view}` : ''}`)
  return { ctx, page }
}
const settle = (page) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(800))
const tab = async (page, name) => {
  await page.getByRole('tablist', { name: 'My tasks' }).getByRole('tab', { name: new RegExp('^' + name) }).click()
  await settle(page)
}

for (const theme of ['modern', 'classic']) {
  // Navigation: an administrator sees every section.
  {
    const { ctx, page } = await open(GOV, theme, 'my-workspaces', 1300)
    await settle(page)
    const g = page.getByTestId('nav-group-workspaces')
    if ((await g.count()) && (await g.getAttribute('aria-expanded')) === 'false') await g.click()
    await settle(page)
    await page.screenshot({ path: `${out}/final-${theme}-navigation.png` })
    await ctx.close()
  }
  // My Requests, and one request opened.
  {
    const { ctx, page } = await open(TOM, theme, 'my-requests')
    await page.getByTestId('my-requests-page').waitFor()
    await settle(page)
    await page.screenshot({ path: `${out}/final-${theme}-my-tasks-my-requests.png` })
    const row = page.getByTestId('my-request-row').first()
    if (await row.count()) {
      await row.getByRole('button', { name: /Open/ }).click()
      await page.getByTestId('request-details').waitFor()
      await settle(page)
      await page.screenshot({ path: `${out}/final-${theme}-request-details.png` })
    }
    await ctx.close()
  }
  // Approvals and Access Reviews, for an owner who decides and reviews.
  for (const [upn, name, file] of [[SOFIA, 'Approvals', 'approvals'], [ELEANOR, 'Access Reviews', 'access-reviews']]) {
    const { ctx, page } = await open(upn, theme, 'my-tasks')
    await page.getByRole('tablist', { name: 'My tasks' }).waitFor()
    await tab(page, name)
    await page.screenshot({ path: `${out}/final-${theme}-my-tasks-${file}.png` })
    await ctx.close()
  }
}
await browser.close()
console.log('done')
