import { test } from '@playwright/test'
const pages = ['Home', 'Templates', 'Policies', 'Certifications', 'Recertify & Renew', 'Migrations']
test('after', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.waitForTimeout(1500)
  for (const [i, name] of pages.entries()) {
    await page.getByRole('button', { name, exact: true }).first().click()
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${process.env.OUT}/after/${i}-${name.replace(/[ &]/g, '')}.png` })
  }
})
