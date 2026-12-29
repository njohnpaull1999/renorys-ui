import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * Access policies (26 Dec 2026): information barriers, workspace creation restrictions and initial
 * governance approvals, configured by a Service Administrator in Settings (both themes), and the
 * barrier refusing a nested group. Every configuration is put back to empty afterwards.
 * Local demo groups: IT-UniquePermission-DemoGroup > IT-FranceUsers > IT-Paris-Team (Amara, James).
 */

const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com'
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com' // owns GA-ProjectAtlas-CONF
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com' // in IT-Paris-Team
const PARIS = '0d3e0000-0000-4000-8000-000000000003'
const FRANCE = '0d3e0000-0000-4000-8000-000000000002'
const WHY = 'End-to-end test of the access policies.'

const as = (upn: string) => ({ 'x-polaris-user': upn })

async function openAs(page: Page, upn: string, theme: 'modern' | 'classic', section = 'information-barriers') {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(upn) } }))
  await page.goto(`/?view=settings&section=${section}`)
}

async function clear(request: APIRequestContext) {
  const headers = as(GOV)
  await request.put(`${API}/api/v1/governance/information-barriers`, { headers, data: { segments: [], barriers: [], reason: WHY } })
  await request.put(`${API}/api/v1/governance/creation-restrictions`, { headers, data: { rules: [], reason: WHY } })
  await request.put(`${API}/api/v1/governance/initial-approvals`, { headers, data: { rules: [], reason: WHY } })
}

