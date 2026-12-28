import { expect, test, type Page } from '@playwright/test'

/**
 * Workspaces (formerly shown as RenSpace): the customer-facing workspace governance service, in both
 * themes. The navigation in the staging order the product owner chose (Workspaces V1 final
 * refinements, section 3), the landing page and its cards, the responsibilities that decide who is
 * offered the governance entries and the Approvals and Access Reviews tabs of My Tasks, deep links,
 * and the colour scope that keeps the service's palette off Administration. Read-only.
 */

const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com' // owns workspaces
const NOBODY = 'renspace.e2e.nobody@cloudaventa.onmicrosoft.com' // owns nothing, requested nothing
const SHOTS = 'test-results/renspace'

// Everyone with the service.
const EVERYDAY = ['My Workspaces', 'Create Workspace', 'Find & Request Access', 'My Tasks']
// An owner who reviews access (Eleanor): the agreed order, Manage Workspaces after Create Workspace and
// the SharePoint & Teams Governance pages after My Tasks.
// The governance overview pages and Taxonomy are for administrators; an owner meets their reviews,
// recertifications, guest renewals and owner replacements in My Tasks.
const ORDER = ['My Workspaces', 'Create Workspace', 'Manage Workspaces', 'Find & Request Access', 'My Tasks', 'Guest Users']
const ADMIN_ONLY = ['Access Reviews', 'Certifications', 'Policy Violations', 'Taxonomy', 'Guest Access']
// What My Tasks took in: no longer entries of their own.
const FOLDED = ['My Requests', 'Approvals']

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view = '') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': upn } }))
  await page.goto(view ? `/?view=${view}` : '/')
}

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]').first()
// A badge count is part of the button's accessible name ("Access Reviews 1").
const navItem = (page: Page, name: string) =>
  sidebar(page).getByRole('button', { name: new RegExp('^' + name + '(\\s*\\d+)?$') })

