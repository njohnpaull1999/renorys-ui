import { expect, test, type Page } from '@playwright/test'

/**
 * The nomination exclusion list (product owner, 21 Dec 2026): a Service Administrator excludes an
 * account in Administration → Settings; it is then shown, with the reason, but can't be chosen as a
 * Business Owner, and the service refuses it on submission. Removing it restores it.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const WHY = 'Shared mailbox for the service desk (end-to-end check).'
const SHOTS = 'test-results/nomination-exclusions'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

async function as(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

test.describe.serial('Nomination exclusion list', () => {
  test.afterAll(async ({ request }) => {
    const list = await request.get(`${API}/api/v1/governance/nomination-exclusions`, { headers: headers(GOV) })
    for (const e of ((await list.json()) as { items: { objectId: string }[] }).items ?? []) {
      await request.delete(`${API}/api/v1/governance/nomination-exclusions/${e.objectId}?reason=${encodeURIComponent(WHY)}`, { headers: headers(GOV) })
    }
  })

  test('only a Service Administrator sees it', async ({ request }) => {
    expect((await request.get(`${API}/api/v1/governance/nomination-exclusions`, { headers: headers(JAMES) })).status()).toBe(403)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: excluded in Settings, shown with the reason in the owner picker, refused on submission`, async ({ page, request }) => {
      test.setTimeout(180_000)
      await as(page, GOV, theme)
      await page.goto('/?view=settings&section=workspace-requests')
      const section = page.getByTestId('nomination-exclusions')
      await expect(section).toBeVisible({ timeout: 60_000 })
      await section.getByRole('combobox', { name: 'Account to exclude' }).fill('Priya')
      await page.getByRole('option', { name: /Priya Nair/ }).first().click()
      await section.getByLabel('Reason for the exclusion change').fill(WHY)
      await section.getByRole('button', { name: 'Exclude', exact: true }).click()
      await expect(section.getByTestId('nomination-exclusion-list')).toContainText('Priya Nair')
      await page.screenshot({ path: `${SHOTS}/${theme}-settings.png` })

      // The owner picker (Eleanor's conversation) shows her with the reason; she can't be chosen.
      const chat = await page.context().newPage()
      await chat.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await chat.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(ELEANOR) } }))
      await chat.goto('/?view=create-workspace')
      await chat.getByRole('button', { name: theme === 'modern' ? 'Start workspace request' : 'Start', exact: true }).click()
      await chat.getByRole('option', { name: 'External Collaboration', exact: true }).click()
      const name = chat.getByPlaceholder('e.g. Project CloudAventa')
      await name.fill('Exclusion Check')
      await name.press('Enter')
      await chat.getByRole('option', { name: 'Information Technology (IT)', exact: true }).click()
      await chat.getByRole('option', { name: /^No/ }).click()
      await expect(chat.getByText('A secondary Business Owner is required', { exact: false })).toBeVisible()
      await chat.getByRole('combobox').fill('Priya')
      await expect(chat.getByTestId('picker-unavailable')).toContainText(WHY)
      await expect(chat.getByRole('option', { name: 'Priya Nair', exact: true })).toHaveCount(0)
      await chat.screenshot({ path: `${SHOTS}/${theme}-picker.png` })

      // And the service refuses her, whatever the screen offered.
      const refused = await request.post(`${API}/api/v1/workspaces`, {
        headers: headers(ELEANOR),
        data: { workspaceType: 'SharePoint Site', name: `Excl ${Date.now()}`, divisionCode: 'IT', sensitivity: 'Internal',
                primaryOwner: ELEANOR, secondaryOwner: PRIYA, justification: 'Exclusion check.', personalData: 'No',
                aiReady: false, fileArchiving: true },
      })
      expect(refused.status()).toBe(409)
      expect(await refused.text()).toContain('excluded from nominations')

      // Removed again: she can be nominated.
      await section.getByRole('button', { name: 'Remove Priya Nair from the exclusion list' }).click()
      await section.getByLabel('Reason for the exclusion change').fill(WHY)
      await section.getByRole('button', { name: 'Remove', exact: true }).click()
      await expect(section).toContainText('No account is excluded')
    })
  }
})
