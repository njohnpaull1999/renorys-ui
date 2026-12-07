import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * With entitlements enforced, a person sees and can call only what their roles
 * grant (UAT finding, 2026-12-04): Tom holds Workspace Governance User and
 * Migration Requester, own resources, and nothing else. Both themes. Restores
 * enforcement to off and removes the assignments afterwards.
 */

const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const API = process.env.API_URL ?? 'http://localhost:8000'
const as = (upn: string) => ({ 'x-polaris-user': upn })

async function tomId(request: APIRequestContext): Promise<string> {
  const r = await request.get(`${API}/api/v1/identity/users?q=tom.beckett`, { headers: as(GOV) })
  return ((await r.json()) as { items: { id: string }[] }).items[0].id
}

async function clearTom(request: APIRequestContext, id: string) {
  const list = await request.get(`${API}/api/v1/identity/assignments?principal=${id}`, { headers: as(GOV) })
  for (const a of (await list.json()) as { id: string; origin: string }[]) {
    if (a.origin === 'direct') await request.delete(`${API}/api/v1/identity/assignments/${a.id}?reason=e2e`, { headers: as(GOV) })
  }
}

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', view = '') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
  await page.goto(view ? `/?view=${view}` : '/')
}

test.describe.serial('personalised access under enforcement', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')
  let id = ''

  test.beforeAll(async ({ request }) => {
    id = await tomId(request)
    await clearTom(request, id)
    const r = await request.post(`${API}/api/v1/identity/assignments/batch`, {
      headers: as(GOV),
      data: {
        roles: [{ roleId: 'builtin:workspace-user', scope: 'own' }, { roleId: 'builtin:migration-requester', scope: 'own' }],
        principals: [{ type: 'user', id }],
        justification: 'e2e: personalised access',
      },
    })
    expect(r.status(), await r.text()).toBe(201)
    const c = await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: true } })
    expect(c.status(), await c.text()).toBe(200)
  })

  test.afterAll(async ({ request }) => {
    await request.put(`${API}/api/v1/entitlements/config`, { headers: as(GOV), data: { enforced: false } })
    await clearTom(request, id)
  })

  test('the API grants only the two assigned modules and refuses the rest', async ({ request }) => {
    const me = await (await request.get(`${API}/api/v1/me/entitlements`, { headers: as(TOM) })).json()
    expect(me.enforced).toBe(true)
    expect([...me.modules].sort()).toEqual(['migration', 'workspace'])
    expect(me.permissions).toContain('migration.request')
    expect(me.permissions).not.toContain('migration.execute')
    expect(me.permissions).not.toContain('migration.approve')

    const home = await (await request.get(`${API}/api/v1/me/home`, { headers: as(TOM) })).json()
    expect((home.sections as { module: string }[]).map((s) => s.module).sort()).toEqual(['migration', 'workspace'])

    for (const path of ['/migrations', '/assessments', '/me/workspaces']) {
      expect((await request.get(`${API}/api/v1${path}`, { headers: as(TOM) })).status(), path).toBe(200)
    }
    for (const path of ['/blob-archive/jobs', '/copilot/overview', '/agents', '/ai/actions', '/power-platform/environments',
                        '/exception-groups', '/identity/overview']) {
      expect((await request.get(`${API}/api/v1${path}`, { headers: as(TOM) })).status(), path).toBe(403)
    }
    // Migration Requester can't act as a Migration Engineer or Administrator.
    const fileShare = await request.post(`${API}/api/v1/migrations/file-share`, { headers: as(TOM), data: {} })
    expect(fileShare.status()).toBe(403)

    // Adding a role adds its module at once; removing it takes it away again.
    const added = await request.post(`${API}/api/v1/identity/assignments/batch`, {
      headers: as(GOV),
      data: { roles: [{ roleId: 'builtin:archive-requester', scope: 'own' }], principals: [{ type: 'user', id }], justification: 'e2e: add a role' },
    })
    expect(added.status(), await added.text()).toBe(201)
    expect((await request.get(`${API}/api/v1/blob-archive/jobs`, { headers: as(TOM) })).status()).toBe(200)
    const withArchive = await (await request.get(`${API}/api/v1/me/entitlements`, { headers: as(TOM) })).json()
    expect([...withArchive.modules].sort()).toEqual(['archive', 'migration', 'workspace'])
    const [archive] = (await added.json()) as { id: string }[]
    expect((await request.delete(`${API}/api/v1/identity/assignments/${archive.id}?reason=e2e`, { headers: as(GOV) })).status()).toBe(204)
    expect((await request.get(`${API}/api/v1/blob-archive/jobs`, { headers: as(TOM) })).status()).toBe(403)

    // The platform administrator keeps everything.
    const admin = await (await request.get(`${API}/api/v1/me/entitlements`, { headers: as(GOV) })).json()
    expect(admin.modules).toHaveLength(6)
    expect((await request.get(`${API}/api/v1/copilot/overview`, { headers: as(GOV) })).status()).toBe(200)
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: Home and navigation show only RenSpace and Migration`, async ({ page }) => {
      await openAs(page, TOM, theme)
      const home = page.getByTestId('personal-home')
      await expect(home).toBeVisible()
      await expect(home.getByTestId('home-section-workspace')).toBeVisible()
      await expect(home.getByTestId('home-section-migration')).toBeVisible()
      for (const m of ['archive', 'copilot', 'agents', 'environments']) await expect(home.getByTestId(`home-section-${m}`)).toHaveCount(0)

      const nav = page.locator('[data-sidebar="content"]')
      await expect(nav).toBeVisible()
      if (theme === 'modern') {
        // Whole groups go when nothing in them is allowed; open the one that stays to check its items.
        for (const g of ['environments', 'agents', 'administration']) await expect(nav.getByTestId(`nav-group-${g}`)).toHaveCount(0)
        const ws = nav.getByTestId('nav-group-workspaces')
        if ((await ws.getAttribute('aria-expanded')) !== 'true') await ws.click()
      } else {
        for (const g of ['Power Platform', 'AI & Agents', 'Administration']) await expect(nav, g).not.toContainText(g)
      }
      await expect(nav).toContainText('Find & Request Access')
      if (theme === 'modern') {
        // Migrations sits in Operations since RenSpace V1; one group is open at a time.
        const ops = nav.getByTestId('nav-group-operations')
        if ((await ops.getAttribute('aria-expanded')) !== 'true') await ops.click()
      }
      await expect(nav).toContainText('Migrations')
      for (const hidden of ['Archive & Restore', 'AI Document Generator', 'Copilot', 'Create Environment', 'Create Agent',
                            'Templates', 'Policies', 'Identity, Roles & Licensing']) {
        await expect(nav, hidden).not.toContainText(hidden)
      }
    })

    test(`${theme}: an unassigned module can't be opened directly`, async ({ page }) => {
      await openAs(page, TOM, theme, 'archive-restore')
      await expect(page.getByText('Not part of your RENORYS services')).toBeVisible()
    })
  }
})
