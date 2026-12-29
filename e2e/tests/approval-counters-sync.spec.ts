import { expect, test, type Page } from '@playwright/test'

/**
 * UAT, 22 Dec 2026 (LenovoProject): the Approvals list read 1 while the Approvals tab read 0 and My
 * Tasks 4. The list was read fresh; the badges were from before the request arrived, and neither opening
 * Approvals nor its Refresh read them again. A change made in another session (another person, or the
 * same person elsewhere) must show in the list and in every badge alike, without reloading the page.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
  await page.goto(`/?view=${view}`)
}

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]').first()
/** The number in a badge (the accessible name ends with it), 0 when there is none. */
async function badge(page: Page, locator: ReturnType<Page['locator']>) {
  const name = (await locator.textContent()) ?? ''
  const m = name.match(/(\d+)\s*$/)
  return m ? Number(m[1]) : 0
}
const myTasks = (page: Page) => sidebar(page).getByRole('button', { name: /^My Tasks(\s*\d+)?$/ })
const approvalsTab = (page: Page) => page.getByRole('tab', { name: /^Approvals(\s*\d+)?$/ })

async function serverCounts(page: Page, upn: string) {
  return (await (await page.request.get(`${API}/api/v1/me/counters`, { headers: headers(upn) })).json()) as Record<string, number>
}

async function submit(page: Page, requester: string, primary: string, secondary: string) {
  const made = await page.request.post(`${API}/api/v1/workspaces`, {
    headers: headers(requester),
    data: {
      workspaceType: 'SharePoint Site', name: `Counters ${Date.now()}`, divisionCode: 'IT', sensitivity: 'Internal',
      primaryOwner: primary, secondaryOwner: secondary, justification: 'Counter synchronisation check.',
      personalData: 'No', aiReady: false, fileArchiving: true,
    },
  })
  expect(made.ok(), await made.text()).toBeTruthy()
  const body = (await made.json()) as { id: string; status: string }
  expect(body.status).toBe('Awaiting Approval')
  return body.id
}

/** The list's "You can decide", the Approvals tab and the server's figure agree; My Tasks includes them. */
async function expectAgree(page: Page, expected: number) {
  await expect(page.getByTestId('approvals-can-decide')).toContainText(String(expected), { timeout: 30_000 })
  await expect.poll(() => badge(page, approvalsTab(page)), { timeout: 15_000 }).toBe(expected)
  const server = await serverCounts(page, JAMES)
  expect(server['m-approvals']).toBe(expected)
  await expect.poll(() => badge(page, myTasks(page)), { timeout: 15_000 }).toBe(server['m-tasks'])
}

test.describe.serial('Approval counters follow the list across sessions', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test.beforeAll(async ({ request }) => {
    const r = await request.get(`${API}/api/v1/governance/auto-approval`, { headers: headers('gov.admin@cloudaventa.onmicrosoft.com') })
    if (r.ok()) expect(((await r.json()) as { enabled: boolean }).enabled, 'automatic approval must be off').toBe(false)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: submission elsewhere, Refresh, the same person elsewhere, and rejection`, async ({ page }) => {
      test.setTimeout(180_000)
      await openAs(page, JAMES, theme, 'approvals')
      await expect(page.getByTestId('approvals-can-decide')).toBeVisible({ timeout: 60_000 })
      const start = (await serverCounts(page, JAMES))['m-approvals']
      await expectAgree(page, start)

      // Another person names James as Primary, in their own session; James presses Refresh.
      const other = await submit(page, ELEANOR, JAMES, ELEANOR)
      await page.getByRole('button', { name: /^Refresh/ }).first().click()
      await expectAgree(page, start + 1)

      // James, as requester and Primary, submits in another session; he opens My Requests and then Approvals.
      const own = await submit(page, JAMES, JAMES, ELEANOR)
      await page.getByRole('tab', { name: /^My Requests/ }).click()
      await approvalsTab(page).click()
      await expectAgree(page, start + 2)

      // Rejected elsewhere: both leave the list and every badge.
      for (const id of [other, own]) {
        const r = await page.request.post(`${API}/api/v1/requests/${id}/reject`, {
          headers: headers(JAMES),
          data: { comment: 'Counter synchronisation check finished.' },
        })
        expect(r.ok(), await r.text()).toBeTruthy()
      }
      await page.getByRole('button', { name: /^Refresh/ }).first().click()
      await expectAgree(page, start)
    })
  }
})
