import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * RENORYS Administration (SaaS Administration V1), both themes: the Overview,
 * Service Management (switching a service off asks first; switched back on
 * afterwards), Users & Access (a person with no access is given Workspace
 * Governance User through the panel, then it is removed), Licensing and the
 * Administration audit. Someone who isn't a Service Administrator is refused.
 * Restores enforcement, activation and assignments afterwards.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com'
const API = process.env.API_URL ?? 'http://localhost:8000'
const SHOTS = process.env.SHOTS_DIR ?? 'test-results/administration'
const as = (upn: string) => ({ 'x-polaris-user': upn })

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view = '') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
  await page.goto(view ? `/?view=${view}` : '/')
}

async function userId(request: APIRequestContext, q: string): Promise<string> {
  const r = await request.get(`${API}/api/v1/identity/users?q=${q}`, { headers: as(GOV) })
  return ((await r.json()) as { items: { id: string }[] }).items[0].id
}

async function clearUser(request: APIRequestContext, id: string) {
  const list = await request.get(`${API}/api/v1/identity/assignments?principal=${id}`, { headers: as(GOV) })
  for (const a of (await list.json()) as { id: string; origin: string }[]) {
    if (a.origin === 'direct') await request.delete(`${API}/api/v1/identity/assignments/${a.id}?reason=e2e`, { headers: as(GOV) })
  }
}

