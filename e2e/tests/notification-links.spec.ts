import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Notifications lead somewhere (product owner's gaps 1 to 5, 21 Dec 2026), through the real UI:
 *
 * - someone who owns no workspace, nominated as a guest's sponsor, has the Approvals tab, and the
 *   bell opens their request on it;
 * - the Secondary Business Owner is notified again when the Primary approves, in the bell;
 * - a created workspace is announced with its address and opens from the bell;
 * - a link to a request that is no longer waiting says so.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com'
const AMARA = 'amara.okafor@cloudaventa.onmicrosoft.com' // owns no workspace
const SHOTS = 'test-results/notification-links'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

interface Note { title: string; body: string; kind: string; link: string }

async function as(page: Page, upn: string, theme: 'modern' | 'classic' = 'modern') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

async function post<T>(request: APIRequestContext, upn: string, path: string, data: unknown = {}): Promise<T> {
  const r = await request.post(`${API}/api/v1${path}`, { headers: headers(upn), data })
  expect(r.ok(), `${path}: ${r.status()} ${await r.text()}`).toBeTruthy()
  return (await r.json()) as T
}

async function get<T>(request: APIRequestContext, upn: string, path: string): Promise<T> {
  const r = await request.get(`${API}/api/v1${path}`, { headers: headers(upn) })
  expect(r.ok(), `${path}: ${r.status()}`).toBeTruthy()
  return (await r.json()) as T
}

const notes = async (request: APIRequestContext, upn: string) =>
  (await get<{ items: Note[] }>(request, upn, '/notifications?limit=50')).items

async function workspaceRequest(request: APIRequestContext, name: string): Promise<string> {
  const r = await post<{ id: string }>(request, ELEANOR, '/workspaces', {
    workspaceType: 'GADD Deal Site', name, divisionCode: 'GA', sensitivity: 'Confidential', primaryOwner: ELEANOR,
    secondaryOwner: JAMES, dealCode: 'GADD-2026-0142', justification: 'Notification links check.', personalData: 'No',
    aiReady: false, fileArchiving: true,
  })
  return r.id
}

test.describe('Notification links', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test('a nominated sponsor who owns no workspace opens their approval from the bell', async ({ page, request }) => {
    const email = `e2e.links.${Date.now()}@partner-example.com`
    const req = await post<{ id: string }>(request, ELEANOR, '/guest-requests', {
      justification: 'Notification links end-to-end check.',
      guests: [{ key: '0', firstName: 'Lin', lastName: 'Keys', email, organisation: 'Partner Example', primarySponsor: ELEANOR, secondarySponsor: JAMES }],
    })
    await post(request, ELEANOR, `/guest-requests/${req.id}/approve`)
    await post(request, JAMES, `/guest-requests/${req.id}/approve`)
    const list = await get<{ items: { id: string; email: string }[] }>(request, GOV, `/guests?scope=all&q=${encodeURIComponent(email)}`)
    const guest = list.items.find((g) => g.email === email)!
    const { sponsorChange } = await post<{ sponsorChange: { id: string } }>(request, JAMES, `/guests/${guest.id}/sponsors`, {
      primary: AMARA, secondary: PRIYA, reason: 'James is leaving the engagement.',
    })

    await as(page, AMARA)
    // From the navigation, without any link: the tab is there.
    await page.goto('/?view=my-tasks')
    await expect(page.getByRole('tab', { name: /Approvals/ }).or(page.getByRole('button', { name: /^Approvals/ })).first()).toBeVisible()
    await page.getByTestId('notification-bell').click()
    await page.getByTestId('notification-list').getByText('You are nominated as a sponsor of').first().click()
    await page.waitForURL(`**/?view=approvals&item=${sponsorChange.id}`)
    const entry = page.locator(`[data-item="${sponsorChange.id}"]`)
    await expect(entry).toHaveAttribute('data-linked', 'true')
    await expect(entry).toBeInViewport()
    await page.screenshot({ path: `${SHOTS}/sponsor-approval.png` })
    await entry.getByTestId('sponsor-change-approve').click()
    await expect
      .poll(async () => (await get<{ waitingOn: string[] }>(request, JAMES, `/guest-sponsor-changes/${sponsorChange.id}`)).waitingOn)
      .toEqual([PRIYA])

    // The same link afterwards: nothing waits for them, and it says so.
    await page.goto(`/?view=approvals&item=${sponsorChange.id}`)
    await expect(page.getByTestId('linked-item-missing')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/no-longer-waiting.png` })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`the Secondary is asked when the Primary approves, and the created workspace opens (${theme})`, async ({ page, request }) => {
      test.setTimeout(240_000) // two people and five page loads
      const name = `Links ${theme} ${Date.now()}`
      const id = await workspaceRequest(request, name)
      await post(request, ELEANOR, `/requests/${id}/approve`)
      const asked = (await notes(request, JAMES)).filter((n) => n.link.endsWith(id))
      // Sequential: nothing reaches the Secondary before the Primary approves; then one request to decide.
      expect(asked.map((n) => n.title)).toEqual(['Workspace request awaiting your approval'])

      await as(page, JAMES, theme)
      await page.goto(asked[0].link)
      const entry = page.locator(`[data-item="${id}"]`)
      await expect(entry).toHaveAttribute('data-linked', 'true')
      await entry.getByTestId('approval-approve').click()
      await expect
        .poll(async () => (await get<{ status: string }>(request, ELEANOR, `/requests/${id}`)).status, { timeout: 30_000 })
        .toBe('Completed')
      await expect
        .poll(async () => (await notes(request, JAMES)).some((n) => n.kind === 'request_completed' && n.title.includes(name.replace(/\s/g, '')) || (n.kind === 'request_completed' && n.title.includes(name))))
        .toBe(true)
      const created = (await notes(request, JAMES)).find((n) => n.kind === 'request_completed')!
      expect(created.body).toMatch(/https:\/\/\S+/)

      await page.goto('/?view=home')
      await page.getByTestId('notification-bell').click()
      await page.getByTestId('notification-list').getByText(created.title).first().click()
      const display = created.title.replace(' has been created', '')
      await expect(page.getByRole('heading', { name: display }).first()).toBeVisible()
      // The email's button is the same address, opened cold.
      await page.goto(created.link)
      await expect(page.getByRole('heading', { name: display }).first()).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/created-${theme}.png` })

      // The requester's link opens the request itself.
      const mine = (await notes(request, ELEANOR)).find((n) => n.kind === 'request_approved' && n.link.endsWith(id))!
      await as(page, ELEANOR, theme)
      await page.goto(mine.link)
      await expect(page.getByTestId('request-details')).toContainText(display)
    })
  }

  test('a guest renewal link opens that guest’s renewal', async ({ page, request }) => {
    const { items } = await get<{ items: { id: string; displayName: string }[] }>(request, ELEANOR, '/guests?scope=mine')
    test.skip(items.length === 0, 'no guest sponsored by this person')
    await as(page, ELEANOR)
    await page.goto(`/?view=guest-renewal&item=${items[0].id}`)
    await expect(page.getByText(items[0].displayName).first()).toBeVisible()
    await page.goto(`/?view=guest-users&item=${items[0].id}`)
    await expect(page.getByRole('dialog')).toContainText(items[0].displayName)
  })
})
