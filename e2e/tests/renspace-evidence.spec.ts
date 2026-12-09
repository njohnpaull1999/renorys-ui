import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * RenSpace V1 delivery evidence: the complete sidebar for four kinds of
 * person, and every main RenSpace page, in both themes. It takes screenshots
 * and asserts only what each picture is meant to show.
 *
 * Opt-in (EVIDENCE=1): it turns entitlement enforcement on for the sidebar
 * pictures and gives one demo person roles, then restores both. Local demo
 * identities only; it is never run against a deployed environment.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com' // platform administrator
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com' // owns workspaces
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com' // given roles here
const API = process.env.API_URL ?? 'http://localhost:8000'
const SHOTS = 'test-results/renspace-evidence'
const as = (upn: string) => ({ 'x-polaris-user': upn })

type Theme = 'modern' | 'classic'
const THEMES: Theme[] = ['modern', 'classic']
// Window heights at which the whole navigation fits: Classic lists every group at once,
// Modern opens one group at a time.
const TALL: Record<Theme, number> = { modern: 1100, classic: 1900 }

const PERSONAS = [
  { key: 'renspace-only', roles: [{ roleId: 'builtin:workspace-user', scope: 'own' }], sees: ['Find & Request Access'], hidden: ['Migrations', 'Archive & Restore', 'Templates', 'Service Management'] },
  {
    key: 'multi-service',
    roles: [
      { roleId: 'builtin:workspace-user', scope: 'own' },
      { roleId: 'builtin:migration-requester', scope: 'own' },
      { roleId: 'builtin:archive-requester', scope: 'own' },
    ],
    sees: ['Find & Request Access', 'Migrations', 'Archive & Restore'],
    hidden: ['Templates', 'Service Management'],
  },
  { key: 'renspace-administrator', roles: [{ roleId: 'builtin:workspace-administrator', scope: 'tenant' }], sees: ['Find & Request Access', 'Manage Workspaces'], hidden: ['Service Management', 'Licensing'] },
] as const

async function tomId(request: APIRequestContext): Promise<string> {
  const r = await request.get(`${API}/api/v1/identity/users?q=tom.beckett`, { headers: as(GOV) })
  return ((await r.json()) as { items: { id: string }[] }).items[0].id
}

async function clearTom(request: APIRequestContext, id: string) {
  const list = await request.get(`${API}/api/v1/identity/assignments?principal=${id}`, { headers: as(GOV) })
  for (const a of (await list.json()) as { id: string; origin: string }[]) {
    if (a.origin === 'direct') await request.delete(`${API}/api/v1/identity/assignments/${a.id}?reason=evidence`, { headers: as(GOV) })
  }
}

async function openAs(page: Page, upn: string, theme: Theme, view = '') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
  await page.goto(view ? `/?view=${view}` : '/')
}

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]').first()
const nav = (page: Page) => page.locator('[data-sidebar="content"]')

/** Modern opens one group at a time, so each picture is the whole navigation with one group open. */
async function openGroup(page: Page, group: string): Promise<boolean> {
  const g = nav(page).getByTestId(`nav-group-${group}`)
  if ((await g.count()) === 0) return false
  if ((await g.getAttribute('aria-expanded')) !== 'true') await g.click()
  await expect(g).toHaveAttribute('aria-expanded', 'true')
  return true
}

async function sidebarShots(page: Page, theme: Theme, name: string) {
  await expect(nav(page)).toBeVisible()
  await page.waitForLoadState('networkidle')
  if (theme === 'modern') {
    await openGroup(page, 'workspaces')
    await page.waitForTimeout(300)
    await sidebar(page).screenshot({ path: `${SHOTS}/sidebar-${name}-${theme}.png` })
    if (await openGroup(page, 'administration')) {
      await page.waitForTimeout(300)
      await sidebar(page).screenshot({ path: `${SHOTS}/sidebar-${name}-${theme}-administration.png` })
      await openGroup(page, 'workspaces')
    }
  } else {
    await sidebar(page).screenshot({ path: `${SHOTS}/sidebar-${name}-${theme}.png` })
  }
}

