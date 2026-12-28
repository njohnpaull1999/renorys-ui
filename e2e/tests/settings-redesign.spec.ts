import { expect, test, type Page } from '@playwright/test'

/**
 * Administration › Settings redesign (S1–S5, 28 Dec 2026): one section at a time from the page's own
 * navigation, in all four themes; section Save and Discard; the unsaved-changes warning on changing
 * section and on the main navigation; Controlled Ownership showing and saving the real configuration
 * without converting any workspace; and Settings for Service Administrators only, in the interface, by
 * direct address and through the API. Everything changed is put back.
 */
const API = process.env.API_URL ?? 'http://localhost:8000'
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com' // Service Administrator
const TOM = 'tom.beckett@cloudaventa.onmicrosoft.com' // not a Service Administrator
const ELEANOR = 'eleanor.vance@cloudaventa.onmicrosoft.com' // Business Owner
const JAMES = 'james.whitfield@cloudaventa.onmicrosoft.com' // ordinary user
const SHOTS = 'test-results/settings-redesign'
const THEMES = ['modern', 'classic', 'signature-light', 'signature-dark'] as const
const headers = (upn: string) => ({ 'x-polaris-user': upn })

async function as(page: Page, upn: string, theme: (typeof THEMES)[number]) {
  await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
  await page.route('**/api/v1/**', (route) => route.continue({ headers: { ...route.request().headers(), ...headers(upn) } }))
}

const SECTIONS = [
  'workspace-requests', 'controlled-ownership', 'information-barriers', 'creation-restrictions', 'initial-approvals',
  'access-requests', 'workspace-renewal', 'guest-lifecycle', 'locking', 'guest-access', 'archive-migration',
  'tenant-sync', 'connection', 'display',
]

const CONFIG_READS = [
  '/governance/features', '/governance/approval-override', '/governance/lock-settings', '/governance/auto-approval',
  '/governance/certification-demo', '/governance/m365-archive-mode', '/governance/blob-archive-mode',
  '/governance/migration-mode', '/governance/governance-approval-templates', '/governance/information-barriers',
  '/governance/creation-restrictions', '/governance/initial-approvals', '/governance/tenant-sync',
  '/governance/settings', '/governance/controlled-ownership', '/lifecycle-policy',
]

