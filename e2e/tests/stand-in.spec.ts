import { expect, test, type Page } from '@playwright/test'

/**
 * A site owner's stand-in for access requests, on Approvals, against the local in-memory API. Ended
 * through the API afterwards, so the spec can run again.
 */

const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'

async function approvalsAs(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
  await page.goto('/?view=approvals')
  await expect(page.getByTestId('approvals-page')).toBeVisible()
}

test.describe('stand-in for access requests', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test.afterEach(async ({ request }) => {
    const api = process.env.API_URL ?? 'http://localhost:8000'
    await request.delete(`${api}/api/v1/access-requests/delegation`, { headers: { 'x-polaris-user': TOM } })
  })

  test('an owner names a stand-in, who sees it, and ends it', async ({ page }) => {
    await approvalsAs(page, TOM)
    const card = page.getByTestId('stand-in')
    await card.getByTestId('stand-in-choose').click()
    await expect(card.getByTestId('stand-in-save')).toBeDisabled()
    await card.getByRole('combobox').fill('James')
    await page.getByRole('option', { name: /James/ }).first().click()
    await card.getByTestId('stand-in-save').click()
    await expect(card.getByTestId('stand-in-current')).toContainText('is standing in for you until')

    await approvalsAs(page, JAMES)
    await expect(page.getByTestId('stand-in-covering')).toContainText('standing in for')

    await approvalsAs(page, TOM)
    await page.getByTestId('stand-in-end').click()
    await expect(page.getByTestId('stand-in-choose')).toHaveText('Name a stand-in')

    await approvalsAs(page, JAMES)
    await expect(page.getByTestId('stand-in-covering')).toHaveCount(0)
  })
})
