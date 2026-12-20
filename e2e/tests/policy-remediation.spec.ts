import { expect, test, type Page } from '@playwright/test'

/**
 * Policy governance and remediation (UAT decisions, 20 Dec):
 *
 * - Service Administration → Policies shows the one catalogue the governance service applies: rules,
 *   enabled status, severity, applicability and remediation. Two Business Owners is always on.
 * - A missing Business Owner is a High violation, first, with Nominate Business Owner, which opens
 *   the ownership change on the workspace and offers the way back to Policy Violations.
 * - Unanswered optional questions (AI-ready, file archiving) are shown apart, never as violations.
 * - Access Reviews has no navigation entry of its own: its address opens the My Tasks tab.
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const SHOTS = 'test-results/policy-remediation'
const headers = (upn: string) => ({ 'x-polaris-user': upn })

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view: string, more?: () => Promise<void>) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
  // Routes added later take precedence: anything more specific goes after the identity header.
  if (more) await more()
  await page.goto(`/?view=${view}`)
}

test.describe('Policy governance and remediation', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')

  test('the API: one catalogue, POL-003 mandatory, ownership first with its action, questions apart', async ({ request }) => {
    const cat = await (await request.get(`${API}/api/v1/governance/policies`, { headers: headers(GOV) })).json()
    const pol3 = cat.catalogue.find((p: { code: string }) => p.code === 'POL-003')
    expect(pol3).toMatchObject({ severity: 'High', switchable: false, enabled: true })
    expect(cat.catalogue.filter((p: { kind: string }) => p.kind === 'question').map((p: { code: string }) => p.code)).toEqual(['AI', 'ARCH'])
    const refused = await request.put(`${API}/api/v1/governance/policies/POL-003`, { headers: headers(GOV), data: { enabled: false } })
    expect(refused.status()).toBe(409)

    const mine = await (await request.get(`${API}/api/v1/governance/violations`, { headers: headers(JAMES) })).json()
    expect(mine.some((v: { ruleId: string }) => v.ruleId === 'AI' || v.ruleId === 'ARCH')).toBe(false)
    const ownership = mine.filter((v: { ruleId: string }) => v.ruleId === 'POL-003')
    test.skip(ownership.length === 0, 'no live single-owner workspace in this database')
    expect(ownership[0]).toMatchObject({ severity: 'High', action: { kind: 'nominate-owner', tab: 'members' } })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`Policies shows the real catalogue (${theme})`, async ({ page }) => {
      await openAs(page, GOV, theme, 'policies')
      const catalogue = page.getByTestId('policy-catalogue')
      await expect(catalogue.getByTestId('policy-POL-003')).toContainText('Always on')
      await expect(catalogue.getByTestId('policy-POL-003')).toContainText('Every workspace, every classification')
      await expect(catalogue.getByTestId('policy-questions')).toContainText('never a policy violation')
      await expect(page.getByText('static preview')).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/${theme}-policies.png`, fullPage: true })
    })

    test(`Nominate Business Owner opens the ownership change and offers the way back (${theme})`, async ({ page, request }) => {
      // The local database has no live single-owner workspace (the rule itself is covered by the API
      // tests), so the screens are given one: Project Cedar, which James owns, as the API would show it.
      const workspaces = await (await request.get(`${API}/api/v1/workspaces`, { headers: headers(JAMES) })).json()
      const list = (Array.isArray(workspaces) ? workspaces : workspaces.items) as { id: string; displayName: string; name: string }[]
      const cedar = list.find((w) => w.displayName.includes('Cedar'))
      test.skip(!cedar, 'Project Cedar is not in this database')
      await openAs(page, JAMES, theme, 'policy-violations', () => page.route('**/api/v1/governance/violations**', async (route) => {
        const real = (await (await route.fetch()).json()) as Record<string, unknown>[]
        const url = route.request().url()
        const forCedar = !url.includes('workspaceId=') || url.includes(`workspaceId=${cedar!.id}`)
        const synthetic = {
          id: `${cedar!.id}:POL-003:`, workspaceId: cedar!.id, workspaceName: cedar!.name, workspaceTitle: 'Project Cedar',
          workspaceType: 'Project', division: 'Five Arrows', sensitivity: 'Confidential', status: 'Active', owners: [JAMES],
          ruleId: 'POL-003', rule: 'Missing Secondary Business Owner', detail: 'Every workspace needs two Business Owners; this one has 1.',
          remedy: 'Nominate Business Owner.', severity: 'High', category: 'Ownership', stepKey: null, canResolve: false,
          action: { kind: 'nominate-owner', label: 'Nominate Business Owner', tab: 'members' },
        }
        await route.fulfill({ json: forCedar ? [synthetic, ...real] : real })
      }))
      const row = page.getByTestId('violation-row').filter({ hasText: /Missing (Primary and )?Secondary Business Owner/ }).first()
      await expect(row.getByTestId('violation-open')).toHaveText(/Nominate Business Owner/)
      // Ownership comes first among the High violations.
      await expect(page.getByTestId('violation-row').first()).toContainText('Business Owner')
      await row.getByTestId('violation-open').click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-nominate.png`, fullPage: true })
      await page.keyboard.press('Escape')
      // The workspace says it in red, with the action, and offers the way back.
      await expect(page.getByTestId('workspace-violations')).toHaveAttribute('data-severity', 'high')
      await page.getByTestId('return-link').click()
      await expect(page.getByTestId('violation-row').first()).toBeVisible()
    })

    test(`optional questions are neutral and apart; Access Reviews is in My Tasks only (${theme})`, async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'access-reviews')
      await expect(page.getByTestId('my-tasks-page')).toBeVisible()
      const sidebar = page.locator('[data-slot="sidebar"]').first()
      await expect(sidebar.getByRole('button', { name: /^Access Reviews(\s*\d+)?$/ })).toHaveCount(0)
      await page.goto('/?view=manage-workspace')
      const questions = page.getByTestId('workspace-questions')
      if (await questions.count()) {
        await expect(questions).toContainText('optional')
        await expect(page.getByTestId('workspace-violations').getByText(/AI-ready|File archiving/)).toHaveCount(0)
      }
    })
  }

  // UAT feedback on 9dc0c65.
  for (const theme of ['modern', 'classic'] as const) {
    test(`a workspace opened from Access Reviews lists only the review list; Manage Workspaces lists all (${theme})`, async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'access-reviews')
      const rows = page.getByTestId('access-review-row')
      await expect(rows.first()).toBeVisible()
      const due = await rows.count()
      await rows.first().getByTestId('access-review-open').click()
      const list = page.getByTestId('manage-review-list')
      await expect(list).toBeVisible()
      await expect(list.getByTestId('manage-review-row')).toHaveCount(due)
      await expect(list.getByTestId('manage-review-title')).toContainText(`(${due})`)
      await expect(page.getByTestId('inventory-rows')).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/${theme}-review-scoped-list.png`, fullPage: true })
      await list.getByTestId('manage-review-all').click()
      await expect(page.getByTestId('manage-review-list')).toHaveCount(0)
      await expect(page.getByTestId('inventory-rows')).toBeVisible()
    })

    test(`Manage Workspaces opened normally shows the whole list (${theme})`, async ({ page }) => {
      await openAs(page, ELEANOR, theme, 'manage-workspace')
      await expect(page.getByTestId('inventory-rows')).toBeVisible()
      await expect(page.getByTestId('manage-review-list')).toHaveCount(0)
    })
  }

  test('My Tasks: the My Requests tab counts what the page counts as open', async ({ page, request }) => {
    const mine = await (await request.get(`${API}/api/v1/me/requests`, { headers: headers(JAMES) })).json()
    await openAs(page, JAMES, 'modern', 'my-requests')
    await expect(page.getByRole('tab', { name: new RegExp(`My Requests\\D*${mine.open}`) })).toBeVisible()
  })

})
