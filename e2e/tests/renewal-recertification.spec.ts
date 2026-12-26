import { expect, test, type Page } from '@playwright/test'

/**
 * One Workspace Renewal & Recertification process (26 Dec 2026), both themes.
 *
 * - Certifications is oversight: Review & Renew opens the full renewal; nothing is signed off there.
 * - A Business Owner escalates a renewal to a governance administrator on the renewal page: it stays
 *   outstanding (date not moved, not certified) and the owner can't complete it.
 * - The governance administrator then completes it on the same page, with the same checks.
 *
 * Changes local demo data only (one escalation and renewal per theme).
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const OWNER = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const SHOTS = process.env.SHOTS_DIR ?? 'test-results/renewal-recertification'

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }),
  )
  await page.goto(`/?view=${view}`)
}

type Item = { workspaceId: string; workspaceName: string; workspaceTitle?: string; canCertify: boolean; state: string; certificationDue: string | null }

test.describe('workspace renewal & recertification', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  for (const [i, theme] of (['modern', 'classic'] as const).entries()) {
    test(`${theme}: escalate on the renewal page; a governance administrator completes it`, async ({ browser, request }) => {
      const items = ((await (await request.get(`${API}/api/v1/governance/certifications`, { headers: { 'x-polaris-user': OWNER } })).json()) as { items: Item[] }).items
      const mine = items.filter((r) => r.canCertify && r.state !== 'Remediation outstanding')
      test.skip(mine.length <= i, 'needs an owned workspace that is not escalated')
      const target = mine[i]
      const name = target.workspaceTitle || target.workspaceName

      // The owner: Certifications → Review & Renew → the renewal page, then escalate.
      const ownerPage = await (await browser.newContext()).newPage()
      await openAs(ownerPage, OWNER, theme, 'certifications')
      const cert = ownerPage.getByTestId('certifications-page')
      await cert.getByRole('tab', { name: /^All/ }).click()
      const row = cert.getByTestId('certification-row').filter({ hasText: name }).first()
      await row.getByTestId('certify').click()
      const renewal = ownerPage.getByTestId('workspace-renewal')
      await expect(renewal).toBeVisible()
      await expect(ownerPage.getByTestId('workspace-renew-submit')).toBeVisible()
      await ownerPage.getByTestId('workspace-escalate').click()
      await expect(ownerPage.getByTestId('workspace-escalate-submit')).toBeDisabled()
      await ownerPage.getByTestId('workspace-escalate-notes').fill('A guest sponsor has left; needs a security decision.')
      await ownerPage.getByTestId('workspace-escalate-submit').click()
      await expect(ownerPage.getByTestId('renewal-escalated')).toContainText('needs a security decision')
      await expect(ownerPage.getByTestId('renewal-escalated')).toContainText('isn’t certified')
      await expect(ownerPage.getByTestId('workspace-renew-submit')).toHaveCount(0)
      await expect(ownerPage.getByTestId('workspace-escalate')).toHaveCount(0)
      await ownerPage.screenshot({ path: `${SHOTS}/${theme}-escalated-owner.png`, fullPage: true })

      // Not certified: the due date is unchanged and the state is remediation outstanding.
      const after = ((await (await request.get(`${API}/api/v1/governance/certifications`, { headers: { 'x-polaris-user': OWNER } })).json()) as { items: Item[] }).items.find((r) => r.workspaceId === target.workspaceId)!
      expect(after.certificationDue).toBe(target.certificationDue)
      expect(after.state).toBe('Remediation outstanding')

      // The governance administrator: Review & Renew is now theirs; same page, same checks.
      const govPage = await (await browser.newContext()).newPage()
      await openAs(govPage, GOV, theme, 'certifications')
      const govCert = govPage.getByTestId('certifications-page')
      await govCert.getByRole('tab', { name: /^All/ }).click()
      await govCert.getByTestId('certification-row').filter({ hasText: name }).first().getByTestId('certify').click()
      await expect(govPage.getByTestId('renewal-escalated')).toContainText('Complete it below')
      await expect(govPage.getByTestId('workspace-remind-later')).toHaveCount(0)
      await expect(govPage.getByTestId('workspace-renew-submit')).toBeDisabled() // classification not yet confirmed
      await govPage.getByTestId('classification-confirm').check()
      await govPage.screenshot({ path: `${SHOTS}/${theme}-escalated-admin.png`, fullPage: true })
      await govPage.getByTestId('workspace-renew-submit').click()
      await expect(govPage.getByTestId('workspace-renewal-done')).toContainText('Renewed')
    })
  }
})
