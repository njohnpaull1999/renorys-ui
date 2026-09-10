import { expect, test } from '@playwright/test'

/**
 * The connectivity page is what someone reaches for when the app looks broken,
 * so it has to work when everything else does — and say something useful when
 * it does not.
 */

test.describe('connectivity diagnostics', () => {
  test('reports a healthy connection and what each check proves', async ({ page }) => {
    await page.goto('/diagnostics')

    await expect(
      page.getByRole('heading', { name: 'Connectivity', level: 1 }),
    ).toBeVisible()

    await expect(
      page.getByText('Connected to the governance service'),
    ).toBeVisible({ timeout: 30_000 })

    // Every check settled green.
    const rows = page.locator('[data-check]')
    await expect(rows).toHaveCount(8)
    await expect(page.locator('[data-check][data-status="fail"]')).toHaveCount(0)
    await expect(page.locator('[data-check][data-status="pass"]')).toHaveCount(8)

    // The health facts come from the service, not from constants.
    await expect(page.locator('[data-fact="provisioner"]')).toContainText('mock')
    await expect(page.locator('[data-fact="environment"]')).toContainText('local')
    await expect(page.locator('[data-fact="microsoft-graph"]')).toContainText(
      'Not configured',
    )
    // CI runs the API against a real Postgres, so this must report durable
    // storage — an in-memory fallback here would mean the database silently
    // failed to attach.
    await expect(page.locator('[data-fact="storage"]')).toContainText('durable')

    // The name-composition check proves the server derives governed names —
    // if the UI were composing it locally, this row would not exist.
    await expect(page.locator('[data-check="preview"]')).toContainText(
      'GA-ConnectivityCheck-CONF',
    )
    await expect(page.locator('[data-check="health"]')).toContainText(
      'provisioner mock',
    )

    await page.screenshot({ path: 'screenshots/07-diagnostics.png', fullPage: true })
  })

  test('re-runs on demand', async ({ page }) => {
    await page.goto('/diagnostics')
    await expect(
      page.getByText('Connected to the governance service'),
    ).toBeVisible({ timeout: 30_000 })

    await page.getByRole('button', { name: 'Run checks again' }).click()
    await expect(page.locator('[data-check][data-status="pass"]')).toHaveCount(8, {
      timeout: 30_000,
    })
  })

  test('is reachable from the top bar on every screen', async ({ page }) => {
    await page.goto('/')

    // The environment chip reflects the live service rather than a hardcoded
    // label, and is the route into the checks.
    const indicator = page.getByTestId('connection-indicator')
    await expect(indicator).toBeVisible()
    await expect(indicator).toHaveAttribute('data-tone', 'live')
    await expect(indicator).toContainText('mock')

    await indicator.click()
    await expect(
      page.getByRole('heading', { name: 'Connectivity', level: 1 }),
    ).toBeVisible()
  })
})
