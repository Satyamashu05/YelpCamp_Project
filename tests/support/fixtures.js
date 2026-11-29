// Shared Playwright fixtures. Test files import `test` and `expect` from here
// instead of from @playwright/test:
//
//   const { test, expect } = require('../support/fixtures');
//
// Every test then automatically gets:
//   - a freshly seeded database (see db.js) and healthy service stand-ins
//   - a check of the database invariants after the test (I1-I8 in db.js);
//     a violation fails the test
//   - a record of browser errors, attached to the report when there are any
//
// Fixtures a test can ask for:
//   seed        the seeded users, campgrounds and review, with their ids
//   loginAs     await loginAs('owner')  logs the page's browser context in
//   pageErrors  uncaught script errors and console errors seen so far
//   newContext  await newContext()  a separate browser for a second user
//
// A test that is known to expose a defect names it in an annotation, so the
// failure in the report points to the bug report:
//   test('...', { annotation: { type: 'defect', description: 'D04' } }, async () => { ... })
//
// A test whose setup deliberately breaks an invariant can opt out:
//   test.info().annotations.push({ type: 'invariants', description: 'off' });
//
// WebKit runs through a proxy that works around defect D26 (see
// tests/support/webkit-proxy.js). Each WebKit test is annotated "workaround"
// so the report says so, unless it talks to the app directly and says:
//   { annotation: { type: 'webkit-proxy', description: 'off' } }

const base = require('@playwright/test');
const { BASE_URL } = require('./env');
const { USERS, models, resetAndSeed, checkInvariants, disconnect } = require('./db');
const { resetStubs, configureStubs, stubState } = require('./stubs');

const test = base.test.extend({
    // Note the WebKit workaround in the report.
    workaroundNote: [async ({ browserName, baseURL }, use, testInfo) => {
        const proxyOff = testInfo.annotations.some(a => a.type === 'webkit-proxy' && a.description === 'off');
        if (browserName === 'webkit' && baseURL !== BASE_URL && !proxyOff) {
            testInfo.annotations.push({
                type: 'workaround',
                description: 'D26: WebKit runs through a proxy that removes upgrade-insecure-requests'
            });
        }
        await use();
    }, { auto: true }],

    // Opens an extra browser context (a second user) with the same settings as
    // the main page. Closed automatically after the test.
    newContext: async ({ browser, baseURL }, use) => {
        const contexts = [];
        await use(async (options = {}) => {
            const context = await browser.newContext({ baseURL, ...options });
            contexts.push(context);
            return context;
        });
        for (const context of contexts) await context.close();
    },

    // Close the database connection when the worker finishes.
    dbConnection: [async ({}, use) => {
        await use();
        await disconnect();
    }, { scope: 'worker', auto: true }],

    seed: [async ({}, use) => {
        await resetStubs();
        await use(await resetAndSeed());
    }, { auto: true }],

    invariants: [async ({ seed }, use, testInfo) => {
        await use();
        const off = testInfo.annotations.some(a => a.type === 'invariants' && a.description === 'off');
        if (off || testInfo.status === 'skipped') return;
        const { files } = await stubState();
        const violations = await checkInvariants(files);
        if (violations.length) {
            throw new Error(`Database invariants violated after the test:\n  ${violations.join('\n  ')}`);
        }
    }, { auto: true }],

    pageErrors: [async ({ page }, use, testInfo) => {
        const errors = [];
        page.on('pageerror', err => errors.push({ kind: 'uncaught', message: err.message, url: page.url() }));
        page.on('console', msg => {
            if (msg.type() === 'error') errors.push({ kind: 'console', message: msg.text(), url: page.url() });
        });
        await use(errors);
        if (errors.length) {
            await testInfo.attach('browser-errors.json', {
                body: JSON.stringify(errors, null, 2),
                contentType: 'application/json'
            });
        }
    }, { auto: true }],

    loginAs: async ({ page }, use) => {
        await use(async who => {
            const user = typeof who === 'string' ? USERS[who] : who;
            const response = await page.request.post('/login', {
                form: { username: user.username, password: user.password }
            });
            if (new URL(response.url()).pathname === '/login') {
                throw new Error(`Login failed for "${user.username}"`);
            }
        });
    }
});

module.exports = { test, expect: base.expect, USERS, models, configureStubs, stubState, resetStubs };