for (const theme of ['modern', 'classic'] as const) {
  test.describe(`RenSpace (${theme})`, () => {
    test.skip(!!process.env.PRODUCTION, 'local demo identities only')

    test('the navigation group is Workspaces, in the agreed order, and opens the landing page', async ({ page }) => {
      await openAs(page, ELEANOR, theme)
      const group = page.getByTestId('nav-group-workspaces')
      await expect(group).toHaveText(/^\s*Workspaces\s*$/)
      await expect(sidebar(page)).not.toContainText('RenSpace')
      // The old customer-facing names are gone from the navigation.
      await expect(sidebar(page).getByText('My Requests & Approvals')).toHaveCount(0)

      await group.click()
      await expect(page.getByTestId('renspace-landing')).toBeVisible()
      await expect(group).toHaveAttribute('aria-current', 'page')
      // No "Home" entry under RenSpace: the group itself is the landing page.
      for (const name of ORDER) await expect(navItem(page, name)).toBeVisible()
      for (const name of FOLDED) await expect(navItem(page, name)).toHaveCount(0)
      const labels = await sidebar(page).getByRole('button').allInnerTexts()
      const positions = ORDER.map((name) => labels.findIndex((l) => l.replace(/\s*\d+$/, '').trim() === name))
      expect(positions.every((p) => p >= 0), JSON.stringify(labels)).toBe(true)
      expect([...positions].sort((a, b) => a - b)).toEqual(positions)
      // SharePoint & Teams Governance straight after Workspaces' own entries, then Operations.
      const text = await sidebar(page).innerText()
      const at = (s: string) => text.indexOf(s)
      expect(at('SharePoint & Teams Governance')).toBeGreaterThan(at('My Tasks'))
      expect(at('SharePoint & Teams Governance')).toBeLessThan(at('Guest Users'))
      if (at('Operations') >= 0) expect(at('Operations')).toBeGreaterThan(at('Guest Users'))
      for (const name of ADMIN_ONLY) await expect(navItem(page, name)).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/${theme}-navigation.png` })
    })

    test('the landing page carries the brand, the person’s own figures, and cards that open the right page', async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'renspace')
      const hero = page.getByTestId('renspace-hero')
      await expect(hero).toContainText('Workspaces')
      await expect(hero).not.toContainText('RenSpace')
      await expect(hero).toContainText('Powered by RENORYS')
      await expect(hero).toContainText('Your workspaces. Every stage. One place.')
      await expect(hero).toContainText('Create, request, approve, manage, recertify and govern your Microsoft 365 workspaces.')
      for (const stage of ['Create', 'Request', 'Approve', 'Manage', 'Recertify', 'Govern']) {
        await expect(hero.getByRole('listitem').filter({ hasText: new RegExp(`^${stage}$`) })).toBeVisible()
      }
      await expect(page.getByTestId('renspace-footer')).toHaveText(/Powered by RENORYS · Create\. Govern\. Protect\./)

      // The cards are the API's own figures for this person.
      const r = await page.request.get(`${process.env.API_URL ?? 'http://localhost:8000'}/api/v1/me/renspace`, {
        headers: { 'x-polaris-user': ELEANOR },
      })
      const s = (await r.json()) as { counters: Record<string, number> }
      await expect(page.getByTestId('renspace-card-my-workspaces')).toContainText(String(s.counters.myWorkspaces))
      await expect(page.getByTestId('renspace-card-sites-owned')).toContainText(String(s.counters.sitesOwned))
      await expect(page.getByTestId('renspace-card-actions-required')).toContainText(String(s.counters.actionsRequired))
      // No unexplained extra category, and nothing tenant-wide.
      await expect(page.getByTestId('renspace-landing')).not.toContainText(/RENORYS workspaces|RenSpace workspaces/i)
      await expect(page.getByTestId('renspace-approvals')).toBeVisible()
      await expect(page.getByTestId('renspace-reviews')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-landing.png`, fullPage: true })

      // "Sites I own" opens My Workspaces on Owned by Me.
      await page.getByTestId('renspace-card-sites-owned').click()
      await expect(page.getByTestId('my-workspaces-panel')).toBeVisible()
      await expect(page.getByRole('tab', { name: /Owned by Me/ })).toHaveAttribute('aria-selected', 'true')
    })

    test('someone who owns nothing gets My Tasks with My Requests only, and no governance entries', async ({ page }) => {
      await openAs(page, NOBODY, theme, 'renspace')
      await expect(page.getByTestId('renspace-landing')).toBeVisible()
      await expect(page.getByTestId('renspace-card-my-requests')).toBeVisible()
      for (const name of EVERYDAY) await expect(navItem(page, name)).toBeVisible()
      // Anyone with the service registers and sponsors guests; Guest Access is for administrators.
      await expect(navItem(page, 'Guest Users')).toBeVisible()
      for (const name of [...FOLDED, 'Access Reviews', 'Guest Access', 'Manage Workspaces', 'Certifications', 'Policy Violations']) {
        await expect(navItem(page, name)).toHaveCount(0)
      }
      // No empty card or panel for a responsibility they don't hold.
      await expect(page.getByTestId('renspace-approvals')).toHaveCount(0)
      await expect(page.getByTestId('renspace-reviews')).toHaveCount(0)
      await expect(page.getByTestId('renspace-actions')).toContainText('Nothing is waiting on you.')
      await page.screenshot({ path: `${SHOTS}/${theme}-landing-no-responsibilities.png`, fullPage: true })

      // My Tasks holds their requests, and no tab for a responsibility they don't hold.
      await navItem(page, 'My Tasks').click()
      const tasks = page.getByTestId('my-tasks-page')
      await expect(tasks.getByRole('heading', { level: 1, name: 'My Tasks' })).toBeVisible()
      await expect(tasks.getByRole('tablist', { name: 'My tasks' }).getByRole('tab')).toHaveText([/^My Requests/])
    })

    test('Guest Access lists only the owner’s workspaces that have guests, and counts those not checked', async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'guest-access')
      const p = page.getByTestId('guest-access-page')
      await expect(p).toBeVisible()
      await expect(p.getByTestId('guest-access-figures')).toContainText('Workspaces with guests')
      await expect(p.getByTestId('guest-access-figures')).toContainText('Not checked yet')
      // Every workspace listed holds a guest; with none, the page says so instead of listing empty workspaces.
      await expect(p.getByTestId('guest-access-row').first().or(p.getByTestId('guest-access-none'))).toBeVisible()
      for (const row of await p.getByTestId('guest-access-row').all()) await expect(row.getByTestId('guest-row').first()).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-guest-access.png`, fullPage: true })
    })

    test('a workspace says who its Business Owners are and whether native ownership is separated', async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'manage-workspace')
      await page.getByRole('button', { name: /FA-ProjectCedar-CONF/ }).first().click()
      const summary = page.getByTestId('ownership-summary')
      await expect(summary).toBeVisible()
      // Named once, in the Business Owners list, not again in the card (UAT, 19 Dec).
      await expect(summary.getByTestId('ownership-business')).toContainText('listed below')
      // What the panel says is what the service read, never more: this deployment's model decides it.
      const r = await page.request.get(`${process.env.API_URL ?? 'http://localhost:8000'}/api/v1/workspaces`, {
        headers: { 'x-polaris-user': ELEANOR },
      })
      const ws = ((await r.json()) as { id: string; displayName: string }[]).find((w) => w.displayName === 'FA-ProjectCedar-CONF')!
      const o = (await (await page.request.get(
        `${process.env.API_URL ?? 'http://localhost:8000'}/api/v1/workspaces/${ws.id}/ownership`,
        { headers: { 'x-polaris-user': ELEANOR } },
      )).json()) as { state: string; enforced: boolean }
      await expect(summary).toHaveAttribute('data-state', o.state)
      if (!o.enforced) {
        // Not enforced: it must say so, and must not present native ownership as restricted.
        await expect(summary).toContainText('Not separated in this deployment')
        await expect(summary.getByTestId('ownership-technical')).toContainText('A Business Owner is not the same as a Microsoft 365 owner')
        await expect(summary.getByRole('button', { name: /Reconcile/ })).toHaveCount(0)
      }
      await expect(page.getByTestId('workspace-access')).toContainText('Business Owners')
      await summary.scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${SHOTS}/${theme}-ownership.png` })
    })

    test('My Requests says what each request is waiting for; Access Reviews shows classification and due date', async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'my-requests')
      const requests = page.getByTestId('my-requests-page')
      await expect(requests).toBeVisible()
      for (const column of ['Request', 'Service', 'Submitted', 'Status', 'Pending action', 'Updated']) {
        await expect(requests.getByRole('columnheader', { name: column, exact: true }).first()).toBeVisible()
      }
      await expect(requests.getByTestId('pending-action').first()).not.toBeEmpty()

      await page.goto('/?view=access-reviews')
      // 28 Dec 2026: the renewal date has its own column; All lists every workspace (the default is Due or overdue).
      await page.getByRole('tab', { name: /^All/ }).click()
      await expect(page.getByRole('columnheader', { name: 'Classification' })).toBeVisible()
      await expect(page.getByRole('columnheader', { name: 'Renewal date' })).toBeVisible()
      const row = page.getByTestId('access-review-row').first()
      await expect(row.getByTestId('review-classification')).toHaveText(/Internal|Confidential|Public/)
      await expect(row.getByTestId('review-due')).not.toBeEmpty()
      await page.screenshot({ path: `${SHOTS}/${theme}-access-reviews.png` })
    })

    test('existing deep links still open, and RenSpace’s colours stay off Administration', async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'my-workspaces')
      await expect(page.getByTestId('my-workspaces-panel')).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-service', 'renspace')

      await page.goto('/?view=approvals')
      // The earlier addresses open My Tasks on their tab.
      const tasks = page.getByTestId('my-tasks-page')
      await expect(tasks.getByRole('heading', { level: 1, name: 'My Tasks' })).toBeVisible()
      const taskTabs = tasks.getByRole('tablist', { name: 'My tasks' }).getByRole('tab')
      await expect(taskTabs).toHaveText([/^My Requests/, /^Approvals/, /^Access Reviews/])
      await expect(taskTabs.filter({ hasText: /^Approvals/ })).toHaveAttribute('aria-selected', 'true')
      await expect(page.locator('html')).toHaveAttribute('data-service', 'renspace')
      // The one navigation entry is lit whichever of its tabs is open.
      await expect(navItem(page, 'My Tasks')).toHaveAttribute('data-active')

      // The Access Reviews page still opens (from My Tasks and its links), scoped to their own workspaces,
      // though it isn't an entry of their navigation.
      await page.goto('/?view=access-reviews')
      await expect(page.getByTestId('access-reviews-page')).toBeVisible()
      await expect(navItem(page, 'Access Reviews')).toHaveCount(0)
      await page.goto('/?view=my-requests')
      await expect(taskTabs.filter({ hasText: /^My Requests/ })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('my-requests-page')).toBeVisible()
      await page.goto('/?view=my-tasks')
      await expect(taskTabs.filter({ hasText: /^My Requests/ })).toHaveAttribute('aria-selected', 'true')

      // Home and Administration are RENORYS's own, not RenSpace's.
      await page.goto('/')
      await expect(page.locator('html')).not.toHaveAttribute('data-service', 'renspace')
      await page.goto('/?view=audit')
      await expect(page.locator('html')).not.toHaveAttribute('data-service', 'renspace')
    })
  })
}
