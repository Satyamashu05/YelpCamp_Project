// Playwright configuration for the YelpCamp end-to-end test suite.
//
// The suite starts its own copy of the app on TEST_PORT against a separate
// test database, so running tests never touches development data.
// Start the database first with `npm run db:test:up` (see docker-compose.yml).
// MapTiler and Cloudinary are replaced by stand-ins (tests/support/service-stubs.js),
// so no API keys are needed.
// With COVERAGE=1 (npm run test:coverage) the server records V8 code coverage.

const path = require('node:path');
const { defineConfig, devices } = require('@playwright/test');
const {
    TEST_PORT, TEST_DB_URL, STUB_CONTROL_PORT, WEBKIT_PROXY_PORT, BASE_URL, WEBKIT_BASE_URL
} = require('./tests/support/env');

const API_TESTS = /.*\.api\.spec\.js$/;
const COVERAGE_DIR = process.env.COVERAGE ? path.join(__dirname, 'coverage', 'tmp') : null;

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
        // Browser tests: everything except *.api.spec.js, in three engines.
        { name: 'chromium', testIgnore: API_TESTS, use: { ...devices['Desktop Chrome'] } },
        { name: 'firefox', testIgnore: API_TESTS, use: { ...devices['Desktop Firefox'] } },
        // WebKit goes through a proxy that works around defect D26 (tests/support/webkit-proxy.js).
        { name: 'webkit', testIgnore: API_TESTS, use: { ...devices['Desktop Safari'], baseURL: WEBKIT_BASE_URL } },

        // Request-level tests (*.api.spec.js) send HTTP requests straight to the
        // server and open no browser, so they run once instead of per browser.
        { name: 'api', testMatch: API_TESTS }
    ],

    webServer: [
        {
            command: 'node --require ./tests/support/graceful-exit.js --require ./tests/support/service-stubs.js app.js',
            url: BASE_URL,
            // A reused server would not record coverage for this run.
            reuseExistingServer: !process.env.CI && !COVERAGE_DIR,
            timeout: 180_000,
            // Stop with SIGTERM so the server exits normally (graceful-exit.js).
            gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
            stdout: 'ignore',
            stderr: 'pipe',
            env: {
                NODE_ENV: 'test',
                PORT: String(TEST_PORT),
                DB_URL: TEST_DB_URL,
                STUB_CONTROL_PORT: String(STUB_CONTROL_PORT),
                ...(COVERAGE_DIR ? { NODE_V8_COVERAGE: COVERAGE_DIR } : {})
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
