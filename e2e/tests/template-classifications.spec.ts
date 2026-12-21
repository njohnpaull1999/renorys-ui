import { expect, test, type Page } from '@playwright/test'

/**
 * Allowed classifications per template (product owner, 21 Dec 2026): a Service Administrator adds
 * Strictly Confidential to Microsoft Teams in Administration → Templates; the creation conversation
 * then offers it and the service accepts it. Restoring the default takes it away again, in both.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const AMARA = 'amara.okafor@cloudaventa.onmicrosoft.com'
const WHY = 'Teams may hold Strictly Confidential matters (end-to-end check).'
const SHOTS = 'test-results/template-classifications'
const TEAM = 'Microsoft Team'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

async function as(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

const sconfTeam = () => ({
  workspaceType: TEAM, name: `Sconf ${Date.now()}`, divisionCode: 'IT', sensitivity: 'Strictly Confidential',
  primaryOwner: ELEANOR, secondaryOwner: AMARA, personalData: 'No', aiReady: false, fileArchiving: true,
})

test.describe.serial('Template classifications', () => {
  test.afterAll(async ({ request }) => {
    await request.put(`${API}/api/v1/governance/template-classifications/${encodeURIComponent(TEAM)}`, {
      headers: headers(GOV), data: { allowed: null, reason: WHY },
    })
  })

  test('only a Service Administrator may change them', async ({ request }) => {
    const r = await request.put(`${API}/api/v1/governance/template-classifications/${encodeURIComponent(TEAM)}`, {
      headers: headers(ELEANOR), data: { allowed: ['Internal'], reason: WHY },
    })
    expect(r.status()).toBe(403)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: Strictly Confidential added to Teams, offered in the conversation, then restored`, async ({ page, request }) => {
      test.setTimeout(180_000)
      const check = () => request.post(`${API}/api/v1/workspaces/policy-check`, { headers: headers(ELEANOR), data: sconfTeam() })
      expect((await (await check()).json()).passed).toBe(false) // the default: Internal and Confidential

      await as(page, GOV, theme)
      await page.goto('/?view=templates')
      const card = page.getByTestId('template-card').filter({ hasText: TEAM }).first()
      await expect(card).toBeVisible({ timeout: 60_000 })
      await card.getByRole('button', { name: 'View contents' }).click()
      const editor = page.getByTestId('template-classifications')
      await expect(editor).toBeVisible()
      await editor.getByTestId('classification-Strictly Confidential').click()
      await editor.getByLabel('Reason for the classification change').fill(WHY)
      await editor.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(editor).toContainText('Changed from the default')
      await page.screenshot({ path: `${SHOTS}/${theme}-templates.png` })

      // The conversation offers it, and the service accepts it.
      const chat = await page.context().newPage()
      await chat.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await chat.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(ELEANOR) } }))
      await chat.goto('/?view=create-workspace')
      await chat.getByRole('button', { name: theme === 'modern' ? 'Start workspace request' : 'Start', exact: true }).click()
      await chat.getByRole('option', { name: TEAM, exact: true }).click()
      const name = chat.getByPlaceholder('e.g. Project CloudAventa')
      await name.fill('Classification Check')
      await name.press('Enter')
      await chat.getByRole('option', { name: 'Information Technology (IT)', exact: true }).click()
      await expect(chat.getByRole('option', { name: 'Strictly Confidential', exact: true })).toBeVisible()
      await chat.screenshot({ path: `${SHOTS}/${theme}-conversation.png` })
      await chat.close()
      expect((await (await check()).json()).passed).toBe(true)

      // Restored: the default list again, here and on the server.
      await editor.getByLabel('Reason for the classification change').fill(WHY)
      await editor.getByRole('button', { name: 'Restore default' }).click()
      await expect(editor).toContainText('The RENORYS default')
      expect((await (await check()).json()).passed).toBe(false)
    })
  }
})
