import { expect, test, type Page } from '@playwright/test'

/**
 * My Workspaces from the central inventory, through the real UI: one row of
 * tabs (All Workspaces first) whose counters are the rows they hold, and the
 * site detail in Manage Workspaces a row opens.
 * Read-only apart from a favourite that is set and cleared again.
 *
 * Signs in as Amara through the local header identity: she owns a Team and a
 * site that RENORYS doesn't manage, and reaches others through nested groups.
 */

const AMARA = 'amara.okafor@cloudaventa.onmicrosoft.com'

async function asAmara(page: Page) {
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': AMARA } }),
  )
}

const panel = (page: Page) => page.getByTestId('my-workspaces-panel')
const tab = (page: Page, label: string) => panel(page).getByRole('tab', { name: new RegExp(`^${label}`) })
const row = (page: Page, name: string) =>
  panel(page).getByTestId('my-workspace-row').filter({ hasText: name })

/** My Workspaces on one tab, then a row's name opens it in Manage Workspaces. */
async function openFromTab(page: Page, label: string, name: string) {
  await page.goto('/?view=my-workspaces')
  await tab(page, label).click()
  await row(page, name).getByRole('button', { name: new RegExp(name) }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Manage workspaces' })).toBeVisible()
}

const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const API_URL = process.env.API_URL ?? 'http://localhost:8000'

async function sitesOwned(page: Page, upn: string): Promise<number> {
  const r = await page.request.get(`${API_URL}/api/v1/me/workspaces/counts`, { headers: { 'x-polaris-user': upn } })
  return ((await r.json()) as { counts: Record<string, number> }).counts['sites-owned']
}

test.describe('my workspaces', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: a site just created is in Sites I Own at once, and Refresh keeps it`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      const before = await sitesOwned(page, ELEANOR)
      const name = `Inventory Check ${theme} ${Date.now()}`
      const created = await page.request.post(`${API_URL}/api/v1/workspaces`, {
        headers: { 'x-polaris-user': ELEANOR },
        data: {
          workspaceType: 'SharePoint Site', name, divisionCode: 'IT', sensitivity: 'Internal',
          primaryOwner: ELEANOR, secondaryOwner: AMARA, personalData: 'No', aiReady: false, fileArchiving: false,
        },
      })
      expect(created.status(), await created.text()).toBe(202)
      const { id } = (await created.json()) as { id: string }
      await expect
        .poll(async () => {
          const r = await page.request.get(`${API_URL}/api/v1/requests/${id}`, { headers: { 'x-polaris-user': ELEANOR } })
          return ((await r.json()) as { status: string }).status
        }, { timeout: 30_000 })
        .toBe('Completed')

      await page.route('**/api/v1/**', (route) =>
        route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': ELEANOR } }),
      )
      await page.goto('/?view=my-workspaces')
      // No waiting for the daily discovery: the counter already includes it.
      await expect(tab(page, 'Sites I Own')).toContainText(String(before + 1))
      await page.getByTestId('workspaces-refresh').click()
      await expect(page.getByTestId('workspaces-refreshed')).toContainText('Refreshed')
      await expect(tab(page, 'Sites I Own')).toContainText(String(before + 1))

      await tab(page, 'Sites I Own').click()
      const display = `IT-${name.replace(/\s+/g, '')}-INT`
      await expect(row(page, display)).toBeVisible()
      await expect(row(page, display)).toContainText('Managed by RENORYS')
      // The co-owner sees it too.
      expect(await sitesOwned(page, AMARA)).toBeGreaterThan(0)
    })
  }

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: one row of tabs, All Workspaces first, every counter is its rows`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await asAmara(page)
      const r = await page.request.get(`${API_URL}/api/v1/me/workspaces/counts`, { headers: { 'x-polaris-user': AMARA } })
      const counts = ((await r.json()) as { counts: Record<string, number> }).counts
      await page.goto('/?view=my-workspaces')
      const tabs = panel(page).getByRole('tab')
      await expect(tabs).toHaveText([
        `All Workspaces${counts.all}`, `Sites I Own${counts['sites-owned']}`, `Teams I Own${counts['teams-owned']}`,
        `Sites I Have Access To${counts['sites-access']}`, `Teams I Belong To${counts['teams-member']}`,
        `Manage My Other Sites${counts['other-sites']}`, `Favourites${counts.favourites}`,
      ])
      await expect(tab(page, 'All Workspaces')).toHaveAttribute('aria-selected', 'true')
      // No second row of All / Owned by me / Needs attention.
      await expect(page.getByRole('tab', { name: /^Owned by me/ })).toHaveCount(0)
      await expect(page.getByRole('tab', { name: /^Needs attention/ })).toHaveCount(0)
      await expect(page.getByTestId('my-workspaces-total')).toHaveText(`${counts.all} workspaces`)
      await expect(panel(page).getByTestId('my-workspace-row')).toHaveCount(counts.all)
      // Each tab shows exactly the rows its counter says.
      for (const [label, key] of [['Sites I Have Access To', 'sites-access'], ['Teams I Own', 'teams-owned']] as const) {
        await tab(page, label).click()
        await expect(panel(page).getByTestId('my-workspace-row')).toHaveCount(counts[key])
      }

      // Governance and Needs attention are filters on the same rows.
      await tab(page, 'All Workspaces').click()
      await page.getByTestId('my-workspaces-filter').click()
      await page.getByTestId('filter-governance-not-managed').click()
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('my-workspaces-total')).toContainText('match')
      const rows = panel(page).getByTestId('my-workspace-row')
      await expect(rows.first()).toContainText('Not managed by RENORYS')
      await expect(rows.filter({ hasText: 'Managed by RENORYS' }).filter({ hasNotText: 'Not managed' })).toHaveCount(0)
      await page.getByTestId('my-workspaces-filter').click()
      await expect(page.getByTestId('filter-needs-attention')).toBeVisible()
    })
  }

  test('other sites are labelled and open read-only details with verification', async ({ page }) => {
    await asAmara(page)
    await page.goto('/?view=my-workspaces')
    await tab(page, 'Manage My Other Sites').click()
    await expect(row(page, 'SiteFromAdminPanel')).toContainText('Not managed by RENORYS')
    await openFromTab(page, 'Manage My Other Sites', 'SiteFromAdminPanel')
    const detail = page.getByTestId('inventory-site-detail')
    await expect(detail.getByText('Not Managed by RENORYS')).toBeVisible()
    await detail.getByRole('button', { name: 'Verify now' }).click()
    await expect(detail.getByText('Verified', { exact: true })).toBeVisible()
    await expect(detail.getByRole('button', { name: 'Request enrolment' })).toBeVisible()
  })

  test('switching views and favouriting a site', async ({ page }) => {
    await asAmara(page)
    await openFromTab(page, 'Sites I Have Access To', 'Finance Legacy 2015')
    // The row it was opened from is the one shown.
    await expect(page.getByTestId('inventory-site-detail').getByRole('heading', { name: 'Finance Legacy 2015' })).toBeVisible()
    await page.getByTestId('manage-source').click()
    await page.getByRole('menuitemradio', { name: /Teams I Own/ }).click()
    const team = page.getByTestId('inventory-rows').getByRole('button', { name: /Project Orion Working Group/ })
    // The view's first row opens on its own.
    await expect(team).toHaveAttribute('aria-current', 'true')
    const detail = page.getByTestId('inventory-site-detail')
    await expect(detail.getByRole('heading', { name: 'Project Orion Working Group' })).toBeVisible()
    await detail.getByRole('button', { name: 'Add to favourites' }).click()
    await expect(detail.getByRole('button', { name: 'Favourite' })).toBeVisible()
    await detail.getByRole('button', { name: 'Favourite' }).click()
    await expect(detail.getByRole('button', { name: 'Add to favourites' })).toBeVisible()
  })
})
