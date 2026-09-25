import { expect, test, type Page, type Request } from '@playwright/test'

/**
 * Checks the *deployed* frontend against the *deployed* API.
 *
 * The other suites run everything locally, which proves the code works but
 * says nothing about whether the two deployments are actually wired to each
 * other — that depends on a Vercel environment variable and a CORS allow-list,
 * neither of which is in this repository.
 *
 * Strictly read-only. It loads pages and reads diagnostics; it does not
 * provision anything. A scheduled test that created deal sites in the
 * environment someone demonstrates from would be its own problem.
 */

const WEB = process.env.PROD_WEB_URL ?? ''
const API = process.env.PROD_API_URL ?? ''

test.skip(!WEB, 'PROD_WEB_URL not set')

function recordApiCalls(page: Page): string[] {
  const calls: string[] = []
  page.on('request', (request: Request) => {
    if (API && request.url().startsWith(API)) {
      calls.push(`${request.method()} ${request.url().slice(API.length)}`)
    }
  })
  return calls
}

test.describe('deployed stack', () => {
  test('the deployed UI is talking to the deployed API', async ({ page }) => {
    const calls = recordApiCalls(page)
    await page.goto(WEB)

    await expect(
      page.getByRole('heading', { level: 1, name: /^(Good (morning|afternoon|evening)|Welcome back)/ }),
    ).toBeVisible()

    // These banners are the app saying it has nothing real to show.
    await expect(
      page.getByText('No governance service configured'),
    ).toHaveCount(0)
    await expect(
      page.getByText('Cannot reach the governance service'),
    ).toHaveCount(0)

    // The top-bar indicator reflects a live service, not demo or unreachable.
    const indicator = page.getByTestId('connection-indicator')
    await expect(indicator).toHaveAttribute('data-tone', 'live')

    // Cross-origin calls actually completed — this is the assertion that the
    // Vercel variable and the API's CORS allow-list agree in production.
    await expect
      .poll(() => calls.length, {
        message: 'the deployed UI made no calls to the deployed API',
      })
      .toBeGreaterThan(0)

    await page.screenshot({
      path: 'screenshots/prod-01-dashboard.png',
      fullPage: true,
    })
  })

  test('production diagnostics are green, on durable storage', async ({ page }) => {
    await page.goto(`${WEB.replace(/\/$/, '')}/diagnostics`)

    await expect(
      page.getByText('Connected to the governance service'),
    ).toBeVisible({ timeout: 60_000 })

    await expect(page.locator('[data-check][data-status="fail"]')).toHaveCount(0)
    await expect(page.locator('[data-check][data-status="pass"]')).toHaveCount(8)

    // The deployment is on Postgres, not silently fallen back to memory.
    await expect(page.locator('[data-fact="storage"]')).toContainText('durable')

    // And the provisioning write path is not armed. Asserted as "not live"
    // rather than "not configured" on purpose: credentials get deployed
    // before writes are enabled, so this must keep holding once an app
    // registration exists. What must never be true in this deployment is that
    // a provisioning run could reach a real tenant.
    await expect(
      page.locator('[data-fact="microsoft-graph"]'),
    ).not.toContainText('Live')

    await page.screenshot({
      path: 'screenshots/prod-02-diagnostics.png',
      fullPage: true,
    })
  })
})
