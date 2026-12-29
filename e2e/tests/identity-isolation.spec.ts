import { expect, test, type Page } from '@playwright/test'

/**
 * Identity isolation (UAT, 24 Dec): a window never acts as anyone but the person it belongs to.
 * The service refuses a request whose sign-in is not the window's own (409 identity_mismatch), and
 * the window then stops sending requests and says so in place, keeping its page.
 *
 * In the E2E build (no MSAL) a window's sign-in is the `X-Polaris-User` header; here another
 * person's sign-in is put in place of the window's own, as when another window signs in as someone
 * else in a shared browser session.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'

async function windowOf(page: Page, theme: 'modern' | 'classic', session: string, signedIn: () => string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) =>
    route.continue({
      headers: { ...route.request().headers(), 'x-polaris-user': signedIn(), 'x-renorys-session': session },
    }),
  )
}

test.describe('Identity isolation', () => {
  test('the service refuses a request signed in as someone other than the window', async ({ request }) => {
    const other = await request.get(`${API}/api/v1/me`, { headers: { 'x-polaris-user': JAMES, 'x-renorys-session': ELEANOR } })
    expect(other.status()).toBe(409)
    expect(((await other.json()) as { detail: { code: string } }).detail.code).toBe('identity_mismatch')
    const same = await request.get(`${API}/api/v1/me`, { headers: { 'x-polaris-user': ELEANOR, 'x-renorys-session': ELEANOR } })
    expect(same.ok()).toBeTruthy()
    // A change is refused just the same, before anything is done.
    const change = await request.post(`${API}/api/v1/workspaces/ws-none/file-archive/jobs`, {
      headers: { 'x-polaris-user': JAMES, 'x-renorys-session': ELEANOR },
      data: { kind: 'selection', driveId: 'd', selection: [{ itemId: 'i' }] },
    })
    expect(change.status()).toBe(409)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: when another sign-in takes over, the window stops and says so, keeping its page`, async ({ page }) => {
      test.setTimeout(120_000)
      let signedIn = ELEANOR
      await windowOf(page, theme, ELEANOR, () => signedIn)
      await page.clock.install()
      await page.goto('/?view=archive-restore')
      await expect(page.getByTestId('m365-archive-card')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('identity-interruption')).toHaveCount(0)

      // Another window signs in as James: this window's next request carries his sign-in.
      signedIn = JAMES
      // The bell's minute poll is the next request, as in the UAT report: nobody clicked anything.
      const refused = page.waitForResponse((r) => r.url().includes('/api/v1/') && r.status() === 409)
      await page.clock.fastForward('01:05')
      await refused
      const notice = page.getByTestId('identity-interruption')
      await expect(notice).toBeVisible({ timeout: 30_000 })
      await expect(notice).toHaveAttribute('data-reason', 'refused')
      await expect(notice).toContainText('nothing was done')

      // Nothing more is sent, and the page underneath is still there.
      let sent = 0
      page.on('request', (r) => {
        if (r.url().includes('/api/v1/')) sent += 1
      })
      await page.clock.fastForward('02:05') // two more polls would have run
      await page.waitForTimeout(2_000)
      expect(sent).toBe(0)
      await expect(page.getByRole('heading', { name: 'Archive & Restore' }).first()).toBeAttached()
    })
  }
})
