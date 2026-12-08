import { expect, test, type Page } from '@playwright/test'

/**
 * My Requests & Approvals: one list across modules. Leaves nothing behind
 * (the request it raises is cancelled at the end).
 */

const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const SOFIA = 'sofia.marchetti@cloudaventa.onmicrosoft.com'

async function as(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
}

test.describe('my requests and approvals', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test('a request shows for the requester and, to decide, for the owner', async ({ page }) => {
    await as(page, TOM)
    await page.goto('/?view=find-access')
    await page.getByTestId('access-search').fill('fin')
    await page.getByTestId('access-results').getByRole('option', { name: /Finance Legacy 2015/ }).click()
    const panel = page.getByTestId('access-request-panel')
    await panel.getByText('FinanceLegacy2015 Visitors').click()
    await panel.getByLabel('Justification').fill('Reading last year’s close for comparison.')
    await panel.getByTestId('submit-access-request').click()
    await expect(panel.getByRole('status')).toBeVisible()

    await page.goto('/?view=my-requests')
    const page_ = page.getByTestId('my-requests-page')
    await expect(page_.getByRole('row', { name: /Finance Legacy 2015.*Awaiting Approval/ }).first()).toBeVisible()

    await as(page, SOFIA)
    await page.goto('/?view=my-requests')
    await page.getByRole('tab', { name: /My approvals/ }).click()
    const row = page.getByTestId('my-requests-page').getByRole('row', { name: /Finance Legacy 2015/ }).first()
    await expect(row).toBeVisible()
    await row.getByRole('button', { name: /Decide/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'My Tasks' })).toBeVisible()
    await expect(page.getByRole('tablist', { name: 'My tasks' }).getByRole('tab', { name: /^Approvals/ })).toHaveAttribute('aria-selected', 'true')

    await as(page, TOM)
    await page.goto('/?view=find-access')
    const open = page.getByTestId('my-access-requests').getByRole('row', { name: /Awaiting Approval/ }).first()
    await open.getByRole('button', { name: 'Cancel request' }).click()
    await expect(page.getByTestId('my-access-requests').getByRole('row', { name: /Awaiting Approval/ })).toHaveCount(0)
  })
})