test.describe('Settings redesign', () => {
  for (const theme of THEMES) {
    test(`${theme}: one section at a time, from the Settings navigation`, async ({ page }) => {
      test.setTimeout(180_000)
      await as(page, GOV, theme)
      await page.setViewportSize({ width: 1440, height: 1000 })
      await page.goto('/?view=settings')
      const nav = page.getByTestId('settings-nav')
      await expect(nav).toBeVisible({ timeout: 60_000 })
      for (const id of SECTIONS) await expect(nav.getByTestId(`settings-nav-${id}`)).toBeVisible()
      // No Theme in Service Administration Settings (S4); the account menu keeps it.
      await expect(page.getByRole('group', { name: 'Theme' })).toHaveCount(0)
      // Only the chosen section shows, and the address names it.
      await nav.getByTestId('settings-nav-controlled-ownership').click()
      await expect(page.getByTestId('settings-section-title')).toHaveText('Controlled Ownership')
      await expect(nav.getByTestId('settings-nav-controlled-ownership')).toHaveAttribute('aria-current', 'page')
      await expect(page.getByTestId('controlled-ownership')).toBeVisible()
      await expect(page.getByTestId('lock-settings')).toHaveCount(0)
      expect(page.url()).toContain('section=controlled-ownership')
      await page.screenshot({ path: `${SHOTS}/${theme}-controlled-ownership.png`, fullPage: true })
      // A reload reopens it.
      await page.reload()
      await expect(page.getByTestId('settings-section-title')).toHaveText('Controlled Ownership', { timeout: 60_000 })
      for (const id of ['workspace-requests', 'workspace-renewal', 'archive-migration', 'connection']) {
        await page.getByTestId(`settings-nav-${id}`).click()
        await expect(page.getByTestId(`settings-section-${id}`)).toBeVisible()
        await page.screenshot({ path: `${SHOTS}/${theme}-${id}.png`, fullPage: true })
      }
    })
  }

  test('narrow screens choose the section from a drop-down', async ({ page }) => {
    await as(page, GOV, 'modern')
    await page.setViewportSize({ width: 760, height: 1000 })
    await page.goto('/?view=settings')
    const select = page.getByTestId('settings-section-select')
    await expect(select).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('settings-nav')).toBeHidden()
    await select.selectOption('locking')
    await expect(page.getByTestId('settings-section-title')).toHaveText('Locking & Service Desk')
    await page.screenshot({ path: `${SHOTS}/narrow.png`, fullPage: true })
  })

  for (const theme of ['modern', 'classic'] as const) {
    test(`${theme}: unsaved changes ask before changing section or page; Discard puts the values back`, async ({ page }) => {
      test.setTimeout(120_000)
      await as(page, GOV, theme)
      await page.goto('/?view=settings&section=access-requests')
      const expiry = page.getByTestId('setting-access-request-expiry')
      await expect(expiry).toBeVisible({ timeout: 60_000 })
      const before = await expiry.inputValue()
      await expect(page.getByTestId('section-save')).toBeDisabled()
      await expiry.selectOption(before === '14' ? '60' : '14')
      await expect(page.getByTestId('section-save')).toBeEnabled()
      await expect(page.getByTestId('settings-nav-access-requests').getByLabel('Unsaved changes')).toBeVisible()

      // Changing section: Stay keeps the draft.
      await page.getByTestId('settings-nav-locking').click()
      const dialog = page.getByTestId('unsaved-changes-dialog')
      await expect(dialog).toContainText('Access requests & approvals')
      await page.screenshot({ path: `${SHOTS}/${theme}-unsaved-dialog.png` })
      await dialog.getByTestId('unsaved-stay').click()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByTestId('settings-section-title')).toHaveText('Access requests & approvals')
      await expect(expiry).not.toHaveValue(before)

      // The main navigation asks too.
      await page.getByRole('button', { name: 'Home' }).first().click()
      await expect(dialog).toBeVisible()
      await dialog.getByTestId('unsaved-stay').click()
      await expect(page.getByTestId('settings-page')).toBeVisible()

      // Discard puts the saved value back; nothing was saved.
      await page.getByTestId('section-discard').click()
      await expect(expiry).toHaveValue(before)
      await expect(page.getByTestId('section-save')).toBeDisabled()
      const saved = await page.request.get(`${API}/api/v1/governance/features`, { headers: headers(GOV) })
      expect(String(((await saved.json()) as { accessRequestExpiryDays: number }).accessRequestExpiryDays)).toBe(before)

      // Discard and leave.
      await expiry.selectOption(before === '14' ? '60' : '14')
      await page.getByTestId('settings-nav-locking').click()
      await dialog.getByTestId('unsaved-discard').click()
      await expect(page.getByTestId('settings-section-title')).toHaveText('Locking & Service Desk')
      // Nothing is left unsaved, so moving on doesn't ask.
      await page.getByTestId('settings-nav-tenant-sync').click()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByTestId('settings-section-title')).toHaveText('Tenant sync')
    })
  }

  test('Controlled Ownership shows the saved configuration and saving converts no workspace', async ({ page, request }) => {
    test.setTimeout(120_000)
    const original = (await (await request.get(`${API}/api/v1/governance/controlled-ownership`, { headers: headers(GOV) })).json()) as {
      mode: string; templates: string[]; allDivisions: boolean; divisions: string[]; included: { key: string }[]
      exempt: { key: string; reason: string; approver: string; expires: string }[]; batchSize: number; controlled: unknown[]
    }
    await as(page, GOV, 'modern')
    await page.goto('/?view=settings&section=controlled-ownership')
    const co = page.getByTestId('controlled-ownership')
    await expect(co).toBeVisible({ timeout: 60_000 })
    await expect(co.getByTestId(`controlled-mode-${original.mode}`)).toBeChecked()
    await expect(co.getByTestId('controlled-batch-size')).toHaveValue(String(original.batchSize))
    await expect(co.getByTestId('controlled-count')).toHaveText(String(original.controlled.length))
    await expect(co.getByTestId('controlled-no-conversion')).toContainText('Saving never converts an existing workspace')
    // Templates without their own pilot can't be switched on.
    await expect(co.getByRole('checkbox', { name: 'GADD Deal Site' })).toBeDisabled()
    // Divisions: an explicit All divisions choice; chosen divisions show their chips only when picked.
    await expect(co.getByTestId(original.allDivisions ? 'controlled-all-divisions' : 'controlled-chosen-divisions')).toBeChecked()
    await co.getByTestId('controlled-chosen-divisions').check()
    await expect(co.getByTestId('controlled-divisions')).toBeVisible()
    await co.getByTestId('controlled-all-divisions').check()
    await expect(co.getByTestId('controlled-divisions')).toHaveCount(0)
    // Existing workspaces come from a searchable picker, not typed names.
    await co.getByTestId('controlled-exempt-picker').fill('a')
    await expect(page.getByTestId('workspace-option').first()).toBeVisible()
    await page.keyboard.press('Escape')
    await co.getByTestId('controlled-exempt-picker').fill('')

    const next = original.batchSize === 5 ? 6 : 5
    await co.getByTestId('controlled-batch-size').fill(String(next))
    await co.getByTestId('controlled-reason').fill('End-to-end check of the Controlled Ownership settings.')
    // Save waits for a preview of exactly this draft.
    await expect(co.getByTestId('controlled-preview-needed')).toBeVisible()
    await expect(co.getByTestId('controlled-save')).toBeDisabled()
    await co.getByTestId('controlled-preview').click()
    const impact = co.getByTestId('controlled-impact')
    await expect(impact).toBeVisible()
    await expect(impact.getByTestId('impact-converted')).toContainText('0 existing workspaces converted')
    await page.screenshot({ path: `${SHOTS}/modern-controlled-impact.png`, fullPage: true })
    await co.getByTestId('controlled-save').click()
    await expect(co.getByTestId('controlled-saved')).toContainText('No existing workspace was converted')
    await expect(co.getByTestId('controlled-count')).toHaveText(String(original.controlled.length))
    const audit = await request.get(`${API}/api/v1/audit?limit=20`, { headers: headers(GOV) })
    if (audit.ok()) expect(await audit.text()).toContain('changed the Controlled Ownership configuration')

    // Put it back.
    const put = await request.put(`${API}/api/v1/governance/controlled-ownership`, {
      headers: headers(GOV),
      data: {
        mode: original.mode, templates: original.templates, allDivisions: original.allDivisions, divisions: original.divisions,
        included: original.included.map((i) => i.key),
        exempt: original.exempt.map((e) => ({ workspace: e.key, reason: e.reason, approver: e.approver, expires: e.expires })),
        batchSize: original.batchSize, reason: 'End-to-end test: restoring the configuration.',
      },
    })
    expect(put.ok(), await put.text()).toBeTruthy()
  })

  test('the Policies page shows the lifecycle policy read-only and leads to Settings', async ({ page }) => {
    await as(page, GOV, 'modern')
    await page.goto('/?view=policies')
    const lp = page.getByTestId('lifecycle-policies')
    await expect(lp).toBeVisible({ timeout: 60_000 })
    await expect(lp.getByTestId('policy-save')).toHaveCount(0)
    await lp.getByTestId('policy-open-settings-workspace').click()
    await expect(page.getByTestId('settings-section-title')).toHaveText('Workspace renewal & recertification')
  })

  for (const [who, upn] of [['Workspace Administrator', TOM], ['Business Owner', ELEANOR], ['ordinary user', JAMES]] as const) {
    test(`a ${who} can't open Settings by direct address or read its configuration`, async ({ page, request }) => {
      await as(page, upn, 'modern')
      await page.goto('/?view=settings&section=controlled-ownership')
      await expect(page.getByRole('button', { name: 'Home' }).first()).toBeVisible({ timeout: 60_000 })
      await page.waitForLoadState('networkidle')
      await expect(page.getByTestId('settings-page')).toHaveCount(0)
      await expect(page.getByTestId('controlled-ownership')).toHaveCount(0)
      for (const path of CONFIG_READS) {
        const r = await request.get(`${API}/api/v1${path}`, { headers: headers(upn) })
        expect(r.status(), `${path} for ${who}`).toBe(403)
      }
      const put = await request.put(`${API}/api/v1/governance/controlled-ownership`, {
        headers: headers(upn), data: { mode: 'off', reason: 'Trying without being allowed to.' },
      })
      expect(put.status()).toBe(403)
      // The narrow read ordinary pages need: two flags, nothing else.
      const flags = await request.get(`${API}/api/v1/governance/runtime-flags`, { headers: headers(upn) })
      expect(flags.ok()).toBeTruthy()
      expect(Object.keys(await flags.json()).sort()).toEqual(['askPartnerDomains', 'enhancedGroupView'])
    })
  }
})
