import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Guest Users, the governance overview pages and central configuration: who is offered them, and who
 * isn't, with licence enforcement OFF and ON (both themes). A normal Workspaces user gets My Tasks and
 * Guest Users, never Access Reviews, Certifications, Policy Violations, Taxonomy or Administration.
 *
 * - OFF (every licensed service for everyone): a Workspaces user who isn't an administrator sees Guest
 *   Users but not Guest Access or Workspace Renewal & Ownership, can't open the Administration page and is
 *   refused every administrator route by the API. OFF relaxes services, never RBAC.
 * - ON: a user given only Workspaces (Tom) sees Guest Users and is still refused the administrator routes;
 *   a user given only Migration (Sofia) sees no Guest Users, can't open it and is refused the guest routes.
 * - Both: the administrator sees Guest Users directly above Guest Access, and the oversight page.
 *
 * Restores enforcement to off and removes the assignments it made (local demo identities only).
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const SOFIA = 'sofia.marchetti@cloudaventa.onmicrosoft.com'
const SHOTS = 'test-results/guest-users-access'
const as = (upn: string) => ({ 'x-polaris-user': upn })

async function userId(request: APIRequestContext, q: string): Promise<string> {
  const r = await request.get(`${API}/api/v1/identity/users?q=${q}`, { headers: as(GOV) })
  return ((await r.json()) as { items: { id: string }[] }).items[0].id
}

async function clear(request: APIRequestContext, id: string) {
  const list = await request.get(`${API}/api/v1/identity/assignments?principal=${id}`, { headers: as(GOV) })
  for (const a of (await list.json()) as { id: string; origin: string }[]) {
    if (a.origin === 'direct') await request.delete(`${API}/api/v1/identity/assignments/${a.id}?reason=e2e`, { headers: as(GOV) })
  }
}

async function assign(request: APIRequestContext, id: string, roleId: string) {
  const r = await request.post(`${API}/api/v1/identity/assignments/batch`, {
    headers: as(GOV),
    data: { roles: [{ roleId, scope: 'own' }], principals: [{ type: 'user', id }], justification: 'e2e: guest users access' },
  })
  expect(r.status(), await r.text()).toBe(201)
}

async function enforce(request: APIRequestContext, on: boolean) {
  const r = await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: on } })
  expect(r.status(), await r.text()).toBe(200)
}

/** Opens the app as `upn` and returns the sidebar's entries once the entitlements and responsibilities are in. */
async function sidebar(page: Page, upn: string, theme: 'modern' | 'classic', view = 'renspace'): Promise<string[]> {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
  const loaded = Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/v1/me/entitlements')),
    page.waitForResponse((r) => r.url().includes('/api/v1/me/renspace') && !r.url().includes('/guests')).catch(() => null),
  ])
  await page.goto(`/?view=${view}`)
  await loaded
  const nav = page.locator('[data-sidebar="content"]')
  await expect(nav).toBeVisible()
  await page.waitForTimeout(300) // let the sidebar settle after the responses
  const read = async () =>
    (await nav.locator('[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]').allInnerTexts()).map((t) =>
      t.replace(/\s*\d+$/, '').trim(),
    )
  if (theme === 'classic') return read()
  // Modern: one group open at a time; read Workspaces, then Administration (if offered).
  const labels: string[] = []
  for (const g of ['nav-group-workspaces', 'nav-group-administration']) {
    const head = nav.getByTestId(g)
    if (!(await head.count())) continue
    if ((await head.getAttribute('aria-expanded')) === 'false') await head.click()
    await page.waitForTimeout(200)
    for (const l of await read()) if (!labels.includes(l)) labels.push(l)
  }
  return labels
}

const status = async (request: APIRequestContext, upn: string, method: 'get' | 'post' | 'put', path: string, data?: unknown) =>
  (await request[method](`${API}/api/v1${path}`, { headers: as(upn), data })).status()

