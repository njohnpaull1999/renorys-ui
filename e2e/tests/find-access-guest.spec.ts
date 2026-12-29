import { expect, test, type Page } from '@playwright/test'

/**
 * Requests on behalf of someone else (25 Dec 2026), both themes, against the local API.
 *
 * 1. Find & Request Access: "Requested for" with Myself as the default, Another internal user on
 *    any requestable site (end to end: raised, shown to the approver, rejected), and Existing Guest
 *    User only for External Collaboration workspaces. The local demo has no active External
 *    Collaboration site, so the guest choice is shown by adding the API's `guest` block to the
 *    real options response; everything else (the guest search, the request) is the real API,
 *    which refuses the request because the site isn't External Collaboration. Approval and
 *    provisioning for a guest are covered by the API tests (GuestOnBehalfTests).
 * 2. The dedicated guest access request: its people picker offers existing guests only.
 */

const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const SOFIA = 'sofia.marchetti@cloudaventa.onmicrosoft.com'
const GUEST = 'Alex Morgan (Partner Firm)'
const API = process.env.API_URL ?? 'http://localhost:8000'

async function as(page: Page, upn: string) {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
}

/** The real options response, with the guest block an External Collaboration workspace returns. */
async function withGuestBlock(page: Page, upn: string, guest: { allowed: boolean; reason: string | null }) {
  await page.route('**/api/v1/access/sites/*/options', async (route) => {
    const res = await route.fetch({ headers: { ...route.request().headers(), 'x-polaris-user': upn } })
    const body = await res.json()
    body.guest = { ...guest, options: guest.allowed ? body.options : [], durations: [30, 90, 180, 365], approvedDomains: ['partnerfirm.com'] }
    await route.fulfill({ response: res, json: body })
  })
}

async function openFinance(page: Page, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.goto('/?view=find-access')
  await page.getByTestId('access-search').fill('fin')
  await page.getByTestId('access-results').getByRole('option', { name: /Finance Legacy 2015/ }).click()
  const panel = page.getByTestId('access-request-panel')
  await expect(panel.getByRole('radio').first()).toBeVisible()
  return panel
}

