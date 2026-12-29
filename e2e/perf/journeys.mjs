// Browser journey timings (not part of the suite). Usage:
//   node perf/journeys.mjs <webUrl> <label> [passes]
// Each step is timed from the action to the moment the API has been quiet for 400 ms (the page
// has everything it asked for), and every API call made during the step is recorded with its time.
import { chromium } from '@playwright/test'
import fs from 'node:fs'

const [web, label, passesArg = '3'] = process.argv.slice(2)
const PASSES = Number(passesArg)
const USERS = {
  admin: 'gov.admin@cloudaventa.onmicrosoft.com',
  owner: 'eleanor.vance@cloudaventa.onmicrosoft.com',
  user: 'tom.beckett@cloudaventa.onmicrosoft.com',
}

function tracker(page, upn) {
  const open = new Map()
  const calls = []
  let last = Date.now()
  page.route('**/api/v1/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-polaris-user': upn } }))
  page.on('request', (r) => {
    if (!r.url().includes('/api/v1/')) return
    open.set(r, Date.now())
  })
  const done = (r) => {
    if (!open.has(r)) return
    const start = open.get(r)
    open.delete(r)
    last = Date.now()
    const u = new URL(r.url())
    calls.push({ path: u.pathname.replace(/^\/api\/v1/, '') + (u.search || ''), ms: last - start, start })
  }
  page.on('requestfinished', done)
  page.on('requestfailed', done)
  return {
    mark() {
      calls.length = 0
      return Date.now()
    },
    async quiet(t0, minMs = 0) {
      const deadline = Date.now() + 60000
      await page.waitForTimeout(Math.max(150, minMs))
      while (Date.now() < deadline) {
        if (open.size === 0 && Date.now() - last >= 400) break
        await page.waitForTimeout(50)
      }
      const end = calls.length ? Math.max(...calls.map((c) => c.start + c.ms)) : t0
      return { ms: Math.max(0, end - t0), calls: calls.map((c) => ({ ...c })) }
    },
  }
}

const sidebar = (page) => page.locator('[data-slot="sidebar"]').first()
async function clickNav(page, names) {
  for (const n of names) {
    const b = sidebar(page).getByRole('button', { name: new RegExp('^' + n + '(\\s*\\d+)?$') })
    if (await b.count()) {
      await b.first().click()
      return n
    }
  }
  throw new Error('no nav entry ' + names.join('/'))
}

async function journey(browser, who, upn) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => localStorage.setItem('polaris-ui-theme', 'modern'))
  const page = await ctx.newPage()
  const t = tracker(page, upn)
  const steps = {}
  const step = async (name, fn, minMs) => {
    const t0 = t.mark()
    await fn()
    steps[name] = await t.quiet(t0, minMs)
  }
  // Landing page from a fresh load (warm server): until everything it asked for has arrived.
  await step('landing (full load)', async () => {
    await page.goto(web + '/')
  })
  await step('nav: My Workspaces', () => clickNav(page, ['My Workspaces']))
  const panel = page.getByTestId('my-workspaces-panel')
  await panel.waitFor({ timeout: 30000 })
  const tabs = panel.getByRole('tab')
  await step('My Workspaces: switch tab', async () => {
    const n = await tabs.count()
    await tabs.nth(Math.min(1, n - 1)).click()
  })
  await step('My Workspaces: back to first tab', () => tabs.nth(0).click())
  const search = panel.getByRole('searchbox').or(panel.getByPlaceholder(/search/i)).first()
  await step('My Workspaces: search', async () => {
    await search.fill('a')
  }, 600)
  await search.fill('')
  await page.waitForTimeout(800)
  await step('nav: Create Workspace', () => clickNav(page, ['Create Workspace']))
  await step('nav: My Tasks / My Requests', () => clickNav(page, ['My Tasks', 'My Requests']))
  await step('nav: Home', () => clickNav(page, ['Home']))
  // Direct addresses (a fresh document each, as a bookmark or a notification link).
  for (const view of ['my-workspaces', 'my-requests', 'approvals', 'create-workspace']) {
    await step(`load ?view=${view}`, () => page.goto(`${web}/?view=${view}`))
  }
  await ctx.close()
  return steps
}

const browser = await chromium.launch()
const results = {}
for (const [who, upn] of Object.entries(USERS)) {
  await journey(browser, who, upn) // warm-up: server caches and compiled routes
  results[who] = []
  for (let i = 0; i < PASSES; i++) results[who].push(await journey(browser, who, upn))
}
await browser.close()
fs.mkdirSync('test-results/perf', { recursive: true })
fs.writeFileSync(`test-results/perf/${label}.json`, JSON.stringify(results, null, 2))

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
for (const [who, runs] of Object.entries(results)) {
  console.log(`\n== ${label} · ${who}`)
  for (const name of Object.keys(runs[0])) {
    const ms = median(runs.map((r) => r[name].ms))
    const n = median(runs.map((r) => r[name].calls.length))
    const slow = runs[0][name].calls.sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.path} ${c.ms}`).join(', ')
    console.log(`${name.padEnd(36)} ${String(ms).padStart(6)} ms  ${String(n).padStart(3)} calls  | ${slow}`)
  }
}