/** The administrator routes refused to someone who isn't one, enforcement on or off. */
async function refusedAdminRoutes(request: APIRequestContext, upn: string) {
  expect(await status(request, upn, 'get', '/workspace-oversight'), 'oversight').toBe(403)
  expect(await status(request, upn, 'get', '/guests/directory'), 'directory guests').toBe(403)
  expect(await status(request, upn, 'post', '/guests/any-guest/disable', { reason: 'e2e: must be refused' }), 'disable').toBe(403)
  expect(await status(request, upn, 'post', '/guests/any-guest/enable', { reason: 'e2e: must be refused' }), 'enable').toBe(403)
  expect(await status(request, upn, 'put', '/lifecycle-policy', { policy: {}, reason: 'e2e: must be refused' }), 'policy').toBe(403)
  // Asking for every guest returns only their own.
  const all = (await (await request.get(`${API}/api/v1/guests?scope=all`, { headers: as(upn) })).json()) as { scope: string; isAdmin: boolean }
  expect(all.scope).toBe('mine')
  expect(all.isAdmin).toBe(false)
}

/** Governance overview pages and central configuration: administrators only, never a normal user's sidebar. */
const ADMIN_ONLY = ['Guest Access', 'Access Reviews', 'Certifications', 'Policy Violations', 'Taxonomy', 'Workspace Renewal & Ownership',
                    'Templates', 'Policies', 'Workspace Registration', 'Ownership Reconciliation', 'Access Governance',
                    'Service Management', 'Users & Access']

function adminSeesGuestUsersAboveGuestAccess(labels: string[]) {
  const users = labels.indexOf('Guest Users')
  expect(users, labels.join(' | ')).toBeGreaterThan(-1)
  expect(labels[users + 1], labels.join(' | ')).toBe('Guest Access')
  // Access Reviews are a tab of My Tasks only (no navigation entry of their own).
  for (const shown of ['Certifications', 'Policy Violations', 'Workspace Renewal & Ownership', 'Taxonomy']) {
    expect(labels, `${shown}: ${labels.join(' | ')}`).toContain(shown)
  }
  // Taxonomy is central configuration (Service Administration), after Templates and Policies.
  expect(labels.indexOf('Taxonomy'), labels.join(' | ')).toBeGreaterThan(labels.indexOf('Policies'))
}

