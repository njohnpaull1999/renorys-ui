import { expect, test, type Page } from '@playwright/test'

/**
 * RenSpace V1 targeted refinement, through the real UI in both themes: the
 * four-tab My Workspaces, the four-entry navigation, My Tasks and its tabs,
 * how a person reaches a workspace (and Teams against SharePoint-only access),
 * the three "last checked" times, and the enrolment request from the owner who
 * asks to the approver who decides.
 *
 * The enrolment test raises a request for a demo site and rejects it again, so
 * the site is left as it was found: Registered only, with no request waiting.
 * Approval into Managed is covered by the API tests, where the store is reset.
 */

const API_URL = process.env.API_URL ?? 'http://localhost:8000'
const AMARA = 'amara.okafor@cloudaventa.onmicrosoft.com' // owns a Team and a registered-only site
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com' // owner, approver and reviewer
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com' // administrator
const SHOTS = 'test-results/renspace-refinement'
const SITE = { id: 'demo-site-admin-panel', name: 'SiteFromAdminPanel' }

const NAV = ['My Workspaces', 'Create Workspace', 'Find & Request Access', 'My Tasks']

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view = '') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.unroute('**/api/v1/**')
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }))
  await page.goto(view ? `/?view=${view}` : '/')
}

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]').first()
const navItem = (page: Page, name: string) =>
  sidebar(page).getByRole('button', { name: new RegExp('^' + name + '(\\s*\\d+)?$') })
const panel = (page: Page) => page.getByTestId('my-workspaces-panel')
const tab = (page: Page, label: string) => panel(page).getByRole('tab', { name: new RegExp(`^${label}`) })
const row = (page: Page, name: string) => panel(page).getByTestId('my-workspace-row').filter({ hasText: name })

interface Enrolment { id: string; siteId: string; status: string }

async function pendingEnrolments(page: Page): Promise<Enrolment[]> {
  const r = await page.request.get(`${API_URL}/api/v1/inventory/enrolments`, { headers: { 'x-polaris-user': GOV } })
  const body = (await r.json()) as Enrolment[] | { items: Enrolment[] }
  const items = Array.isArray(body) ? body : body.items
  return items.filter((e) => e.siteId === SITE.id && e.status === 'Pending')
}

/** Leave the demo site with no request waiting, whatever a test did. */
async function clearEnrolments(page: Page) {
  for (const e of await pendingEnrolments(page)) {
    await page.request.post(`${API_URL}/api/v1/inventory/enrolments/${e.id}/reject`, {
      headers: { 'x-polaris-user': GOV },
      data: { comment: 'Browser test clean-up' },
    })
  }
}

