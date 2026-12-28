import { expect, test, type Page } from '@playwright/test'

/**
 * Testing and Demonstration: approve new workspaces automatically (Administration → Settings).
 * Needs an API designated for it (TESTING_DEMO_ENVIRONMENT=true); skipped otherwise.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const LABEL = 'Testing/Demo – Auto-approved'
const NAME = 'Testing and Demonstration: approve new workspaces automatically'
const headers = (upn: string) => ({ 'x-polaris-user': upn })
const reason = 'End-to-end check of automatic approval.'

async function as(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

const submit = (page: Page, workspaceType: string) =>
  page.request.post(`${API}/api/v1/workspaces`, {
    headers: headers(ELEANOR),
    data: {
      workspaceType, name: `Auto ${Date.now()}`, divisionCode: 'IT', sensitivity: 'Internal', primaryOwner: ELEANOR,
      secondaryOwner: JAMES, justification: 'Automatic approval check.', personalData: 'No', aiReady: false, fileArchiving: true,
    },
  })

test.describe.serial('Testing/Demo automatic approval', () => {
  test.beforeEach(async ({ request }) => {
    const r = await request.get(`${API}/api/v1/governance/auto-approval`, { headers: headers(GOV) })
    test.skip(!((await r.json()) as { available: boolean }).available, 'Not a testing or demonstration environment.')
  })
  test.afterAll(async ({ request }) => {
    await request.put(`${API}/api/v1/governance/auto-approval`, { headers: headers(GOV), data: { enabled: false, reason } })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: off by default, switched on with a reason, recorded as Testing/Demo, and off again`, async ({ page }) => {
      test.setTimeout(180_000)
      await as(page, GOV, theme)
      await page.goto('/?view=settings&section=testing')
      const toggle = page.getByTestId('setting-auto-approval')
      await expect(toggle).toBeVisible({ timeout: 60_000 })
      await expect(toggle).not.toBeChecked()

      const waits = await submit(page, 'SharePoint Site')
      expect(waits.ok(), await waits.text()).toBeTruthy()
      expect(((await waits.json()) as { status: string }).status).toBe('Awaiting Approval')

      const set = async () => {
        await toggle.click()
        await page.getByLabel('Reason for changing automatic approval').fill(reason)
        await page.getByRole('button', { name: 'Save', exact: true }).click()
        await expect(page.getByLabel('Reason for changing automatic approval')).toHaveCount(0)
      }
      await set()
      await expect(page.getByRole('switch', { name: NAME })).toBeChecked()

      for (const type of ['SharePoint Site', 'Microsoft Team']) {
        const made = await submit(page, type)
        expect(made.ok(), await made.text()).toBeTruthy()
        const body = (await made.json()) as { status: string; approver: string }
        expect(body.status).toBe('Provisioning')
        expect(body.approver).toBe(LABEL)
      }

      await set()
      await expect(page.getByRole('switch', { name: NAME })).not.toBeChecked()
      expect(((await (await submit(page, 'Microsoft Team')).json()) as { status: string }).status).toBe('Awaiting Approval')
    })
  }

  test('someone who is not a Service Administrator can neither change nor see it', async ({ request }) => {
    const seen = await request.get(`${API}/api/v1/governance/auto-approval`, { headers: headers(JAMES) })
    expect(seen.status()).toBe(403) // configuration is read by Service Administrators only (S2, 28 Dec 2026)
    const put = await request.put(`${API}/api/v1/governance/auto-approval`, { headers: headers(JAMES), data: { enabled: true, reason } })
    expect(put.status()).toBe(403)
  })
})