test.describe.serial('Guest Users access, licence enforcement OFF and ON', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')
  let tom = ''
  let sofia = ''

  test.beforeAll(async ({ request }) => {
    tom = await userId(request, 'tom.beckett')
    sofia = await userId(request, 'sofia.marchetti')
    await clear(request, tom)
    await clear(request, sofia)
    await enforce(request, false)
  })

  test.afterAll(async ({ request }) => {
    await enforce(request, false)
    await clear(request, tom)
    await clear(request, sofia)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`OFF (${theme}): the administrator sees Guest Users directly above Guest Access`, async ({ page, request }) => {
      expect((await (await request.get(`${API}/api/v1/me/entitlements`, { headers: as(GOV) })).json()).enforced).toBe(false)
      const labels = await sidebar(page, GOV, theme)
      adminSeesGuestUsersAboveGuestAccess(labels)
      await page.screenshot({ path: `${SHOTS}/${theme}-off-admin.png`, fullPage: true })
      await page.goto('/?view=guest-users')
      await expect(page.getByTestId('guest-users-page').getByTestId('guest-new-request')).toHaveText(/Create Guest Users/)
    })

    test(`OFF (${theme}): a Workspaces user who isn't an administrator gets Guest Users and nothing administrative`, async ({ page, request }) => {
      const labels = await sidebar(page, ELEANOR, theme)
      expect(labels, labels.join(' | ')).toContain('Guest Users')
      for (const hidden of ADMIN_ONLY) expect(labels, `${hidden}: ${labels.join(' | ')}`).not.toContain(hidden)
      expect(labels, labels.join(' | ')).toContain('My Tasks')
      await page.screenshot({ path: `${SHOTS}/${theme}-off-user.png`, fullPage: true })
      // Opening the Administration page directly explains it is for administrators; the API refuses it too.
      for (const view of ['workspace-oversight', 'taxonomy']) {
        await page.goto(`/?view=${view}`)
        await expect(page.getByTestId('entitlement-notice'), view).toContainText('For administrators only')
      }
      await expect(page.getByTestId('workspace-oversight-page')).toHaveCount(0)
      // Changing the taxonomy is refused by the API too.
      expect(await status(request, ELEANOR, 'post', '/taxonomy/termsets/any/terms', { label: 'e2e-refused' }), 'taxonomy').toBe(403)
      await page.goto('/?view=guest-users')
      await expect(page.getByTestId('guest-users-page')).toBeVisible()
      await expect(page.getByTestId('guest-enrol-open')).toHaveCount(0)
      await refusedAdminRoutes(request, ELEANOR)
    })
  }

  test('ON: switch enforcement on; Tom gets only Workspaces, Sofia only Migration', async ({ request }) => {
    await assign(request, tom, 'builtin:workspace-user')
    await assign(request, sofia, 'builtin:migration-requester')
    await enforce(request, true)
    const t = await (await request.get(`${API}/api/v1/me/entitlements`, { headers: as(TOM) })).json()
    const s = await (await request.get(`${API}/api/v1/me/entitlements`, { headers: as(SOFIA) })).json()
    expect(t.enforced).toBe(true)
    expect(t.modules).toEqual(['workspace'])
    expect(s.modules).toEqual(['migration'])
    // Tom may use Guest Users; Sofia is refused the guest routes.
    expect(await status(request, TOM, 'get', '/guests')).toBe(200)
    for (const path of ['/guests', '/guest-requests/mine', '/guest-renewals/tasks', '/renewals/tasks']) {
      expect(await status(request, SOFIA, 'get', path), path).toBe(403)
    }
    expect(await status(request, SOFIA, 'post', '/guest-requests', { guests: [], justification: 'e2e: must be refused' })).toBe(403)
    await refusedAdminRoutes(request, TOM)
    expect(await status(request, TOM, 'post', '/taxonomy/termsets/any/terms', { label: 'e2e-refused' }), 'taxonomy').toBe(403)
    expect(await status(request, GOV, 'get', '/workspace-oversight')).toBe(200)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`ON (${theme}): with Workspaces, Guest Users; without, none; the administrator, above Guest Access`, async ({ page, browser }) => {
      const withWs = await sidebar(page, TOM, theme)
      expect(withWs, withWs.join(' | ')).toContain('Guest Users')
      for (const hidden of [...ADMIN_ONLY, 'Migrations']) expect(withWs, `${hidden}: ${withWs.join(' | ')}`).not.toContain(hidden)
      await page.screenshot({ path: `${SHOTS}/${theme}-on-workspaces-user.png`, fullPage: true })

      const p2 = await (await browser.newContext()).newPage()
      const without = await sidebar(p2, SOFIA, theme)
      expect(without, without.join(' | ')).not.toContain('Guest Users')
      expect(without, without.join(' | ')).not.toContain('Guest Access')
      await p2.goto('/?view=guest-users')
      await expect(p2.getByTestId('entitlement-notice')).toContainText('Not part of your RENORYS services')
      await expect(p2.getByTestId('guest-users-page')).toHaveCount(0)
      await p2.screenshot({ path: `${SHOTS}/${theme}-on-without-workspaces.png`, fullPage: true })

      const p3 = await (await browser.newContext()).newPage()
      adminSeesGuestUsersAboveGuestAccess(await sidebar(p3, GOV, theme))
      await p3.screenshot({ path: `${SHOTS}/${theme}-on-admin.png`, fullPage: true })
    })
  }
})
