import { expect, test, type Page } from '@playwright/test'

/**
 * One Workspace Renewal & Recertification process (26 Dec 2026), both themes.
 *
 * - Certifications is oversight: Review & Renew opens the full renewal; nothing is signed off there.
 * - Business Owners complete their own renewal. There is no manual escalation (removed 26 Dec 2026):
 *   no Escalate action, and a governance administrator sees the renewal read only.
 *
 * Changes nothing.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const OWNER = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const SHOTS = process.env.SHOTS_DIR ?? 'test-results/renewal-recertification'

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string, target?: string) {
  await page.addInitScript(
    ([t, id]) => {
      localStorage.setItem('polaris-ui-theme', t as string)
      if (id) sessionStorage.setItem('renorys.lifecycle-target.workspace-renewal', id as string)
    },
    [theme, target ?? ''],
  )
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
  await page.goto(`/?view=${view}`)
}

type Item = { workspaceId: string; workspaceName: string; workspaceTitle?: string; canCertify: boolean }

test.describe('workspace renewal & recertification', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: Business Owners renew; no manual escalation; administrators have oversight only`, async ({ browser, request }) => {
      const items = ((await (await request.get(`${API}/api/v1/governance/certifications`, { headers: { 'x-polaris-user': OWNER } })).json()) as { items: Item[] }).items
      const target = items.find((r) => r.canCertify)
      test.skip(!target, 'needs a workspace the owner renews')
      const name = target!.workspaceTitle || target!.workspaceName

      // The Business Owner: Certifications → Review & Renew → the renewal page, with Complete renewal and no Escalate.
      const ownerPage = await (await browser.newContext()).newPage()
      await openAs(ownerPage, OWNER, theme, 'certifications')
      const cert = ownerPage.getByTestId('certifications-page')
      await cert.getByRole('tab', { name: /^All/ }).click()
      await cert.getByTestId('certification-row').filter({ hasText: name }).first().getByTestId('certify').click()
      await expect(ownerPage.getByTestId('workspace-renewal')).toBeVisible()
      await expect(ownerPage.getByTestId('workspace-renew-submit')).toBeVisible()
      await expect(ownerPage.getByRole('button', { name: /Escalate/ })).toHaveCount(0)
      await expect(ownerPage.getByTestId('workspace-escalate')).toHaveCount(0)
      await ownerPage.screenshot({ path: `${SHOTS}/${theme}-owner-renewal.png`, fullPage: true })

      // The governance administrator: oversight on Certifications, and the renewal page is read only.
      const govPage = await (await browser.newContext()).newPage()
      await openAs(govPage, GOV, theme, 'certifications')
      const govCert = govPage.getByTestId('certifications-page')
      await govCert.getByRole('tab', { name: /^All/ }).click()
      const row = govCert.getByTestId('certification-row').filter({ hasText: name }).first()
      await expect(row.getByTestId('oversight')).toBeVisible()
      await expect(row.getByTestId('certify')).toHaveCount(0)

      const adminRenewal = await (await browser.newContext()).newPage()
      await openAs(adminRenewal, GOV, theme, 'workspace-renewal', target!.workspaceId)
      await expect(adminRenewal.getByTestId('workspace-renewal')).toBeVisible()
      await expect(adminRenewal.getByTestId('renewal-view-only')).toContainText('View only')
      await expect(adminRenewal.getByTestId('workspace-renew-submit')).toHaveCount(0)
      await expect(adminRenewal.getByRole('button', { name: /Escalate/ })).toHaveCount(0)
      await adminRenewal.screenshot({ path: `${SHOTS}/${theme}-admin-read-only.png`, fullPage: true })
    })
  }
})
