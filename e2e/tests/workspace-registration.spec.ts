import { expect, test, type Page } from '@playwright/test'

/**
 * Workspace Registration through the real UI: Workspace Governance covers
 * registered workspaces only. An administrator registers an existing site
 * (Legal Contracts Archive, which exists in the demo tenant but no one
 * registered); its owner then sees it in Owned by Me as Registered only, and removing
 * the registration takes it out again. Leaves the data as it found it.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const AMARA = 'amara.okafor@cloudaventa.onmicrosoft.com'
const API_URL = process.env.API_URL ?? 'http://localhost:8000'
const LEGAL = 'https://cloudaventa.sharepoint.com/sites/LegalContractsArchive'

async function as(page: Page, upn: string) {
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
}

async function otherSites(page: Page, upn: string): Promise<string[]> {
  const r = await page.request.get(`${API_URL}/api/v1/me/workspaces?view=other-sites&limit=100`, {
    headers: { 'x-polaris-user': upn },
  })
  return ((await r.json()) as { items: { name: string }[] }).items.map((i) => i.name)
}

test.describe('workspace registration', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')
  // Both themes register and remove the same site: one after the other.
  test.describe.configure({ mode: 'serial' })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: an administrator registers an existing site; only then its owner sees it`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      expect(await otherSites(page, ELEANOR)).not.toContain('Legal Contracts Archive')

      await as(page, GOV)
      await page.goto('/?view=workspace-registration')
      await expect(page.getByRole('heading', { level: 1, name: 'Workspace Registration' })).toBeVisible()
      await expect(page.getByTestId('registration-stats')).toContainText('In Workspaces')

      // Validation: a site that doesn't exist is reported, nothing is added.
      await page.getByTestId('registration-ref').fill('https://cloudaventa.sharepoint.com/sites/NoSuchSite')
      await page.getByTestId('registration-add').click()
      await expect(page.getByTestId('registration-result')).toContainText('Not found')

      await page.getByTestId('registration-ref').fill(LEGAL)
      await page.getByTestId('registration-add').click()
      const result = page.getByTestId('registration-result')
      await expect(result).toContainText('Registered')
      await expect(result).toContainText('2 owners and 1 member read from Microsoft 365')
      const row = page.getByTestId('registered-site-row').filter({ hasText: 'Legal Contracts Archive' })
      await expect(row).toContainText('Registered only')
      expect(await otherSites(page, ELEANOR)).toContain('Legal Contracts Archive')

      // Twice is a duplicate.
      await page.getByTestId('registration-ref').fill(LEGAL)
      await page.getByTestId('registration-add').click()
      await expect(result).toContainText('Already registered')

      await row.getByTestId('registration-remove').click()
      await expect(row).toHaveCount(0)
      expect(await otherSites(page, ELEANOR)).not.toContain('Legal Contracts Archive')
      await page.screenshot({ path: `screenshots/workspace-registration-${theme}.png`, fullPage: true })
    })
  }

  test('someone who isn’t an administrator is told so', async ({ page }) => {
    await as(page, AMARA)
    await page.goto('/?view=workspace-registration')
    // The Administration gate now refuses before the page's own check (RBAC, enforcement on or off).
    await expect(page.getByTestId('entitlement-notice')).toContainText('For administrators only')
  })
})
