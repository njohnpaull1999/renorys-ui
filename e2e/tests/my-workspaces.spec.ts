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

test.describe('my workspaces', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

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
