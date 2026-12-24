import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Administration › Reports › Workspace Governance, both themes: tiles, charts, drill-down, the
 * configurable table, the details panel and a CSV export; someone who isn't a Service Administrator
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
      await expect(page.getByTestId('report-freshness')).toContainText('Data as at')
      await expect(page.getByTestId('report-tab-guests')).toBeDisabled()
      const total = page.getByTestId('report-tile-all')
      await expect(total).toContainText(dash.total.toLocaleString('en-GB'))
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
      await page.screenshot({ path: `${SHOTS}/${theme}-2-panel.png`, fullPage: true })
      await panel.getByRole('button', { name: 'Close details' }).click()
    })
  }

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
    await openAs(page, HANNAH, 'modern')
    await expect(page.getByRole('link', { name: 'Reports', exact: true })).toHaveCount(0)
  })
})