for (const theme of ['modern', 'classic'] as const) {
  test.describe(`RenSpace refinement (${theme})`, () => {
    test.skip(!!process.env.PRODUCTION, 'local demo identities only')
    test.setTimeout(180_000)

    test('four tabs, four navigation entries, and how each workspace is reached', async ({ page }) => {
      await openAs(page, AMARA, theme, 'my-workspaces')
      await expect(panel(page).getByRole('tab')).toHaveText([/^All Workspaces/, /^Owned by Me/, /^Shared with Me/, /^Favourites/])
      for (const name of NAV) await expect(navItem(page, name)).toBeVisible()
      for (const name of ['My Requests', 'Approvals']) await expect(navItem(page, name)).toHaveCount(0)
      await expect(panel(page).getByTestId('my-workspace-row').first()).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-my-workspaces-four-tabs.png` })
      await sidebar(page).screenshot({ path: `${SHOTS}/${theme}-navigation.png` })

      // The three times a person can ask about, each named for what it is.
      await page.getByTestId('workspaces-times').hover()
      await expect(page.getByTestId('time-refreshed')).toBeVisible()
      await expect(page.getByTestId('time-synchronised')).toBeVisible()
      await expect(page.getByTestId('time-membership')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-last-checked-times.png` })
      await page.mouse.move(0, 0)

      // Shared with Me: reached through a security group, named on the row.
      await tab(page, 'Shared with Me').click()
      await expect(row(page, 'HR Policies Hub').getByTestId('access-via')).toContainText('IT-UniquePermission-DemoGroup')
      await expect(row(page, 'HR Policies Hub').getByTestId('workspace-action')).toHaveText(/View/)
      await page.screenshot({ path: `${SHOTS}/${theme}-shared-with-me-access-via.png` })

      // Its details say which group, and that it is the site only: no Teams button.
      await row(page, 'HR Policies Hub').getByRole('button', { name: /HR Policies Hub/ }).click()
      const detail = page.getByTestId('inventory-site-detail')
      await expect(detail.getByRole('heading', { name: 'HR Policies Hub' })).toBeVisible()
      const paths = detail.getByTestId('access-paths')
      await expect(paths.getByTestId('access-path').first()).toContainText('IT-UniquePermission-DemoGroup')
      await expect(detail.getByTestId('open-sharepoint')).toBeVisible()
      await expect(detail.getByTestId('open-teams')).toHaveCount(0)
      await paths.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SHOTS}/${theme}-access-source-details.png` })

      // A Team she owns: each way in is listed once, and Teams is offered.
      // The list folds beside the details on a narrow window: bring it back if it has.
      const expand = page.getByTestId('workspace-list-expand')
      if (await expand.isVisible()) await expand.click()
      await page.getByTestId('manage-source').click()
      await page.getByRole('menuitemradio', { name: /Owned by Me/ }).click()
      await page.getByRole('textbox', { name: 'Search workspaces' }).fill('Project Orion Working')
      await page.getByTestId('inventory-rows').getByRole('button', { name: /Project Orion Working Group/ }).first().click()
      await expect(detail.getByRole('heading', { name: 'Project Orion Working Group' })).toBeVisible()
      await expect(detail.getByTestId('open-teams')).toBeVisible()
      // Owner through the Microsoft 365 group, and member through a nested security group.
      await expect(detail.getByTestId('access-path')).toHaveCount(2)
      const labels = (await detail.getByTestId('access-path').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
      expect(labels.length).toBeGreaterThan(0)
      expect(new Set(labels).size, JSON.stringify(labels)).toBe(labels.length)
      await page.screenshot({ path: `${SHOTS}/${theme}-team-access-details.png` })
    })

    test('the Registered only filter is what the Manage My Other Sites tab was', async ({ page }) => {
      await openAs(page, AMARA, theme, 'my-workspaces')
      await tab(page, 'Owned by Me').click()
      await page.getByTestId('my-workspaces-filter').click()
      await page.getByTestId('filter-governance-not-managed').click()
      await page.keyboard.press('Escape')
      await expect(row(page, SITE.name).locator('[data-governance]')).toHaveText('Registered only')
      await expect(panel(page).locator('[data-governance="managed"]')).toHaveCount(0)
      // An owner reviews a registered-only site; managing it starts with enrolment.
      await expect(row(page, SITE.name).getByTestId('workspace-action')).toHaveText(/Review/)
      await page.screenshot({ path: `${SHOTS}/${theme}-owned-registered-only.png` })
    })

    test('Find & Request Access recognises access the person already has', async ({ page }) => {
      await openAs(page, AMARA, theme, 'find-access')
      await page.getByTestId('access-search').fill('fin')
      await page.getByTestId('access-results').getByRole('option', { name: /Finance Legacy 2015/ }).click()
      const held = page.getByTestId('existing-access')
      await expect(held).toContainText('Member — Direct')
      await expect(held.getByTestId('existing-access-sharepoint')).toHaveAttribute('href', /^https:\/\//)
      // A member doesn't manage it, and a SharePoint site has no Teams button.
      await expect(held.getByTestId('existing-access-manage')).toHaveCount(0)
      await expect(held.getByTestId('open-teams')).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/${theme}-find-access-existing-access.png` })

      // A Team she owns: she is in the Team, so Teams is offered beside SharePoint.
      await page.getByTestId('access-search').fill('orion')
      await page.getByTestId('access-results').getByRole('option', { name: /Project Orion Working Group/ })
        .filter({ hasNotText: 'Legal' }).first().click()
      await expect(held).toContainText('You are in the Team.')
      await expect(held.getByTestId('open-teams')).toBeVisible()
      await expect(held.getByTestId('existing-access-manage')).toBeVisible()
    })

    test('My Tasks holds My Requests, Approvals and Access Reviews', async ({ page }) => {
      await openAs(page, ELEANOR, theme)
      await navItem(page, 'My Tasks').click()
      const tasks = page.getByTestId('my-tasks-page')
      await expect(tasks.getByRole('heading', { level: 1, name: 'My Tasks' })).toBeVisible()
      // One heading for the page: the pages inside it don't repeat their own.
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      const tabs = tasks.getByRole('tablist', { name: 'My tasks' }).getByRole('tab')
      await expect(tabs).toHaveText([/^My Requests/, /^Approvals/, /^Access Reviews/])
      await expect(page.getByTestId('my-requests-page')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-my-tasks-my-requests.png` })

      await tabs.filter({ hasText: /^Approvals/ }).click()
      await expect(tasks.getByTestId('enrolment-approvals')).toBeAttached()
      await page.screenshot({ path: `${SHOTS}/${theme}-my-tasks-approvals.png` })

      await tabs.filter({ hasText: /^Access Reviews/ }).click()
      await expect(tasks.getByRole('columnheader', { name: 'Review due' })).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-my-tasks-access-reviews.png` })
    })

    test('an enrolment request reaches an approver, who is not the person who asked', async ({ page }) => {
      await clearEnrolments(page)
      try {
        const asked = await page.request.post(`${API_URL}/api/v1/me/workspaces/sites/${SITE.id}/enrolment`, {
          headers: { 'x-polaris-user': AMARA },
          data: { justification: 'Bring this site under governance (browser test).' },
        })
        expect(asked.status(), await asked.text()).toBe(201)

        // The owner who asked: it is in her list as pending, and My Tasks says where it stands.
        await openAs(page, AMARA, theme, 'my-workspaces')
        await tab(page, 'Owned by Me').click()
        await expect(row(page, SITE.name).locator('[data-governance]')).toHaveText('Enrolment pending')
        await expect(row(page, SITE.name).getByTestId('workspace-action')).toHaveText(/View request/)
        await page.goto('/?view=my-requests')
        // Her earlier requests for the site stay in the list as history; this is the open one, listed
        // once, and opening it shows the request with where it stands.
        const listed = page.getByTestId('my-requests-page').getByTestId('my-request-row')
          .filter({ hasText: SITE.name }).filter({ hasText: 'Awaiting Approval' })
        await expect(listed).toHaveCount(1)
        await listed.getByRole('button', { name: /Open/ }).click()
        const mine = page.getByTestId('request-details').getByTestId('enrolment-card')
        await expect(mine).toBeVisible()
        await expect(mine).toContainText('Awaiting decision')
        // She can't decide her own request.
        await expect(mine.getByTestId('enrolment-approve')).toHaveCount(0)
        await page.screenshot({ path: `${SHOTS}/${theme}-enrolment-requester.png` })

        // An authorised approver finds it under My Tasks > Approvals.
        await openAs(page, GOV, theme, 'approvals')
        const card = page.getByTestId('enrolment-approvals').getByTestId('enrolment-card')
          .filter({ hasText: SITE.name }).filter({ hasText: 'Awaiting decision' })
        await expect(card).toBeVisible()
        await expect(card).toContainText(AMARA.split('@')[0])
        await page.screenshot({ path: `${SHOTS}/${theme}-enrolment-approver.png` })

        // Approving asks for what governance needs first; nothing is applied until it is confirmed.
        await card.getByTestId('enrolment-approve').click()
        const dialog = page.getByTestId('enrolment-approve-dialog')
        await expect(dialog).toContainText(`Approve enrolment of ${SITE.name}`)
        // Both Business Owners are named by the approver: nobody is pre-selected (addendum D, R4).
        const primary = dialog.getByLabel('Primary Business Owner')
        const secondary = dialog.getByLabel('Secondary Business Owner')
        await expect(primary).toHaveValue('')
        await expect(secondary).toHaveValue('')
        await expect(dialog.getByTestId('enrolment-approve-confirm')).toBeDisabled()
        await primary.selectOption(AMARA)
        await secondary.selectOption(AMARA)
        await expect(dialog).toContainText('Choose two different people.')
        await expect(dialog.getByTestId('enrolment-approve-confirm')).toBeDisabled()
        await page.screenshot({ path: `${SHOTS}/${theme}-enrolment-approve-dialog.png` })
        await page.keyboard.press('Escape')
        await expect(dialog).toHaveCount(0)

        // Rejected with a reason: the site stays Registered only and the request is closed.
        await card.getByTestId('enrolment-reject').click()
        await page.getByTestId('enrolment-message-dialog').getByRole('textbox').fill('Not this quarter (browser test).')
        await page.getByTestId('enrolment-message-confirm').click()
        await expect(card).toHaveCount(0)
        expect(await pendingEnrolments(page)).toHaveLength(0)

        await openAs(page, AMARA, theme, 'my-workspaces')
        await tab(page, 'Owned by Me').click()
        await expect(row(page, SITE.name).locator('[data-governance]')).toHaveText('Registered only')
      } finally {
        await clearEnrolments(page)
      }
    })
  })
}