test.describe('access policies', () => {
  test.skip(!!process.env.PRODUCTION, 'local demo identities only')
  test.beforeEach(async ({ request }) => clear(request))
  test.afterEach(async ({ request }) => clear(request))

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: a Service Administrator sets up an information barrier in Settings`, async ({ page }) => {
      await openAs(page, GOV, theme)
      const ib = page.getByTestId('information-barriers')
      await expect(ib).toContainText('No segments')
      // The other two are their own sections in the Settings navigation.
      await expect(page.getByTestId('settings-nav-creation-restrictions')).toBeVisible()
      await expect(page.getByTestId('settings-nav-initial-approvals')).toBeVisible()

      for (const [name, search, group] of [['Paris', 'Paris', 'IT-Paris-Team'], ['GA Legal', 'Legal', 'Legal Reviewers']]) {
        await ib.getByRole('button', { name: 'Add segment' }).click()
        const seg = ib.getByTestId('barrier-segment').last()
        await seg.getByLabel('Segment name').fill(name)
        await seg.getByRole('combobox').fill(search)
        await page.getByRole('option', { name: new RegExp(group) }).first().click()
        await expect(seg).toContainText(group)
      }
      // Divisions: a multi-select dropdown; the chosen ones show as blue badges.
      const gaLegal = ib.getByTestId('barrier-segment').last()
      await gaLegal.getByRole('button', { name: 'Divisions of GA Legal' }).click()
      await page.getByRole('menuitemcheckbox', { name: 'Global Advisory (GA)' }).click()
      await page.keyboard.press('Escape')
      await expect(gaLegal.getByTestId('division-badge')).toHaveText(['GA · Global Advisory'])
      await expect(gaLegal.getByTestId('division-badge')).toHaveClass(/bg-blue-100/)
      await expect(ib.getByTestId('barrier-segment').first().getByTestId('division-badge')).toHaveCount(0)
      await expect(ib.getByRole('table', { name: 'Information barrier segments' }).getByRole('columnheader'))
        .toHaveText(['Segment Name', 'Entra Security Group', 'Associated Divisions', 'Remove'])
      await ib.getByRole('button', { name: 'Add barrier' }).click()
      await ib.getByLabel('First segment').selectOption({ label: 'Paris' })
      await ib.getByLabel('Second segment').selectOption({ label: 'GA Legal' })
      await ib.getByLabel('Reason for changing information barriers').fill(WHY)
      await ib.getByRole('button', { name: 'Save' }).click()
      await expect(ib.getByRole('status')).toContainText('Saved')
      // The matrix follows the save: Paris (no division) is blocked from GA; everyone else is allowed.
      const matrix = ib.getByTestId('barrier-matrix')
      await expect(matrix.getByRole('columnheader')).toHaveText(['User group', 'GA workspace', 'Other divisions'])
      await expect(matrix.getByRole('row', { name: /Paris/ }).locator('[data-cell]')).toHaveText(['Blocked', 'Allowed'])
      await expect(matrix.getByRole('row', { name: /GA Legal/ }).locator('[data-cell]')).toHaveText(['Allowed', 'Allowed'])

      await page.reload()
      const again = page.getByTestId('information-barriers')
      await expect(again.getByTestId('barrier-segment')).toHaveCount(2)
      await expect(again.getByTestId('barrier-pair')).toHaveCount(1)
      // Sections in the agreed order: segments, rules, then the effective matrix.
      await expect(again.locator('h3')).toHaveText(
        ['Information Barrier Segments', 'Information Barrier Rules', 'Effective Information Barrier Matrix'])
    })

    test(`${theme}: the barrier matrix is drawn from the saved configuration`, async ({ page, request }) => {
      // GA Bankers ↔ FA and GA Bankers ↔ RBN; FA and RBN compatible (local demo groups stand in).
      const put = await request.put(`${API}/api/v1/governance/information-barriers`, {
        headers: as(GOV),
        data: {
          segments: [
            { id: 'ga', name: 'GA Bankers', groupId: 'grp-deal-team', groupName: 'Deal Team', divisions: ['GA'] },
            { id: 'fa', name: 'FA', groupId: 'grp-finance-analysts', groupName: 'Finance Analysts', divisions: ['FA'] },
            { id: 'rbn', name: 'RBN', groupId: 'grp-legal-reviewers', groupName: 'Legal Reviewers', divisions: ['RBN'] },
          ],
          barriers: [{ a: 'ga', b: 'fa' }, { a: 'ga', b: 'rbn' }],
          reason: WHY,
        },
      })
      expect(put.status()).toBe(200)
      await openAs(page, GOV, theme)
      const matrix = page.getByTestId('barrier-matrix')
      await expect(matrix.getByRole('columnheader')).toHaveText(
        ['User group', 'GA workspace', 'FA workspace', 'RBN workspace', 'Other divisions'])
      const cells = (row: RegExp) => matrix.getByRole('row', { name: row }).locator('[data-cell]')
      await expect(cells(/GA Bankers/)).toHaveText(['Allowed', 'Blocked', 'Blocked', 'Allowed'])
      await expect(cells(/^FA/)).toHaveText(['Blocked', 'Allowed', 'Allowed', 'Allowed'])
      await expect(cells(/^RBN/)).toHaveText(['Blocked', 'Allowed', 'Allowed', 'Allowed'])
      await expect(cells(/Other users/)).toHaveText(['Allowed', 'Allowed', 'Allowed', 'Allowed'])
      await expect(matrix).toContainText('Allowed means subject to normal access and approval policies.')
      await expect(matrix.locator('[data-cell="blocked"]').first()).toHaveClass(/bg-red-100/)
      await expect(matrix.locator('[data-cell="allowed"]').first()).toHaveClass(/bg-emerald-100/)
    })

    test(`${theme}: someone who isn't a Service Administrator doesn't see the access policies`, async ({ page }) => {
      await openAs(page, TOM, theme)
      // Classic doesn't offer Settings to them at all, so wait for the page rather than a heading.
      await expect(page.getByRole('button', { name: 'Home' }).first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expect(page.getByTestId('information-barriers')).toHaveCount(0)
      await expect(page.getByTestId('creation-restrictions')).toHaveCount(0)
      await expect(page.getByTestId('initial-approvals')).toHaveCount(0)
    })
  }

  test('a group holding a barred member through nesting is refused on a GA workspace', async ({ request }) => {
    const put = await request.put(`${API}/api/v1/governance/information-barriers`, {
      headers: as(GOV),
      data: {
        segments: [
          { id: 'paris', name: 'Paris', groupId: PARIS, groupName: 'IT-Paris-Team', divisions: [] },
          { id: 'ga', name: 'GA Legal', groupId: 'grp-legal-reviewers', groupName: 'Legal Reviewers', divisions: ['GA'] },
        ],
        barriers: [{ a: 'paris', b: 'ga' }],
        reason: WHY,
      },
    })
    expect(put.status()).toBe(200)
    const refused = await request.post(`${API}/api/v1/workspaces/ws-atlas/access`, {
      headers: as(ELEANOR),
      data: { principalId: FRANCE, kind: 'group', role: 'Read' },
    })
    expect(refused.status()).toBe(409)
    expect((await refused.json()).detail).toContain('• Information Barrier: IT-FranceUsers contains 2 members of Paris')
    const owner = await request.post(`${API}/api/v1/workspaces/ws-atlas/changes`, {
      headers: as(ELEANOR),
      data: { kind: 'owner-add', subject: 'amara.okafor@cloudaventa.onmicrosoft.com', justification: 'Joining the engagement next month.' },
    })
    expect(owner.status()).toBe(409)
    expect((await owner.json()).detail).toContain('Business Owner responsibility')
  })

  test('both restrictions are named when both apply (FA External Collaboration workspace)', async ({ request }) => {
    // Paris is barred from FA, and may not access External Collaboration workspaces whatever the division.
    await request.put(`${API}/api/v1/governance/information-barriers`, {
      headers: as(GOV),
      data: {
        segments: [
          { id: 'paris', name: 'Paris', groupId: PARIS, groupName: 'IT-Paris-Team', divisions: [] },
          { id: 'fa', name: 'FA', groupId: 'grp-finance-analysts', groupName: 'Finance Analysts', divisions: ['FA'] },
        ],
        barriers: [{ a: 'paris', b: 'fa' }],
        reason: WHY,
      },
    })
    const r = await request.put(`${API}/api/v1/governance/creation-restrictions`, {
      headers: as(GOV),
      data: { rules: [{ groupId: PARIS, groupName: 'IT-Paris-Team', workspaceTypes: [], accessTypes: ['External Collaboration'] }], reason: WHY },
    })
    expect((await r.json()).rules[0].accessTypes).toEqual(['External Collaboration'])
    const owner = await request.post(`${API}/api/v1/workspaces/ws-meridian/changes`, {   // FA, External Collaboration
      headers: as(JAMES),
      data: { kind: 'owner-add', subject: 'amara.okafor@cloudaventa.onmicrosoft.com', justification: 'Joining the engagement next month.' },
    })
    expect(owner.status()).toBe(409)
    const detail: string = (await owner.json()).detail
    expect(detail).toContain('Access blocked — Governance policy violation')
    expect(detail).toContain('• Information Barrier:')
    expect(detail).toContain('• Workspace template restriction: IT-Paris-Team members are restricted from accessing External Collaboration workspaces.')
    expect(detail).toContain('Business Owner responsibility cannot be given.')
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: a refusal naming both restrictions is laid out in the workspace access panel`, async ({ page, request }) => {
      await request.put(`${API}/api/v1/governance/information-barriers`, {
        headers: as(GOV),
        data: {
          segments: [
            { id: 'paris', name: 'Paris', groupId: PARIS, groupName: 'IT-Paris-Team', divisions: [] },
            { id: 'ga', name: 'GA Legal', groupId: 'grp-legal-reviewers', groupName: 'Legal Reviewers', divisions: ['GA'] },
          ],
          barriers: [{ a: 'paris', b: 'ga' }],
          reason: WHY,
        },
      })
      await request.put(`${API}/api/v1/governance/creation-restrictions`, {
        headers: as(GOV),
        data: { rules: [{ groupId: PARIS, groupName: 'IT-Paris-Team', workspaceTypes: [], accessTypes: ['GADD Deal Site'] }], reason: WHY },
      })
      await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
      await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...as(ELEANOR) } }))
      await page.goto('/?view=manage-workspace')
      await page.getByRole('button', { name: /GA-ProjectAtlas-CONF/ }).first().click()
      const add = page.getByTestId('add-internal-access')
      await add.getByRole('combobox', { name: 'Person or group to add' }).fill('France')
      await page.getByRole('option', { name: /IT-FranceUsers/ }).click()
      await add.getByRole('button', { name: 'Read', exact: true }).click()
      await add.getByRole('button', { name: 'Add', exact: true }).click()
      const box = page.getByTestId('policy-violation')
      await expect(box).toContainText('Access blocked — Governance policy violation')
      await expect(box).toContainText('Group: IT-FranceUsers')
      await expect(box).toContainText('Workspace: GA-ProjectAtlas-CONF')
      await expect(box.getByTestId('policy-violation-item')).toHaveCount(2)
      await expect(box.getByTestId('policy-violation-item').first()).toContainText('Information Barrier:')
      await expect(box.getByTestId('policy-violation-item').last()).toContainText('Workspace template restriction:')
      await expect(box).toContainText('Access cannot be granted.')
    })

    test(`${theme}: creation and access restrictions are shown side by side in Settings`, async ({ page, request }) => {
      await request.put(`${API}/api/v1/governance/creation-restrictions`, {
        headers: as(GOV),
        data: { rules: [{ groupId: PARIS, groupName: 'IT-Paris-Team', workspaceTypes: ['External Collaboration'], accessTypes: ['External Collaboration'] }], reason: WHY },
      })
      await openAs(page, GOV, theme, 'creation-restrictions')
      const panel = page.getByTestId('creation-restrictions')
      await expect(panel.getByRole('heading', { name: 'Workspace creation and access restrictions' })).toBeVisible()
      await expect(panel.getByRole('columnheader')).toHaveText(['Entra Security Group', 'Can’t create', 'Can’t access', 'Remove'])
      await expect(panel.getByTestId('create-type-badge')).toHaveText(['External Collaboration'])
      await expect(panel.getByTestId('access-type-badge')).toHaveText(['External Collaboration'])
    })
  }

  test('creation restrictions and initial approvals are saved and read back', async ({ request }) => {
    const r = await request.put(`${API}/api/v1/governance/creation-restrictions`, {
      headers: as(GOV),
      data: { rules: [{ groupId: PARIS, groupName: 'IT-Paris-Team', workspaceTypes: ['External Collaboration'] }], reason: WHY },
    })
    expect(r.status()).toBe(200)
    const mine = await (await request.get(`${API}/api/v1/me/creation-restrictions`, { headers: as(JAMES) })).json()
    expect(Object.keys(mine.blocked)).toEqual(['External Collaboration'])
    const tom = await (await request.get(`${API}/api/v1/me/creation-restrictions`, { headers: as(TOM) })).json()
    expect(tom.blocked).toEqual({})
    expect((await request.put(`${API}/api/v1/governance/creation-restrictions`, {
      headers: as(TOM), data: { rules: [], reason: WHY },
    })).status()).toBe(403)

    const i = await request.put(`${API}/api/v1/governance/initial-approvals`, {
      headers: as(GOV),
      data: { rules: [{ division: 'WM', workspaceType: null, groupId: PARIS, groupName: 'IT-Paris-Team' }], reason: WHY },
    })
    expect(i.status()).toBe(200)
    expect((await i.json()).rules).toEqual([{ division: 'WM', workspaceType: null, groupId: PARIS, groupName: 'IT-Paris-Team' }])
  })
})
