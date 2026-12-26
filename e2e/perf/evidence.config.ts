import base from '../playwright.config'

// Evidence runs only: the specs in this folder, with the suite's settings.
export default { ...base, testDir: '.', testIgnore: [], testMatch: /access-display-evidence\.spec\.ts/ }
