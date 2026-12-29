import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Administration → All Requests (both themes): every request in the services an administrator oversees,
 * read only, with search, filters, export and the full record of one request. A normal user isn't offered
 * it and the API refuses it. A guest creation request is in My Requests from the moment it is submitted,
 * and on Guest Users under "Your guest requests"; one approved without its invitation stays open with
 * the reason.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const PRIYA = 'priya.nair@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const SHOTS = 'test-results/all-requests'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

async function as(page: Page, upn: string, theme: 'modern' | 'classic' = 'modern') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

async function submitGuestRequest(request: APIRequestContext): Promise<string> {
  const email = `e2e.allreq.${Date.now()}@partner-example.com`
  const r = await request.post(`${API}/api/v1/guest-requests`, {
    headers: headers(ELEANOR),
    data: {
      justification: 'All Requests end-to-end check of a guest creation request.',
      guests: [{ key: '0', firstName: 'Ada', lastName: 'Allreq', email, organisation: 'Partner Example',
                 primarySponsor: JAMES, secondarySponsor: PRIYA }],
    },
  })
  expect(r.status(), await r.text()).toBe(201)
  return ((await r.json()) as { id: string }).id
}

test.describe.serial('All Requests and guest request visibility', () => {
  let rid = ''

  test('a submitted guest request is in My Requests at once and on Guest Users', async ({ page, request }) => {
    rid = await submitGuestRequest(request)
    const mine = await request.get(`${API}/api/v1/me/requests`, { headers: headers(ELEANOR) })
    const row = ((await mine.json()) as { items: { id: string; status: string; open: boolean }[] }).items.find((i) => i.id === rid)
    expect(row).toMatchObject({ status: 'Awaiting Approval', open: true })

    await as(page, ELEANOR)
    await page.goto('/?view=guest-users')
    const section = page.getByTestId('my-guest-requests')
    await expect(section).toBeVisible()
    await expect(section.getByTestId('my-guest-request-row').filter({ hasText: rid })).toContainText('Awaiting Approval')
    await page.screenshot({ path: `${SHOTS}/guest-users-own-requests.png`, fullPage: true })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: an administrator finds, filters, opens and exports requests`, async ({ page }) => {
      await as(page, GOV, theme)
      await page.goto('/?view=all-requests')
      await expect(page.getByTestId('all-requests-page')).toBeVisible()
      await expect(page.getByTestId('requests-figures')).toBeVisible()
      await page.getByLabel('Search requests').fill(rid)
      const row = page.getByTestId('request-row').filter({ hasText: rid })
      await expect(row).toHaveCount(1)
      await expect(row).toContainText('Guest creation and invitation')
      await expect(row).toContainText('Awaiting Approval')
      await row.getByTestId('request-open').click()
      const detail = page.getByTestId('request-detail')
      await expect(detail).toContainText('Sponsor approval')
      await expect(detail.getByTestId('request-audit')).toContainText('requested new guest accounts')
      await page.screenshot({ path: `${SHOTS}/all-requests-detail-${theme}.png`, fullPage: true })
      await page.keyboard.press('Escape')
      const download = page.waitForEvent('download')
      await page.getByTestId('export-requests').click()
      expect((await download).suggestedFilename()).toBe('renorys-requests.csv')
    })
  }

  test('the administration sidebar offers All Requests to administrators only', async ({ page, request }) => {
    await as(page, GOV, 'classic')
    const loaded = page.waitForResponse((r) => r.url().includes('/api/v1/me/entitlements'))
    await page.goto('/?view=administration')
    await loaded
    const nav = page.locator('[data-sidebar="content"]')
    await expect(nav.locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]').filter({ hasText: /^All Requests$/ })).toHaveCount(1)
    expect((await request.get(`${API}/api/v1/administration/requests`, { headers: headers(TOM) })).status()).toBe(403)
    const page2 = await page.context().newPage()
    await as(page2, TOM, 'classic')
    const loaded2 = page2.waitForResponse((r) => r.url().includes('/api/v1/me/entitlements'))
    await page2.goto('/?view=all-requests')
    await loaded2
    await expect(page2.getByTestId('entitlement-notice')).toContainText('For administrators only')
    await expect(page2.locator('[data-sidebar="content"]').getByText('All Requests', { exact: true })).toHaveCount(0)
  })

  test('approved without its invitation, the request stays open with the reason', async ({ request }) => {
    const view = await request.get(`${API}/api/v1/guest-requests/${rid}`, { headers: headers(JAMES) })
    expect(((await view.json()) as { canDecide: boolean }).canDecide).toBe(true)
    const ok = await request.post(`${API}/api/v1/guest-requests/${rid}/approve`, {
      headers: headers(JAMES), data: { comment: 'Approved for the All Requests end-to-end check.', exclude: [] },
    })
    expect(ok.status(), await ok.text()).toBe(200)
    expect(((await ok.json()) as { status: string }).status).toBe('Awaiting Approval') // both sponsors approve
    const second = await request.post(`${API}/api/v1/guest-requests/${rid}/approve`, {
      headers: headers(PRIYA), data: { comment: 'Second sponsor accepts the sponsorship.', exclude: [] },
    })
    expect(second.status(), await second.text()).toBe(200)
    const mine = await request.get(`${API}/api/v1/me/requests`, { headers: headers(ELEANOR) })
    const row = ((await mine.json()) as { items: { id: string; open: boolean; detail: string }[] }).items.find((i) => i.id === rid)
    expect(row?.open).toBe(true)
    expect(row?.detail).toContain('Invitation not sent')
    const all = await request.get(`${API}/api/v1/administration/requests?q=${rid}`, { headers: headers(GOV) })
    const item = ((await all.json()) as { items: { status: string; reason: string | null; stage: string | null }[] }).items[0]
    expect(item.status).toBe('Completed with exceptions')
    expect(item.reason).toContain('Invitations are switched off')
    expect(item.stage).toBeNull()
  })
})
