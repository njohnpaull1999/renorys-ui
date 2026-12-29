import { expect, test, type Page } from '@playwright/test'

/**
 * Guest invitations when the email doesn't arrive (UAT, 20 Dec):
 *
 * - "Copy invitation link" (Microsoft Graph inviteRedeemUrl) for a guest whose account exists and
 *   hasn't accepted: sponsors and administrators only, never stored, audited.
 * - "Delete record" only for a guest never created in Entra ID; the history goes to the audit log.
 *
 * The rules themselves are covered by the API tests (test_guest_lifecycle.py); these check the
 * screen offers each action only where it applies. Local demo identities only.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

interface Guest { id: string; displayName: string; email: string; userId: string | null; invitation: string | null }

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
  await page.goto('/?view=guest-users')
}

test.describe('Guest invitation link and record deletion', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  for (const theme of ['modern', 'classic'] as const) {
    test(`each guest offers only the actions that apply (${theme})`, async ({ page, request }) => {
      const all: Guest[] = (await (await request.get(`${API}/api/v1/guests?scope=all`, { headers: headers(GOV) })).json()).items
      const neverCreated = all.find((g) => !g.userId)
      const pending = all.find((g) => g.userId && g.invitation === 'PendingAcceptance')
      test.skip(!neverCreated && !pending, 'no guest of either kind in this database')
      await openAs(page, GOV, theme)
      const p = page.getByTestId('guest-users-page')
      await expect(p).toBeVisible()
      await p.getByRole('tab', { name: /All guests/ }).click()

      for (const g of [neverCreated, pending]) {
        if (!g) continue
        await p.getByRole('searchbox', { name: 'Find a guest' }).or(p.getByLabel('Find a guest')).first().fill(g.email)
        await p.getByTestId('guest-user-row').filter({ hasText: g.email }).getByRole('button', { name: g.displayName }).click()
        const d = page.getByTestId('guest-details')
        await expect(d).toBeVisible()
        if (g === neverCreated) {
          await expect(d.getByTestId('guest-delete-record')).toBeVisible()
          await expect(d.getByTestId('guest-copy-link')).toHaveCount(0)
          await d.getByTestId('guest-delete-record').click()
          await expect(d.getByTestId('guest-enable-form')).toContainText('never created in Entra ID')
          await d.getByRole('button', { name: 'Cancel' }).click()       // never deleted here
        } else {
          await expect(d.getByTestId('guest-copy-link')).toBeVisible()
          await expect(d.getByTestId('guest-delete-record')).toHaveCount(0)
        }
        await page.screenshot({ path: `test-results/guest-invitation-link/${theme}-${g === neverCreated ? 'never-created' : 'pending'}.png` })
        await page.keyboard.press('Escape')
        await expect(d).toHaveCount(0)
      }
    })
  }
})
