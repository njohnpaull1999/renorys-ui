// Access probe (not part of the suite): per account and theme, the menu offered and what a direct
// address to each administrative page shows. Usage: node rbac_probe.mjs <label> <out.json>
import { chromium } from '@playwright/test'
import fs from 'node:fs'

const WEB = 'http://localhost:3000'
const USERS = {
  aisha: 'aisha.rahman@CloudAventa.onmicrosoft.com',
  wsadmin: 'nithish.rajkrish@cloudaventa.onmicrosoft.com',
  sa: 'CloudAventa@CloudAventa.onmicrosoft.com',
}
const DIRECT = ['administration', 'service-management', 'users-access', 'licence-management', 'customer-branding', 'email-templates',
  'terms-of-use', 'templates', 'policies', 'taxonomy', 'settings', 'audit', 'all-requests', 'workspace-registration',
  'ownership-reconciliation', 'workspace-oversight', 'governance-reports', 'access-governance', 'licensing', 'ai-platform-admin',
  'pp-overview', 'ai-overview', 'copilot-overview', 'foundry-inventory', 'migrations', 'archive-restore', 'my-workspaces', 'guest-users']
const [label, out] = process.argv.slice(2)
const result = {}
const browser = await chromium.launch()
for (const theme of ['modern', 'classic']) {
  for (const [who, upn] of Object.entries(USERS)) {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } })
    await ctx.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
    await ctx.route('**/api/v1/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-polaris-user': upn } }))
    const page = await ctx.newPage()
    await page.goto(`${WEB}/`)
    await page.waitForTimeout(4000)
    // Open each group in turn (the Modern sidebar keeps one open at a time) and collect what it shows.
    const read = () => page.evaluate(() => {
      const side = document.querySelector('[data-sidebar="sidebar"]') || document.querySelector('aside') || document.querySelector('nav')
      return side ? side.innerText.split('\n').map((s) => s.trim()).filter(Boolean) : []
    })
    const seen = new Set(await read())
    const groups = await page.locator('[data-testid^="nav-group-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    for (const g of groups) {
      const btn = page.getByTestId(g).first()
      if ((await btn.count()) === 0) continue
      if ((await btn.getAttribute('aria-expanded', { timeout: 2000 }).catch(() => null)) === 'false') await btn.click({ timeout: 2000 }).catch(() => {})
      await page.waitForTimeout(500)
      for (const t of await read()) seen.add(t)
    }
    const menu = [...seen]
    await page.screenshot({ path: `${out.replace('.json', '')}-${theme}-${who}-menu.png` })
    const direct = {}
    for (const id of DIRECT) {
      await page.goto(`${WEB}/?view=${id}`)
      await page.waitForTimeout(1800)
      const notice = page.getByTestId('entitlement-notice')
      direct[id] = (await notice.count()) ? `blocked: ${(await notice.innerText()).split('\n')[0]}` : 'opens'
    }
    // The Home dashboard's service cards.
    await page.goto(`${WEB}/`)
    await page.waitForTimeout(3000)
    const home = await page.evaluate(() => document.querySelector('main')?.innerText.slice(0, 1500) ?? '')
    result[`${theme}/${who}`] = { menu, direct, homeMentions: ['Environments', 'Agents', 'Copilot', 'Archive', 'Migration'].filter((w) => home.includes(w)) }
    await ctx.close()
  }
}
await browser.close()
fs.writeFileSync(out, JSON.stringify(result, null, 1))
console.log('done', label)
