import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Administration › Reports › Workspace Governance and Guest User Governance, both themes: tiles,
 * charts, drill-down, the configurable table, the details panel and a CSV export; someone who isn't a Service Administrator
 * neither sees the page in the menu nor gets data from the API. Needs migration 0028 on the local
 * database. Starts one manual refresh (allowed once an hour; a refusal within the hour is accepted).
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const HANNAH = 'hannah.price@cloudaventa.onmicrosoft.com'
const API = process.env.API_URL ?? 'http://localhost:8000'
const SHOTS = process.env.SHOTS_DIR ?? 'test-results/governance-reports'
const as = (upn: string) => ({ 'x-polaris-user': upn })

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view = '') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
  await page.goto(view ? `/?view=${view}` : '/')
}

async function refreshed(request: APIRequestContext) {
  const r = await request.post(`${API}/api/v1/reports/refresh`, { headers: as(GOV) })
  expect([202, 409, 429]).toContain(r.status())
  for (let i = 0; i < 60; i++) {
    const s = await (await request.get(`${API}/api/v1/reports/status`, { headers: as(GOV) })).json()
    if (!s.running && s.lastRun) return s
    await new Promise((res) => setTimeout(res, 1000))
  }
  throw new Error('The refresh did not finish within a minute')
}

test.describe.serial('Governance Reports: Workspace Governance', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test.beforeAll(async ({ request }) => {
    const s = await request.get(`${API}/api/v1/reports/status`, { headers: as(GOV) })
    expect(s.status(), 'gov.admin must be a Service Administrator locally').toBe(200)
    expect((await s.json()).ready, 'migration 0028 must be applied locally').toBe(true)
    await refreshed(request)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`dashboard, drill-down and details (${theme})`, async ({ page, request }) => {
      const dash = await (await request.get(`${API}/api/v1/reports/workspaces/dashboard`, { headers: as(GOV) })).json()
      await openAs(page, GOV, theme, 'governance-reports')
      await expect(page.getByTestId('governance-reports-page')).toBeVisible()
      await expect(page.getByTestId('report-freshness')).toContainText('Report updated')
      await expect(page.getByTestId('report-data-at')).toContainText('Microsoft 365 and Entra data as at')
      const total = page.getByTestId('report-tile-all')
      await expect(total).toContainText(dash.total.toLocaleString('en-GB'))
      // The owner tile counts invalid and missing owners, and says how many aren't checked (not counted).
      const g = dash.ownerGroups
      await expect(page.getByTestId('report-tile-owners')).toContainText((g.invalid + g.missing).toLocaleString('en-GB'))
      await expect(page.getByTestId('report-tile-owners')).toContainText(`${g.not_checked.toLocaleString('en-GB')} not checked`)
      await expect(page.getByRole('region', { name: 'Unique permissions scan results' })).toContainText('Not scanned')
      await page.screenshot({ path: `${SHOTS}/${theme}-1-dashboard.png`, fullPage: true })

      // A chart bar narrows the table to the same count.
      const notScanned = dash.scan.not_scanned as number
      await page.getByRole('region', { name: 'Unique permissions scan results' }).getByRole('button', { name: /Not scanned/ }).click()
      await expect(page.getByTestId('report-drill')).toContainText('Not scanned')
      await expect(page.getByText(new RegExp(`of ${notScanned.toLocaleString('en-GB')} ·`))).toBeVisible()
      await page.getByTestId('report-drill').click()

      // A tile does the same; selecting it again clears it.
      await page.getByTestId('report-tile-overdue').click()
      await expect(page.getByTestId('report-drill')).toContainText('Overdue renewals')
      await page.getByTestId('report-tile-overdue').click()
      await expect(page.getByTestId('report-drill')).toHaveCount(0)

      // Details panel.
      await page.getByTestId('report-row').first().click()
      const panel = page.getByTestId('report-panel')
      await expect(panel).toBeVisible()
      for (const s of ['Ownership', 'Renewal', 'Lock', 'Access (last scan)', 'Activity and storage']) await expect(panel).toContainText(s)
      // Each owner's own result: valid, invalid, missing or not checked, never guessed.
      const people = panel.getByTestId('validity-person')
      await expect(people).toHaveCount(2)
      for (const p of await people.all()) expect(['valid', 'invalid', 'missing', 'not_checked']).toContain(await p.getAttribute('data-state'))
      await page.screenshot({ path: `${SHOTS}/${theme}-2-panel.png`, fullPage: true })
      await panel.getByRole('button', { name: 'Close details' }).click()
    })
  }

  test('Type offers only what the selected division has', async ({ page }) => {
    // The options are fixed here, so the test doesn't depend on the local data; the page's handling is real.
    const combinations = [
      { division: 'Five Arrows', kind: 'External Collaboration', count: 1 },
      { division: 'Five Arrows', kind: 'Five Arrows Deal Site', count: 1 },
      { division: 'Global Advisory', kind: 'External Collaboration', count: 2 },
      { division: 'Global Advisory', kind: 'GADD Deal Site', count: 3 },
      { division: 'Legal', kind: 'Microsoft Team', count: 4 },
    ]
    await openAs(page, GOV, 'modern')
    await page.route(/\/api\/v1\/reports\/workspaces\/dashboard/, async (r) => {
      const real = await (await r.fetch({ headers: { ...r.request().headers(), ...as(GOV) } })).json()
      const options = {
        divisions: [...new Set(combinations.map((c) => c.division))],
        kinds: [...new Set(combinations.map((c) => c.kind))].sort(),
        combinations,
      }
      return r.fulfill({ json: { ...real, options } })
    })
    await page.goto('/?view=governance-reports')
    const division = page.getByTestId('report-division')
    const type = page.getByTestId('report-kind')
    await expect(type.locator('option')).toHaveText([
      'All types (11)', 'External Collaboration (3)', 'Five Arrows Deal Site (1)', 'GADD Deal Site (3)', 'Microsoft Team (4)',
    ])

    // GADD isn't offered for Five Arrows, and a GADD selection doesn't survive the switch.
    await division.selectOption('Global Advisory')
    await type.selectOption('GADD Deal Site')
    await division.selectOption('Five Arrows')
    await expect(type).toHaveValue('')
    await expect(type.locator('option')).toHaveText(['All types (2)', 'External Collaboration (1)', 'Five Arrows Deal Site (1)'])
    await page.screenshot({ path: `${SHOTS}/modern-8-type-follows-division.png` })

    // A type both divisions have is kept.
    await type.selectOption('External Collaboration')
    await division.selectOption('Global Advisory')
    await expect(type).toHaveValue('External Collaboration')

    // One type only: shown as text, with no filter left on.
    await division.selectOption('Legal')
    await expect(page.getByTestId('report-kind-only')).toHaveText('Microsoft Team (4)')
    await expect(type).toHaveCount(0)
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(type).toHaveValue('')
    await expect(division).toHaveValue('')
  })

  test('columns and CSV export', async ({ page }) => {
    await openAs(page, GOV, 'modern', 'governance-reports')
    await expect(page.getByTestId('report-table')).toBeVisible()
    await page.getByTestId('report-columns').click()
    await page.getByRole('menuitemcheckbox', { name: 'Storage (bytes)' }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('report-table').getByRole('columnheader', { name: /Storage/ })).toBeVisible()
    await page.getByTestId('report-export').click()
    const download = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: 'CSV, visible columns' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/^workspace-governance-filtered-.*\.csv$/)
    // Back to the default columns for the next run.
    await page.getByTestId('report-columns').click()
    await page.getByRole('menuitem', { name: 'Reset to default' }).click()
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`guest report: dashboard, drill-down and details (${theme})`, async ({ page, request }) => {
      const dash = await (await request.get(`${API}/api/v1/reports/guests/dashboard`, { headers: as(GOV) })).json()
      await openAs(page, GOV, theme, 'governance-reports')
      await page.getByTestId('report-tab-guests').click()
      await expect(page.getByTestId('guest-report')).toBeVisible()
      await expect(page.getByTestId('guest-tile-gov')).toContainText(dash.governed.toLocaleString('en-GB'))
      await expect(page.getByTestId('guest-tile-pending')).toContainText(dash.activity.pending.toLocaleString('en-GB'))
      if (!dash.signInAvailable) {
        // Without sign-in data nothing is counted as inactive.
        await expect(page.getByTestId('guest-signin-na')).toBeVisible()
        await expect(page.getByTestId('guest-tile-inactive')).toContainText('—')
        await expect(page.getByTestId('guest-tile-inactive')).toBeDisabled()
      }
      await page.screenshot({ path: `${SHOTS}/${theme}-4-guests.png`, fullPage: true })

      // The coverage donut narrows the table to the same count.
      await page.getByRole('region', { name: 'Guest governance coverage' }).getByRole('button', { name: /Entra only/ }).first().click()
      await expect(page.getByTestId('guest-drill')).toContainText('Entra only')
      await expect(page.getByText(new RegExp(`of ${(dash.entra as number).toLocaleString('en-GB')} ·`))).toBeVisible()
      await page.getByTestId('guest-drill').click()

      // A tile does the same; selecting it again clears it.
      await page.getByTestId('guest-tile-gov').click()
      await expect(page.getByText(new RegExp(`of ${(dash.governed as number).toLocaleString('en-GB')} ·`))).toBeVisible()
      await page.getByTestId('guest-tile-gov').click()
      await expect(page.getByTestId('guest-drill')).toHaveCount(0)

      // The threshold is sent with the dashboard request.
      const th = page.waitForRequest((r) => r.url().includes('/reports/guests/dashboard') && r.url().includes('threshold=90'))
      await page.getByTestId('guest-threshold').selectOption('90')
      await th

      // Details panel.
      if (dash.total > 0) {
        await page.getByTestId('guest-row').first().click()
        const panel = page.getByTestId('guest-panel')
        await expect(panel).toBeVisible()
        for (const s of ['Sign-in', 'Last successful sign-in', 'Sponsors', 'Renewal', 'Workspace access']) await expect(panel).toContainText(s)
        if ((await panel.textContent())?.includes('Governed by RENORYS')) await expect(panel.getByTestId('validity-person')).toHaveCount(2)
        await page.screenshot({ path: `${SHOTS}/${theme}-5-guest-panel.png`, fullPage: true })
        await panel.getByRole('button', { name: 'Close details' }).click()
      }
    })
  }

  for (const theme of ['modern', 'classic'] as const) {
    test(`a refresh started here is followed to its end, and "started" is replaced (${theme})`, async ({ page }) => {
      // The refresh itself is simulated (the manual limit allows one an hour); the page's handling is real.
      let started = false
      let after = 0
      // Routes added last are matched first: the signed-in header route goes in before the stubs.
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(GOV) } }))
      const run = { id: 'rr-e2e', trigger: 'manual', requestedBy: GOV, status: 'running', stage: 'workspaces', startedAt: new Date().toISOString(), finishedAt: null, rowsChanged: 0, note: null }
      await page.route(/\/api\/v1\/reports\/refresh(\?|$)/, (r) => {
        started = true
        return r.fulfill({ status: 202, json: { started: true, trigger: 'manual', runId: run.id } })
      })
      await page.route(/\/api\/v1\/reports\/status(\?|$)/, async (r) => {
        const real = await (await r.fetch({ headers: { ...r.request().headers(), ...as(GOV) } })).json()
        if (!started) return r.fulfill({ json: { ...real, nextManualAt: null, running: null } })
        after += 1
        const finished = after >= 3
        const now = { ...run, status: finished ? 'succeeded' : 'running', finishedAt: finished ? new Date().toISOString() : null, rowsChanged: finished ? 4 : 0 }
        return r.fulfill({ json: { ...real, nextManualAt: null, running: finished ? null : now, lastRun: now, lastSuccess: finished ? now : real.lastSuccess } })
      })
      await page.goto('/?view=governance-reports')
      await page.getByTestId('report-refresh').click()
      await expect(page.getByTestId('report-refresh-message')).toContainText('Refreshing')
      await expect(page.getByTestId('report-refresh-outcome')).toContainText('4 rows updated', { timeout: 20_000 })
      await expect(page.getByTestId('report-refresh-message')).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/${theme}-6-refresh-finished.png` })
    })
  }

  for (const theme of ['modern', 'classic'] as const) {
    test(`a background report update keeps the page, filters, sorting, drill-down and scroll (${theme})`, async ({ page }) => {
      // The instant update is simulated through the status read (rowsUpdatedAt moves); the page's handling is real.
      let bumped: string | null = null
      let rowReads = 0
      await page.clock.install()
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(GOV) } }))
      await page.route(/\/api\/v1\/reports\/workspaces\/rows/, async (r) => {
        rowReads += 1
        return r.continue({ headers: { ...r.request().headers(), ...as(GOV) } })
      })
      await page.route(/\/api\/v1\/reports\/status(\?|$)/, async (r) => {
        const real = await (await r.fetch({ headers: { ...r.request().headers(), ...as(GOV) } })).json()
        return r.fulfill({ json: bumped ? { ...real, rowsUpdatedAt: { any: bumped, workspaces: bumped, guests: null } } : real })
      })
      await page.goto('/?view=governance-reports')
      await expect(page.getByTestId('report-table')).toBeVisible()

      // Set a filter, a drill-down and a sort, then scroll down to the table.
      await page.getByRole('combobox', { name: 'Division' }).selectOption('Global Advisory')
      await page.getByRole('region', { name: 'Unique permissions scan results' }).getByRole('button', { name: /Not scanned/ }).click()
      await expect(page.getByTestId('report-drill')).toContainText('Not scanned')
      await page.getByTestId('report-table').getByRole('button', { name: /^Workspace/ }).click()
      const sorted = page.locator('th[aria-sort]')
      await expect(sorted).toHaveCount(1)
      const sortBefore = `${await sorted.textContent()}|${await sorted.getAttribute('aria-sort')}`
      await page.getByTestId('report-table').scrollIntoViewIfNeeded()
      await page.mouse.wheel(0, 400)
      const url = page.url()
      const scrollBefore = await page.evaluate(() => {
        const main = document.querySelector('main')
        return (main?.scrollTop ?? 0) + window.scrollY
      })
      const readsBefore = rowReads

      // An instant update elsewhere: the next 30-second check sees it and reloads the rows in place.
      bumped = new Date(Date.now() + 60_000).toISOString()
      await page.clock.fastForward(31_000)
      await expect.poll(() => rowReads, { timeout: 15_000 }).toBeGreaterThan(readsBefore)
      await expect(page.getByTestId('report-table')).toBeVisible()

      expect(page.url()).toBe(url)
      await expect(page.getByTestId('governance-reports-page')).toBeVisible()
      await expect(page.getByRole('combobox', { name: 'Division' })).toHaveValue('Global Advisory')
      await expect(page.getByTestId('report-drill')).toContainText('Not scanned')
      expect(`${await sorted.textContent()}|${await sorted.getAttribute('aria-sort')}`).toBe(sortBefore)
      const scrollAfter = await page.evaluate(() => {
        const main = document.querySelector('main')
        return (main?.scrollTop ?? 0) + window.scrollY
      })
      expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThan(5)
      await page.screenshot({ path: `${SHOTS}/${theme}-7-after-background-update.png` })
    })
  }

  test('guest report: CSV export', async ({ page }) => {
    await openAs(page, GOV, 'modern', 'governance-reports')
    await page.getByTestId('report-tab-guests').click()
    await expect(page.getByTestId('guest-table')).toBeVisible()
    await page.getByTestId('guest-export').click()
    const download = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: 'CSV, visible columns' }).click()
    expect((await download).suggestedFilename()).toMatch(/^guest-governance-filtered-.*\.csv$/)
  })

  test('schedule stays off unless switched on', async ({ page }) => {
    await openAs(page, GOV, 'modern', 'governance-reports')
    await page.getByTestId('report-schedule').click()
    const dialog = page.getByTestId('report-schedule-dialog')
    await expect(dialog.getByRole('switch', { name: 'Refresh every night' })).not.toBeChecked()
    await page.screenshot({ path: `${SHOTS}/modern-3-schedule.png` })
    await dialog.getByRole('button', { name: 'Cancel' }).click()
  })

  test('not offered to someone who is not a Service Administrator', async ({ page, request }) => {
    expect((await request.get(`${API}/api/v1/reports/workspaces/dashboard`, { headers: as(HANNAH) })).status()).toBe(403)
    expect((await request.get(`${API}/api/v1/reports/guests/dashboard`, { headers: as(HANNAH) })).status()).toBe(403)
    await openAs(page, HANNAH, 'modern')
    await expect(page.getByRole('link', { name: 'Reports', exact: true })).toHaveCount(0)
  })
})
