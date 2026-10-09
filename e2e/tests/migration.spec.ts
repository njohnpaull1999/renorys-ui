import { expect, test, type Page, type Request } from '@playwright/test'

/**
 * Starts a real SharePoint migration from the Migrations page and waits, on
 * Migration history, for the engine to finish it.
 *
 * This writes real content into a real SharePoint site, so it only runs when
 * told exactly what to copy where:
 *
 *   MIGRATION_SOURCE_URL     SharePoint site whose Documents library is copied
 *   MIGRATION_WORKSPACE_ID   governed workspace to copy into
 *   MIGRATION_DEST_FOLDER    folder in the destination (default "Migrated via UI")
 *   MIGRATION_EXPECT_FILES   optional: number of files the source should yield
 *
 * Without the first two it is skipped, so a plain `playwright test` never
 * touches a tenant.
 */

const API_URL = process.env.API_URL ?? 'http://localhost:8000'
const SOURCE_URL = process.env.MIGRATION_SOURCE_URL
const WORKSPACE_ID = process.env.MIGRATION_WORKSPACE_ID
const DEST_FOLDER = process.env.MIGRATION_DEST_FOLDER ?? 'Migrated via UI'
const EXPECT_FILES = process.env.MIGRATION_EXPECT_FILES

const TERMINAL = ['Succeeded', 'PartiallySucceeded', 'Failed', 'Cancelled']

function recordApiCalls(page: Page): string[] {
  const calls: string[] = []
  page.on('request', (request: Request) => {
    const url = request.url()
    if (url.startsWith(API_URL)) calls.push(`${request.method()} ${url.slice(API_URL.length)}`)
  })
  return calls
}

test.describe('migrations', () => {
  test.skip(!SOURCE_URL || !WORKSPACE_ID, 'set MIGRATION_SOURCE_URL and MIGRATION_WORKSPACE_ID')

  test('a migration started from the UI runs to completion', async ({ page }) => {
    test.setTimeout(15 * 60_000)
    const calls = recordApiCalls(page)
    const displayName = `UI migration ${Date.now()}`

    await page.goto('/')
    await page.getByRole('button', { name: 'Migrations', exact: true }).first().click()
    await expect(page.getByRole('heading', { name: 'New Migration' })).toBeVisible()

    // Migrations opens on a choice of migration type; the form comes after
    // Continue.
    await page.getByTestId('migration-type-sharepoint').click()
    const form = page.getByRole('form', { name: 'New migration' })
    await form.locator('input[name="displayName"]').fill(displayName)
    await form.locator('input[name="sourceSiteUrl"]').fill(SOURCE_URL!)
    // The destination list only offers workspaces with a provisioned site;
    // waiting for the option proves the new site is one of them.
    const destination = form.locator('select[name="destinationWorkspaceId"]')
    await expect(destination.locator(`option[value="${WORKSPACE_ID}"]`)).toHaveCount(1)
    await destination.selectOption(WORKSPACE_ID!)
    // The destination is picked in a library tree; the new subfolder field names a folder under it.
    await form.locator('input[name="destinationNewFolder"]').fill(DEST_FOLDER)
    await page.screenshot({ path: 'test-results/migration-form.png', fullPage: true })
    await form.getByRole('button', { name: 'Start migration' }).click()

    // A successful start moves to Migration history and marks the new row.
    await expect(form).toHaveCount(0)
    expect(calls).toContain('POST /api/v1/migrations')
    await expect(page.getByRole('heading', { name: 'Migration history' })).toBeVisible()
    await expect(page.getByTestId('migration-started')).toContainText(displayName)

    const row = page.getByTestId('migration-row').filter({ hasText: displayName })
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('data-highlighted', 'true')
    const status = row.getByTestId('migration-status')

    // The panel polls on its own while anything is in flight; no reloads.
    await expect
      .poll(async () => (await status.getAttribute('data-status')) ?? '', {
        timeout: 14 * 60_000,
        intervals: [5_000],
        message: 'migration should reach a terminal status',
      })
      .toMatch(new RegExp(`^(${TERMINAL.join('|')})$`))
    await page.screenshot({ path: 'test-results/migration-finished.png', fullPage: true })

    await expect(status).toHaveAttribute('data-status', 'Succeeded')
    const progress = row.getByTestId('migration-progress')
    if (EXPECT_FILES) {
      await expect(progress).toContainText(`${EXPECT_FILES} / ${EXPECT_FILES} files`)
    }
    await expect(progress).not.toContainText('failed')
  })
})
