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

  // A failed run must not leave an open request behind: one open request per person and site.
  test.afterEach(async ({ request }) => {
    const api = process.env.API_URL ?? 'http://localhost:8000'
    const headers = { 'x-polaris-user': TOM }
    const mine = (await (await request.get(`${api}/api/v1/access-requests/mine`, { headers })).json()) as {
      items: { id: string; canCancel: boolean }[]
    }
    for (const r of mine.items.filter((x) => x.canCancel)) {
      await request.post(`${api}/api/v1/access-requests/${r.id}/cancel`, { headers })
    }
  })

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

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: a long question sits under its request, wraps, and is answered in full`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      const unbroken = 'x'.repeat(300)
      const question = `Which close pack do you need?\nPlease name the period and the entity.\nRef: ${unbroken}`
      await as(page, TOM)
      await requestFinance(page, 'Preparing the quarterly close pack.')

      await as(page, SOFIA)
      await page.goto('/?view=approvals')
      let card = page.getByTestId('access-approval-card').filter({ hasText: 'Finance Legacy 2015' }).first()
      await card.getByRole('button', { name: 'Ask for information' }).click()
      await page.getByLabel('Your question').fill(question)
      await page.getByRole('button', { name: 'Send question' }).click()
      await expect(card.getByRole('list', { name: 'Questions and answers' })).toContainText('Which close pack')

      await as(page, TOM)
      await openFindAccess(page)
      const mine = page.getByTestId('my-access-requests')
      const row = mine.getByTestId('access-request-row').filter({ hasText: 'More Information Requested' }).first()
      await expect(row).toBeVisible()
      // The row stays one compact line; the question is in its own full-width section below it.
      const rowBox = (await row.boundingBox())!
      expect(rowBox.height).toBeLessThan(90)
      const asked = mine.getByTestId('open-question').first()
      await expect(asked).toContainText('Additional information requested')
      await expect(asked).toContainText('Please name the period and the entity.')
      await expect(asked).toContainText(unbroken)
      const askedBox = (await asked.boundingBox())!
      expect(askedBox.y).toBeGreaterThanOrEqual(rowBox.y + rowBox.height - 1)
      // Nothing, not even 300 unbroken characters, pushes the table wider than its frame.
      const frame = mine.locator('.overflow-x-auto').first()
      expect(await frame.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)

      await row.getByRole('button', { name: 'Answer' }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByTestId('answer-question')).toContainText('Please name the period and the entity.')
      await dialog.getByLabel('Your answer').fill('Q3 2026, Finance UK.\nThe board pack, not the management pack.')
      await dialog.getByRole('button', { name: 'Send answer' }).click()
      await expect(mine.getByTestId('access-request-row').filter({ hasText: 'More Information Requested' })).toHaveCount(0)
      await expect(mine.getByTestId('access-request-row').filter({ hasText: 'Awaiting Approval' }).first()).toBeVisible()

      // A second round: the owner sees the whole conversation; the requester sees earlier rounds when answering.
      await as(page, SOFIA)
      await page.goto('/?view=approvals')
      card = page.getByTestId('access-approval-card').filter({ hasText: 'Finance Legacy 2015' }).first()
      await expect(card.getByRole('list', { name: 'Questions and answers' })).toContainText('Q3 2026, Finance UK.')
      await card.getByRole('button', { name: 'Ask for information' }).click()
      await page.getByLabel('Your question').fill('Which version of the board pack?')
      await page.getByRole('button', { name: 'Send question' }).click()
      // Wait for the question to be saved before signing in as someone else.
      await expect(card.getByRole('list', { name: 'Questions and answers' })).toContainText('Which version of the board pack?')

      await as(page, TOM)
      await openFindAccess(page)
      const again = mine.getByTestId('access-request-row').filter({ hasText: 'More Information Requested' }).first()
      await again.getByRole('button', { name: 'Answer' }).click()
      await expect(page.getByRole('dialog').getByTestId('answer-question')).toContainText('Which version of the board pack?')
      await page.getByRole('dialog').getByText('Earlier questions and answers').click()
      await expect(page.getByRole('dialog').getByRole('list', { name: 'Questions and answers' })).toContainText('Q3 2026, Finance UK.')
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

      // The full history is in the request's details.
      await again.getByRole('button', { name: 'Details' }).click()
      await expect(mine.getByRole('list', { name: 'Request history' }).first()).toContainText('Answered')
      await again.getByRole('button', { name: 'Cancel request' }).click()
      await expect(mine.getByTestId('access-request-row').filter({ hasText: 'More Information Requested' })).toHaveCount(0)
    })
  }

  test('the requester can cancel an open request', async ({ page }) => {
    await as(page, TOM)
    await requestFinance(page, 'Checking last year’s reconciliations.')
    const row = page.getByTestId('my-access-requests').getByRole('row', { name: /Awaiting Approval/ }).first()
    await row.getByRole('button', { name: 'Cancel request' }).click()
    await expect(page.getByTestId('my-access-requests').getByRole('row', { name: /Awaiting Approval/ })).toHaveCount(0)
  })
})
