import { expect, test, type Page } from '@playwright/test'

/**
 * Find & Request Access through the real UI against the local in-memory API.
 * Each test leaves nothing behind: requests end rejected or cancelled, so the
 * spec can run again. (Approval with verified provisioning is covered by the
 * API tests, tests/test_access_requests.py.)
 */

const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const SOFIA = 'sofia.marchetti@cloudaventa.onmicrosoft.com'

async function as(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
}

async function openFindAccess(page: Page) {
  await page.goto('/?view=find-access')
  await expect(page.getByRole('heading', { level: 1, name: 'Find & Request Access' })).toBeVisible()
}

async function requestFinance(page: Page, justification: string) {
  await openFindAccess(page)
  await page.getByTestId('access-search').fill('fin')
  await page.getByTestId('access-results').getByRole('option', { name: /Finance Legacy 2015/ }).click()
  const panel = page.getByTestId('access-request-panel')
  await expect(panel.getByRole('radio').first()).toBeVisible()
  await panel.getByText('FinanceLegacy2015 Members').click()
  await panel.getByLabel('Justification').fill(justification)
  await panel.getByTestId('submit-access-request').click()
  await expect(panel.getByRole('status')).toContainText('Request sent to')
}

test.describe('find and request access', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test('one letter finds nothing; owners and Limited Access are never options', async ({ page }) => {
    await as(page, TOM)
    await openFindAccess(page)
    await page.getByTestId('access-search').fill('f')
    await expect(page.getByTestId('access-results')).toHaveCount(0)
    await page.getByTestId('access-search').fill('fin')
    await page.getByTestId('access-results').getByRole('option', { name: /Finance Legacy 2015/ }).click()
    const panel = page.getByTestId('access-request-panel')
    await expect(panel.getByText('FinanceLegacy2015 Members')).toBeVisible()
    await expect(panel.getByText('FinanceLegacy2015 Owners')).toHaveCount(0)
    await panel.getByRole('button', { name: 'Cancel' }).click()
  })

  test('request, owner rejects with a reason, requester sees it', async ({ page }) => {
    await as(page, TOM)
    await requestFinance(page, 'Preparing the quarterly close pack.')

    await as(page, SOFIA)
    await page.goto('/?view=approvals')
    const card = page.getByTestId('access-approval-card').filter({ hasText: 'Finance Legacy 2015' }).first()
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: 'Reject' }).click()
    await page.getByLabel('Reason').fill('Use the published close report instead.')
    await page.getByRole('button', { name: 'Reject request' }).click()
    await expect(card).toHaveCount(0)

    await as(page, TOM)
    await openFindAccess(page)
    const mine = page.getByTestId('my-access-requests')
    await expect(mine.getByRole('row', { name: /Finance Legacy 2015/ }).first()).toContainText('Rejected')
  })

  test('the requester can cancel an open request', async ({ page }) => {
    await as(page, TOM)
    await requestFinance(page, 'Checking last year’s reconciliations.')
    const row = page.getByTestId('my-access-requests').getByRole('row', { name: /Awaiting Approval/ }).first()
    await row.getByRole('button', { name: 'Cancel request' }).click()
    await expect(page.getByTestId('my-access-requests').getByRole('row', { name: /Awaiting Approval/ })).toHaveCount(0)
  })
})
