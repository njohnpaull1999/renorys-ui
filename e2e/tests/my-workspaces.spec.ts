import { expect, test, type Page } from '@playwright/test'

/**
 * My Workspaces views inside Manage Workspaces, from the central inventory,
 * through the real UI against the local in-memory API (demo discovery).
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

async function openView(page: Page, label: string) {
  await page.goto('/')
  await page
    .locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]')
    .filter({ hasText: 'My Workspaces' })
    .first()
    .click()
  await page.getByTestId('inventory-view-links').getByRole('button', { name: new RegExp(label) }).click()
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
      await expect(page.getByTestId('inventory-count-sites-owned')).toHaveText(String(before + 1))
      await expect(page.getByTestId('renorys-workspaces-caption')).toBeVisible()
      await page.getByTestId('workspaces-refresh').click()
      await expect(page.getByTestId('workspaces-refreshed')).toContainText('Refreshed')
      await expect(page.getByTestId('inventory-count-sites-owned')).toHaveText(String(before + 1))

      await page.getByTestId('inventory-view-links').getByRole('button', { name: /Sites I Own/ }).click()
      const display = `IT-${name.replace(/\s+/g, '')}-INT`
      await expect(page.getByTestId('inventory-rows').getByRole('button', { name: new RegExp(display) })).toBeVisible()
      // The co-owner sees it too.
      expect(await sitesOwned(page, AMARA)).toBeGreaterThan(0)
    })
  }

  test('other sites are labelled and open read-only details with verification', async ({ page }) => {
    await asAmara(page)
    await openView(page, 'Manage My Other Sites')
    const rows = page.getByTestId('inventory-rows')
    await expect(rows.getByRole('button', { name: /SiteFromAdminPanel/ })).toBeVisible()
    await rows.getByRole('button', { name: /SiteFromAdminPanel/ }).click()
    const detail = page.getByTestId('inventory-site-detail')
    await expect(detail.getByText('Not Managed by RENORYS')).toBeVisible()
    await detail.getByRole('button', { name: 'Verify now' }).click()
    await expect(detail.getByText('Verified', { exact: true })).toBeVisible()
    await expect(detail.getByRole('button', { name: 'Request enrolment' })).toBeVisible()
  })

  test('switching views and favouriting a site', async ({ page }) => {
    await asAmara(page)
    await openView(page, 'Sites I Have Access To')
    await expect(page.getByTestId('inventory-rows').getByRole('button', { name: /Finance Legacy 2015/ })).toBeVisible()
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
