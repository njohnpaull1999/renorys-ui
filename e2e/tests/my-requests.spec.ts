import { expect, test, type Page } from '@playwright/test'

/**
 * My Tasks: the requester's request once on My Requests, with its details; the owner's decision on
 * Approvals. Leaves nothing behind (the request it raises is cancelled at the end).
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
    // A run stopped part-way may have left Tom's request open: cancel it, so this one is the only one.
    const api = process.env.API_URL ?? 'http://localhost:8000'
    const left = ((await (await page.request.get(`${api}/api/v1/access-requests/mine`, { headers: { 'x-polaris-user': TOM } })).json()) as
      { items: { id: string; siteName: string; status: string }[] }).items
    for (const r of left.filter((r) => r.siteName === 'Finance Legacy 2015' && r.status === 'Awaiting Approval')) {
      await page.request.post(`${api}/api/v1/access-requests/${r.id}/cancel`, { headers: { 'x-polaris-user': TOM } })
    }
    await as(page, TOM)
    await page.goto('/?view=find-access')
    await page.getByTestId('access-search').fill('fin')
    await page.getByTestId('access-results').getByRole('option', { name: /Finance Legacy 2015/ }).click()
    const panel = page.getByTestId('access-request-panel')
    await panel.getByText('FinanceLegacy2015 Visitors').click()
    await panel.getByLabel('Justification').fill('Reading last year’s close for comparison.')
    await panel.getByTestId('submit-access-request').click()
    await expect(panel.getByRole('status')).toBeVisible()

    // My Requests: the request once, in one list (no tabs inside the tab, no second section for it).
    await page.goto('/?view=my-requests')
    const page_ = page.getByTestId('my-requests-page')
    const mine = page_.getByRole('row', { name: /Finance Legacy 2015.*Awaiting Approval/ })
    await expect(mine.first()).toBeVisible()
    await expect(mine).toHaveCount(1)
    await expect(page_.getByRole('tab')).toHaveCount(0)

    // Under its type's own header.
    await expect(page_.getByTestId('my-requests-workspace').getByRole('heading', { level: 2, name: /^Workspace/ })).toBeVisible()
    await expect(page_.getByTestId('my-requests-workspace').getByRole('row', { name: /Finance Legacy 2015.*Awaiting Approval/ })).toHaveCount(1)

    // Opening it shows everything about it, read from the request's own record.
    await mine.first().getByRole('button', { name: /Open/ }).click()
    const details = page.getByTestId('request-details')
    await expect(details).toBeVisible()
    for (const label of ['Request type', 'Workspace', 'Requester', 'Submitted', 'Status', 'Next action', 'Who can decide', 'Approval stage']) {
      await expect(details.getByText(label, { exact: true }).first()).toBeVisible()
    }
    await expect(details.getByTestId('request-history')).toContainText('Requested')
    await page.screenshot({ path: 'test-results/my-tasks/request-details.png' })
    await page.keyboard.press('Escape')
    await expect(details).toHaveCount(0)

    // The owner decides it on the Approvals tab of My Tasks, where it is listed once.
    await as(page, SOFIA)
    await page.goto('/?view=approvals')
    await expect(page.getByRole('heading', { level: 1, name: 'My Tasks' })).toBeVisible()
    await expect(page.getByRole('tablist', { name: 'My tasks' }).getByRole('tab', { name: /^Approvals/ })).toHaveAttribute('aria-selected', 'true')
    const card = page.getByTestId('pending-approvals').getByTestId('access-approval-card').filter({ hasText: 'Finance Legacy 2015' })
    await expect(card.first()).toBeVisible()
    await expect(card).toHaveCount(1)

    await as(page, TOM)
    await page.goto('/?view=find-access')
    const open = page.getByTestId('my-access-requests').getByRole('row', { name: /Awaiting Approval/ }).first()
    await open.getByRole('button', { name: 'Cancel request' }).click()
    await expect(page.getByTestId('my-access-requests').getByRole('row', { name: /Awaiting Approval/ })).toHaveCount(0)

    // Once cancelled, My Requests lists it under Completed, not Open (UAT, 19 December).
    await page.goto('/?view=my-requests')
    const completed = page.getByTestId('my-requests-workspace').getByTestId('my-requests-completed')
    await expect(completed.getByRole('heading', { name: /Completed/ })).toBeVisible()
    await expect(completed.getByRole('row', { name: /Finance Legacy 2015/ }).first()).toBeVisible()
    await expect(page.getByTestId('my-requests-workspace').getByTestId('my-requests-open').getByRole('row', { name: /Finance Legacy 2015.*Awaiting Approval/ })).toHaveCount(0)
  })
})