test.describe.serial('RENORYS Administration', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')
  let id = ''
  let hannah = ''

  test.beforeAll(async ({ request }) => {
    id = await userId(request, 'tom.beckett')
    hannah = await userId(request, 'hannah')
    // A deployment administrator (GOVERNANCE_ADMINS) isn't a Service Administrator by being listed:
    // gov.admin is appointed explicitly, by a licensing administrator (409 if already appointed).
    const appoint = await request.post(`${API}/api/v1/identity/assignments/batch`, {
      headers: as(ELEANOR),
      data: { roles: [{ roleId: 'builtin:service-administrator', scope: 'tenant' }],
              principals: [{ type: 'user', id: await userId(request, 'gov.admin') }], justification: 'e2e: administration' },
    })
    expect([201, 409], await appoint.text()).toContain(appoint.status())
    await clearUser(request, id)
    await clearUser(request, hannah)
    // Enforcement needs someone with a module first (its safety check): Hannah, for the run.
    const a = await request.post(`${API}/api/v1/identity/assignments/batch`, {
      headers: as(GOV),
      data: { roles: [{ roleId: 'builtin:workspace-user', scope: 'own' }], principals: [{ type: 'user', id: hannah }],
              justification: 'e2e: administration' },
    })
    expect(a.status(), await a.text()).toBe(201)
    const c = await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: true } })
    expect(c.status(), await c.text()).toBe(200)
  })

  test.afterAll(async ({ request }) => {
    for (const s of ['workspace', 'archive', 'migration', 'environments', 'agents']) {
      await request.put(`${API}/api/v1/administration/services/${s}`, { headers: as(GOV), data: { active: true, confirm: true } })
    }
    await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: false } })
    await clearUser(request, id)
    await clearUser(request, hannah)
  })

  test('someone who is not a Service Administrator is refused', async ({ request }) => {
    const r = await request.get(`${API}/api/v1/administration/services`, { headers: as(TOM) })
    expect(r.status()).toBe(403)
    const put = await request.put(`${API}/api/v1/administration/services/archive`, { headers: as(TOM), data: { active: false, confirm: true } })
    expect(put.status()).toBe(403)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`overview, services, licensing and audit (${theme})`, async ({ page }) => {
      await openAs(page, GOV, theme, 'administration')
      const overview = page.getByTestId('administration-overview')
      await expect(overview.getByRole('heading', { level: 1, name: 'RENORYS Administration' })).toBeVisible()
      for (const a of ['service-management', 'users-access', 'licence-management', 'audit']) {
        await expect(overview.getByTestId(`admin-area-${a}`)).toBeVisible()
      }
      await page.screenshot({ path: `${SHOTS}/${theme}-overview.png`, fullPage: true })

      await overview.getByTestId('admin-area-service-management').click()
      const services = page.getByTestId('service-management')
      await expect(services.getByTestId('service-row-agents')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-service-management.png`, fullPage: true })

      // Switching off asks first; Cancel changes nothing.
      await services.getByTestId('service-switch-archive').click()
      const dialog = page.getByTestId('service-off-dialog')
      await expect(dialog).toContainText('Switch off Archive & Restore')
      await page.screenshot({ path: `${SHOTS}/${theme}-service-off-dialog.png` })
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(services.getByTestId('service-switch-archive')).toBeChecked()

      await page.goto('/?view=users-access')
      const users = page.getByTestId('users-access')
      const hannahRow = users.getByTestId('user-row-hannah.cho@cloudaventa.onmicrosoft.com')
      await expect(hannahRow).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-users-access.png`, fullPage: true })
      await hannahRow.click()
      const panel = page.getByTestId('user-access-panel')
      await expect(panel.getByTestId('switch-service-workspace')).toBeChecked()
      await expect(panel.getByTestId('effective-access')).toContainText('Can use Workspace Governance')
      await page.screenshot({ path: `${SHOTS}/${theme}-user-access-panel.png` })
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)

      await page.goto('/?view=licence-management')
      const lic = page.getByTestId('licence-management')
      await expect(lic.getByTestId('subscription-overview')).toContainText('Plan')
      await expect(lic.getByTestId('licence-notifications')).toContainText('REN-IT')
      await expect(lic.getByTestId('threshold-switch-85')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-licensing.png`, fullPage: true })

      await page.goto('/?view=audit')
      await page.getByTestId('audit-tab-administration').click()
      await expect(page.getByTestId('administration-audit')).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/${theme}-audit-administration.png`, fullPage: true })
    })
  }

  test('each service switches off and on again, and a switched-off service is refused', async ({ request }) => {
    for (const s of ['workspace', 'archive', 'migration', 'environments', 'agents']) {
      const ask = await request.put(`${API}/api/v1/administration/services/${s}`, { headers: as(GOV), data: { active: false } })
      expect(ask.status(), await ask.text()).toBe(409) // asks for confirmation first
      const off = await request.put(`${API}/api/v1/administration/services/${s}`, { headers: as(GOV), data: { active: false, confirm: true } })
      expect(off.status(), await off.text()).toBe(200)
      expect((await off.json()).active).toBe(false)
      if (s === 'workspace') {
        // Hannah holds Workspace Governance User, but the service is off for the organisation.
        const hannahUpn = 'hannah.cho@cloudaventa.onmicrosoft.com'
        const refused = await request.get(`${API}/api/v1/workspaces`, { headers: as(hannahUpn) })
        expect(refused.status(), await refused.text()).toBe(403)
        expect(await refused.text()).toContain('disabled for your organisation')
      }
      const on = await request.put(`${API}/api/v1/administration/services/${s}`, { headers: as(GOV), data: { active: true } })
      expect(on.status(), await on.text()).toBe(200)
      expect((await on.json()).active).toBe(true)
    }
  })

  test('a person with no access is given Workspace Governance User in the panel, then it is removed', async ({ page, request }) => {
    // Before: no services, so the "no services" notice.
    await openAs(page, TOM, 'modern')
    await expect(page.getByText('No RENORYS services assigned')).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/tom-before.png` })

    const admin = await page.context().newPage()
    await openAs(admin, GOV, 'modern', 'users-access')
    await admin.getByTestId('add-user-or-group').click()
    await admin.getByTestId('directory-search').fill('tom.beckett')
    await admin.getByTestId('add-user-dialog').getByRole('button', { name: /Tom Beckett/ }).first().click()
    const panel = admin.getByTestId('user-access-panel')
    await expect(panel.getByTestId('switch-service-workspace')).not.toBeChecked()
    await panel.getByTestId('switch-service-workspace').click()
    await expect(panel.getByTestId('workspace-role')).toHaveValue('user')
    await admin.screenshot({ path: `${SHOTS}/panel-tom.png` })
    await panel.getByTestId('save-access').dispatchEvent('click') // the dev-mode indicator sits over it
    await expect(panel.getByTestId('effective-access')).toContainText('Can use Workspace Governance')
    await admin.screenshot({ path: `${SHOTS}/panel-tom-saved.png` })

    const me = await (await request.get(`${API}/api/v1/me/entitlements`, { headers: as(TOM) })).json()
    expect(me.modules).toEqual(['workspace'])

    // After: Tom sees Workspace Governance only.
    await page.reload()
    await expect(page.getByText('No RENORYS services assigned')).toHaveCount(0)
    await page.screenshot({ path: `${SHOTS}/tom-after.png` })

    await panel.getByTestId('switch-service-workspace').click()
    await panel.getByTestId('save-access').dispatchEvent('click') // the dev-mode indicator sits over it
    const confirm = admin.getByTestId('access-confirm-dialog')
    // Removing a service always asks first, naming what is removed.
    await expect(confirm).toContainText('Workspace Governance is removed from Tom Beckett')
    await admin.screenshot({ path: `${SHOTS}/panel-tom-remove-confirm.png` })
    await confirm.getByTestId('access-confirm').click()
    await expect(panel.getByTestId('effective-access')).toContainText('No RENORYS services assigned')
    const after = await (await request.get(`${API}/api/v1/me/entitlements`, { headers: as(TOM) })).json()
    expect(after.modules).toEqual([])
  })
})
