// Playwright configuration for the YelpCamp end-to-end test suite.
//
// The suite starts its own copy of the app on TEST_PORT against a separate
// test database, so running tests never touches development data.
// Start the database first with `npm run db:test:up` (see docker-compose.yml).

const { defineConfig, devices } = require('@playwright/test');

const TEST_PORT = process.env.TEST_PORT || 3001;
const TEST_DB_URL = process.env.TEST_DB_URL
    || 'mongodb://127.0.0.1:27018/yelp-camp-test';
const BASE_URL = `http://localhost:${TEST_PORT}`;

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
        ['json', { outputFile: 'test-results/results.json' }]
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
        { name: 'webkit', use: { ...devices['Desktop Safari'] } }
    ],

    webServer: {
        command: 'node app.js',
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        stdout: 'ignore',
        stderr: 'pipe',
        env: {
            NODE_ENV: 'test',
            PORT: String(TEST_PORT),
            DB_URL: TEST_DB_URL
        }
    }
});