test.describe('requests for someone else', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  // Leave nothing open: one open request per person and site.
  test.afterEach(async ({ request }) => {
    const headers = { 'x-polaris-user': TOM }
    const mine = (await (await request.get(`${API}/api/v1/access-requests/mine`, { headers })).json()) as {
      items: { id: string; canCancel: boolean }[]
    }
    for (const r of mine.items.filter((x) => x.canCancel)) {
      await request.post(`${API}/api/v1/access-requests/${r.id}/cancel`, { headers })
    }
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: Myself is the default; no guest choice outside External Collaboration`, async ({ page }) => {
      await as(page, TOM)
      const panel = await openFinance(page, theme)
      const who = panel.getByTestId('requested-for-select')
      await expect(who).toHaveValue('self')
      await expect(who.locator('option')).toHaveText([`Myself (${TOM})`, 'Another internal user'])
    })

    test(`${theme}: another internal user is asked for, approved by the owners as usual`, async ({ page }) => {
      await as(page, TOM)
      const panel = await openFinance(page, theme)
      await panel.getByTestId('requested-for-select').selectOption('internal')
      const search = panel.getByLabel('Person to request access for')
      await search.fill('a')
      const listed = page.getByRole('option')
      await expect(listed.first()).toBeVisible()
      for (const text of await listed.allInnerTexts()) expect(text).not.toContain('Guest')
      await search.fill('Priya')
      await page.getByRole('option', { name: /Priya Nair/ }).click()
      await panel.getByText('FinanceLegacy2015 Members').click()
      await panel.getByLabel('Justification').fill('Priya covers the quarterly close this month.')
      await panel.getByTestId('submit-access-request').click()
      await expect(panel.getByRole('status')).toContainText('Request for Priya Nair sent to')
      await expect(page.getByTestId('my-access-requests').getByTestId('requested-for-recipient').first()).toHaveText('For Priya Nair')
      await page.screenshot({ path: `test-results/${theme}-find-access-internal.png` })

      // The owner sees who asked and who it is for, and decides as for any request.
      await as(page, SOFIA)
      await page.goto('/?view=approvals')
      const card = page.getByTestId('access-approval-card').filter({ hasText: 'for Priya Nair' }).first()
      await expect(card).toContainText('Finance Legacy 2015')
      await card.getByRole('button', { name: 'Reject' }).click()
      await page.getByLabel('Reason').fill('Priya already has the published close report.')
      await page.getByRole('button', { name: 'Reject request' }).click()
      await expect(card).toHaveCount(0)
    })

    test(`${theme}: Myself is the default; an existing guest is searched among guests only`, async ({ page }) => {
      await as(page, TOM)
      await withGuestBlock(page, TOM, { allowed: true, reason: null })
      const panel = await openFinance(page, theme)
      const who = panel.getByTestId('requested-for-select')
      await expect(who).toHaveValue('self')
      await expect(who.locator('option')).toHaveText([`Myself (${TOM})`, 'Another internal user', 'Existing Guest User'])
      await who.selectOption('guest')

      // Guest access always ends: no "until removed".
      await expect(panel.getByLabel('How long').locator('option')).toHaveText(['30 days', '90 days', '180 days', '1 year'])
      await expect(panel.getByTestId('submit-access-request')).toBeDisabled()

      const search = panel.getByLabel('Guest to request access for')
      const asked = page.waitForRequest((r) => r.url().includes('/directory/principals') && r.url().includes('guests=true'))
      await search.fill('a')
      await asked
      const listed = page.getByRole('option')
      await expect(listed.first()).toBeVisible()
      for (const text of await listed.allInnerTexts()) expect(text).toContain('Guest')
      await search.fill('Alex')
      await page.getByRole('option', { name: new RegExp(GUEST.replace(/[()]/g, '\\$&')) }).click()

      await panel.getByText('FinanceLegacy2015 Members').click()
      await panel.getByLabel('Justification').fill('The partner firm reviews the close pack.')
      const posted = page.waitForRequest((r) => r.url().endsWith('/access-requests') && r.method() === 'POST')
      await panel.getByTestId('submit-access-request').click()
      const body = (await posted).postDataJSON()
      expect(body.onBehalfOf).toContain('#EXT#')
      expect(body.durationDays).toBe(30)
      // The server decides: this site isn't an External Collaboration workspace.
      await expect(panel.getByText(/only for External Collaboration workspaces/)).toBeVisible()
      await page.screenshot({ path: `test-results/${theme}-find-access-guest.png` })
    })

    test(`${theme}: the workspace's own policy is shown when it doesn't allow guests`, async ({ page }) => {
      await as(page, TOM)
      await withGuestBlock(page, TOM, { allowed: false, reason: 'POL-001: Strictly Confidential workspaces are internal-only.' })
      const panel = await openFinance(page, theme)
      await expect(panel.getByTestId('requested-for-select').locator('option[value="guest"]')).toHaveAttribute('disabled', '')
      await expect(panel.getByTestId('guest-request-blocked')).toContainText('POL-001')
    })

    test(`${theme}: the dedicated guest access picker offers existing guests only`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await as(page, ELEANOR)
      // As for an External Collaboration workspace whose policy allows guests (none is active locally).
      await page.route('**/api/v1/workspaces/*/guest-eligibility', (route) =>
        route.fulfill({ json: { allowed: true, reason: null, sharing: 'Approved Domains', approvedDomains: ['partnerfirm.com'], maxDays: 365 } }),
      )
      await page.goto('/?view=manage-workspace')
      await page.getByRole('button', { name: /FA-ProjectCedar-CONF/ }).first().click()
      await page.getByTestId('workspace-guest-access').getByTestId('request-guest-access').click()
      // A Business Owner adds the guest at once: no approval step is offered.
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('heading', { name: 'Add guest' })).toBeVisible()
      await expect(dialog).toContainText('no approval is needed')
      await expect(dialog.getByTestId('submit-change-request')).toHaveText('Add guest')
      const search = dialog.getByLabel('Guest to give access')
      await search.fill('a')
      const listed = page.getByRole('option')
      await expect(listed.first()).toBeVisible()
      for (const text of await listed.allInnerTexts()) expect(text).toContain('Guest')
      await search.fill('tom')
      await expect(page.getByText('No existing guests match.')).toBeVisible()   // members aren't offered
    })

    test(`${theme}: the workspace's own add control offers internal users and groups, never guests`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await as(page, ELEANOR)
      await page.goto('/?view=manage-workspace')
      await page.getByRole('button', { name: /FA-ProjectCedar-CONF/ }).first().click()
      const add = page.getByTestId('add-internal-access')
      await expect(add.getByText('Add internal users and groups')).toBeVisible()
      await expect(add).toContainText('use Add guest under Guest access')
      const search = add.getByRole('combobox', { name: 'Person or group to add' })
      await search.fill('Alex')
      await expect(page.getByText('No people or groups match.')).toBeVisible()   // the guest isn't offered here
      await search.fill('Priya')
      await expect(page.getByRole('option', { name: /Priya Nair/ })).toBeVisible()   // internal people still are
    })
  }
})
