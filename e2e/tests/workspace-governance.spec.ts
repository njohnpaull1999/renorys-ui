import { expect, test, type Page } from '@playwright/test'

/**
 * Workspace Governance additions of 5 December: the live Certifications page,
 * the request expiry and certification interval settings, Module Readiness, and
 * name clashes found before approval. Both themes. Changes nothing.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const OWNER = 'eleanor.vance@cloudaventa.onmicrosoft.com' // owns workspaces, not an administrator

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
  await page.goto(`/?view=${view}`)
}

test.describe('workspace governance', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: certifications are live, with state, history and a review`, async ({ page }) => {
      await openAs(page, GOV, theme, 'certifications')
      const cert = page.getByTestId('certifications-page')
      await expect(cert).toBeVisible()
      await expect(cert.getByTestId('certification-intervals')).toContainText('12 months (Internal)')
      await cert.getByRole('tab', { name: /^All/ }).click()
      const row = cert.getByTestId('certification-row').first()
      await expect(row).toBeVisible()
      await row.getByRole('button', { name: 'Details' }).click()
      await expect(cert.getByText('What the review covers')).toBeVisible()
      // Approved correction R5: a governance administrator has oversight of every certification
      // but certifies only where they are a Business Owner or reviewer (they own none here).
      await expect(row.getByTestId('oversight')).toBeVisible()
      await expect(cert.getByTestId('certify')).toHaveCount(0)
      await expect(page.getByText(/preview|illustrative/i)).toHaveCount(0)
    })

    test(`${theme}: a Business Owner certifies their own workspace`, async ({ page }) => {
      await openAs(page, OWNER, theme, 'certifications')
      const cert = page.getByTestId('certifications-page')
      await cert.getByRole('tab', { name: /^All/ }).click()
      const row = cert.getByTestId('certification-row').filter({ has: page.getByTestId('certify') }).first()
      await expect(row).toBeVisible()
      await expect(cert.getByTestId('oversight')).toHaveCount(0)
      await row.getByTestId('certify').click()
      await expect(page.getByRole('dialog')).toContainText('Sign off access')
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    })

    test(`${theme}: settings carry request expiry and certification intervals`, async ({ page }) => {
      await openAs(page, GOV, theme, 'settings')
      await expect(page.getByTestId('setting-access-request-expiry')).toBeVisible()
      await expect(page.getByTestId('setting-certification-strictly-confidential')).toHaveValue('4')
    })
  }

  test('module readiness separates the RENORYS licence from Microsoft prerequisites', async ({ page }) => {
    await openAs(page, GOV, 'modern', 'licensing')
    await page.getByRole('tab', { name: 'Licences & Consumption' }).click()
    await page.getByRole('tab', { name: 'Module Readiness' }).click()
    const ready = page.getByTestId('module-readiness')
    await expect(ready).toContainText('Workspaces')
    await expect(ready).toContainText('Information Barriers')
    await expect(ready.getByText('Not available from Microsoft').first()).toBeVisible()
  })

  test('a name already in use is reported before the request is submitted', async ({ request }) => {
    const headers = { 'x-polaris-user': GOV }
    const workspaces = await (await request.get('http://localhost:8000/api/v1/workspaces', { headers })).json()
    const taken = workspaces.find((w: { siteUrl: string | null }) => w.siteUrl)
    test.skip(!taken, 'no workspace with a site in this database')
    const preview = await request.post('http://localhost:8000/api/v1/workspaces/preview', {
      headers,
      data: { workspaceType: taken.type, divisionCode: taken.divisionCode, name: taken.name, sensitivity: taken.sensitivity },
    })
    const body = await preview.json()
    if (body.complete && body.siteUrl?.toLowerCase() === taken.siteUrl.toLowerCase()) {
      expect(body.conflicts.length).toBeGreaterThan(0)
    }
  })
})
