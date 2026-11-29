// Playwright configuration for the YelpCamp end-to-end test suite.
//
// The suite starts its own copy of the app on TEST_PORT against a separate
// test database, so running tests never touches development data.
// Start the database first with `npm run db:test:up` (see docker-compose.yml).
// MapTiler and Cloudinary are replaced by stand-ins (tests/support/service-stubs.js),
// so no API keys are needed.

const { defineConfig, devices } = require('@playwright/test');
const {
    TEST_PORT, TEST_DB_URL, STUB_CONTROL_PORT, WEBKIT_PROXY_PORT, BASE_URL, WEBKIT_BASE_URL
} = require('./tests/support/env');

module.exports = defineConfig({
    testDir: './tests',

    // Tests share one database, so they run one at a time.
    fullyParallel: false,
    workers: 1,

    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    timeout: 30_000,
    expect: { timeout: 5_000 },

    reporter: [
        ['list'],
        ['html', { open: 'never', outputFolder: 'playwright-report' }],
        // Kept outside test-results/, which Playwright empties at the start of every run.
        ['json', { outputFile: 'reports/results.json' }]
    ],

    use: {
        baseURL: BASE_URL,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        video: 'retain-on-failure'
    },

    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
        { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
        // WebKit goes through a proxy that works around defect D26 (tests/support/webkit-proxy.js).
        { name: 'webkit', use: { ...devices['Desktop Safari'], baseURL: WEBKIT_BASE_URL } }
    ],

    webServer: [
        {
            command: 'node --require ./tests/support/service-stubs.js app.js',
            url: BASE_URL,
            reuseExistingServer: !process.env.CI,
            timeout: 180_000,
            stdout: 'ignore',
            stderr: 'pipe',
            env: {
                NODE_ENV: 'test',
                PORT: String(TEST_PORT),
                DB_URL: TEST_DB_URL,
                STUB_CONTROL_PORT: String(STUB_CONTROL_PORT)
            }
        },
        {
            command: 'node tests/support/webkit-proxy.js',
            url: WEBKIT_BASE_URL,
            reuseExistingServer: !process.env.CI,
            timeout: 180_000,
            env: { TEST_PORT: String(TEST_PORT), WEBKIT_PROXY_PORT: String(WEBKIT_PROXY_PORT) }
        }
    ]
});
