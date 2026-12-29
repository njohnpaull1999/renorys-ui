import { expect, test, type Page } from '@playwright/test'

/**
 * A completed enrolment reads Completed everywhere (both themes). UAT, 27 December: NonRenSpaceTeams
 * was enrolled and managed, but My Requests and the request summary said "Approved" and "Being set up".
 * Approving an enrolment onboards the workspace in the same step, so the request is finished.
 *
 * This approves the demo site SiteFromAdminPanel, and the local e2e database keeps it managed: run it
 * after renspace-refinement (which expects the site registered only), on a freshly seeded database.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const AMARA = 'amara.okafor@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const SITE = { id: 'demo-site-admin-panel', name: 'SiteFromAdminPanel' }
const SHOTS = 'test-results/enrolment-request-status'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

async function as(page: Page, upn: string, theme: 'modern' | 'classic') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

test.describe.serial('A completed enrolment request', () => {
  let rid = ''

  test('is approved once, and the API lists it as Completed and closed', async ({ request }) => {
    // Reading her list first registers the demo site, as it does when she opens My Workspaces.
    expect((await request.get(`${API}/api/v1/me/workspaces?view=other-sites`, { headers: headers(AMARA) })).ok()).toBe(true)
    const asked = await request.post(`${API}/api/v1/me/workspaces/sites/${SITE.id}/enrolment`, {
      headers: headers(AMARA), data: { justification: 'Bring this site under governance (status check).' },
    })
    expect(asked.status(), await asked.text()).toBe(201)
    rid = ((await asked.json()) as { id: string }).id
    const approved = await request.post(`${API}/api/v1/inventory/enrolments/${rid}/approve`, {
      headers: headers(GOV),
      data: { division: 'IT', sensitivity: 'Internal', personalData: 'No', externalSharing: 'Disabled',
              primaryOwner: AMARA, secondaryOwner: TOM },
    })
    expect(approved.status(), await approved.text()).toBe(200)
    expect(await approved.json()).toMatchObject({ status: 'Approved', stage: 'Enrolled', governanceStatus: 'managed' })

    const mine = await request.get(`${API}/api/v1/me/requests`, { headers: headers(AMARA) })
    const item = ((await mine.json()) as { items: { id: string }[] }).items.find((i) => i.id === rid)
    expect(item).toMatchObject({ status: 'Completed', moduleStatus: 'Approved', open: false })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: My Requests and the request details say Completed, with nothing next`, async ({ page }) => {
      await as(page, AMARA, theme)
      await page.goto('/?view=my-requests')
      // Earlier requests for the site stay as history; this is the approved one.
      const rows = page.getByTestId('my-requests-page').getByTestId('my-request-row').filter({ hasText: SITE.name })
      const done = rows.filter({ hasText: 'Completed' })
      await expect(done).toHaveCount(1)
      await expect(rows.filter({ hasText: 'Being set up' })).toHaveCount(0)
      await expect(done.getByTestId('pending-action')).toHaveText('None: applied')
      await done.getByRole('button', { name: /Open/ }).click()
      const details = page.getByTestId('request-details')
      const summary = details.getByLabel('Request summary')
      await expect(summary).toContainText('Completed')
      await expect(summary).not.toContainText('Approved')
      await expect(summary).not.toContainText('Being set up')
      const card = details.getByTestId('enrolment-card')
      await expect(card).toContainText('Enrolled')
      await expect(card).toContainText('None: the workspace is managed.')
      await page.screenshot({ path: `${SHOTS}/${theme}-my-requests-details.png` })
    })

    test(`${theme}: All Requests says Completed`, async ({ page }) => {
      await as(page, GOV, theme)
      await page.goto('/?view=all-requests')
      await page.getByLabel('Search requests').fill(rid)
      const row = page.getByTestId('request-row').filter({ hasText: SITE.name })
      await expect(row).toHaveCount(1)
      await expect(row).toContainText('Completed')
      await expect(row).not.toContainText('Approved')
      await page.screenshot({ path: `${SHOTS}/${theme}-all-requests.png` })
    })
  }
})