test.describe.serial('RenSpace V1 evidence', () => {
  test.skip(process.env.EVIDENCE !== '1' || !!process.env.PRODUCTION, 'opt-in: EVIDENCE=1, local demo identities only')
  let id = ''

  test.beforeAll(async ({ request }) => {
    id = await tomId(request)
    await clearTom(request, id)
  })

  test.afterAll(async ({ request }) => {
    await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: false } })
    await clearTom(request, id)
  })

  for (const persona of PERSONAS) {
    test(`sidebar: ${persona.key}`, async ({ browser, request }) => {
      await clearTom(request, id)
      const given = await request.post(`${API}/api/v1/identity/assignments/batch`, {
        headers: as(GOV),
        data: { roles: persona.roles, principals: [{ type: 'user', id }], justification: `evidence: ${persona.key}` },
      })
      expect(given.status(), await given.text()).toBe(201)
      const on = await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: true } })
      expect(on.status(), await on.text()).toBe(200)

      for (const theme of THEMES) {
        const context = await browser.newContext({ viewport: { width: 1440, height: TALL[theme] } })
        const page = await context.newPage()
        await openAs(page, TOM, theme)
        await expect(page.getByTestId('nav-group-workspaces')).toHaveText(/Workspaces/)
        await sidebarShots(page, theme, persona.key)
        for (const label of persona.sees) await expect(nav(page), label).toContainText(label)
        for (const label of persona.hidden) await expect(nav(page), label).not.toContainText(label)
        await context.close()
      }
      await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: false } })
    })
  }

  test('sidebar: platform administrator', async ({ browser, request }) => {
    const on = await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: true } })
    expect(on.status(), await on.text()).toBe(200)
    for (const theme of THEMES) {
      const context = await browser.newContext({ viewport: { width: 1440, height: TALL[theme] } })
      const page = await context.newPage()
      await openAs(page, GOV, theme)
      await sidebarShots(page, theme, 'platform-administrator')
      for (const label of ['Find & Request Access', 'Migrations', 'Archive & Restore']) await expect(nav(page), label).toContainText(label)
      await context.close()
    }
    await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: false } })
  })

  const PAGES: { view: string; name: string; who: string; ready: string }[] = [
    { view: 'renspace', name: '01-landing', who: ELEANOR, ready: 'renspace-landing' },
    { view: 'my-workspaces', name: '02-my-workspaces', who: ELEANOR, ready: '' },
    { view: 'create-workspace', name: '03-create-workspace', who: ELEANOR, ready: '' },
    { view: 'find-access', name: '04-find-request-access', who: ELEANOR, ready: '' },
    { view: 'my-requests', name: '05-my-requests', who: ELEANOR, ready: '' },
    { view: 'approvals', name: '06-approvals', who: ELEANOR, ready: '' },
    { view: 'access-reviews', name: '07-access-reviews', who: ELEANOR, ready: '' },
    { view: 'guest-access', name: '08-guest-access', who: ELEANOR, ready: 'guest-access-page' },
    { view: 'ownership-reconciliation', name: '09-ownership-reconciliation', who: GOV, ready: '' },
  ]

  for (const theme of THEMES) {
    test(`pages: ${theme}`, async ({ browser }) => {
      test.setTimeout(240_000)
      for (const p of PAGES) {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
        const page = await context.newPage()
        await openAs(page, p.who, theme, p.view)
        if (p.ready) await expect(page.getByTestId(p.ready)).toBeVisible()
        await expect(page.getByRole('heading').first()).toBeVisible()
        await page.waitForLoadState('networkidle')
        await page.waitForTimeout(600)
        await page.screenshot({ path: `${SHOTS}/${theme}-${p.name}.png` })
        await context.close()
      }
    })
  }
})
