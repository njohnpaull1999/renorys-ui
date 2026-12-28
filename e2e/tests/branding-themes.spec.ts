import { expect, test } from '@playwright/test'

/**
 * Branding refinement (28 Dec 2026): one RENORYS brand block in all four themes. The original blue shield
 * everywhere (no golden shield), the clean lettering, the chevron and tagline in the theme's accent, the same
 * proportions and spacing. Screenshots of each theme's navigation header and Home for comparison.
 */
const GOV = 'gov.admin@cloudaventa.onmicrosoft.com'
const THEMES = ['classic', 'modern', 'signature-light', 'signature-dark'] as const
const SHOTS = 'test-results/branding'

for (const theme of THEMES) {
  test(`brand block (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('polaris-ui-theme', t), theme)
    await page.route('**/api/v1/**', (route) =>
      route.continue({ headers: { ...route.request().headers(), 'x-polaris-user': GOV } }),
    )
    await page.goto('/?view=home')
    const brand = page.getByTestId('renorys-brand')
    await expect(brand).toBeVisible({ timeout: 60_000 })
    await expect(brand).toContainText('RENORYS')
    await expect(brand).toContainText('CREATE. GOVERN. PROTECT.')
    // The original blue shield in every theme; the golden one is no longer used.
    const shield = brand.locator('img').first()
    await expect(shield).toHaveAttribute('src', /mark-dark/)
    await expect(page.locator('img[src*="mark-gold"]')).toHaveCount(0)
    // The same proportions in every theme.
    const box = await shield.boundingBox()
    expect(Math.round(box!.height)).toBe(40)
    await page.waitForLoadState('networkidle')
    await brand.screenshot({ path: `${SHOTS}/${theme}-brand.png` })
    await page.screenshot({ path: `${SHOTS}/${theme}-home.png` })
  })
}
