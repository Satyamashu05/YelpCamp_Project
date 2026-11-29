// COMPAT: browser compatibility checks.
//
// COMPAT-01 talks to the app directly at BASE_URL, without the WebKit proxy,
// to check that the app works over plain HTTP in every browser. It is expected
// to fail in WebKit because of defect D26; see tests/support/webkit-proxy.js.

const { test, expect, USERS } = require('../support/fixtures');
const { BASE_URL } = require('../support/env');
const { fillLoginForm } = require('../support/ui');

test('COMPAT-01 over plain HTTP, stylesheets, scripts and forms all work',
    {
        annotation: [
            { type: 'defect', description: 'D26 upgrade-insecure-requests breaks WebKit over HTTP' },
            { type: 'webkit-proxy', description: 'off' }
        ]
    },
    async ({ page }) => {
        const failed = [];
        page.on('requestfailed', request => {
            if (new URL(request.url()).hostname === 'localhost') {
                failed.push(`${request.method()} ${request.url()} (${request.failure()?.errorText})`);
            }
        });

        await page.goto(`${BASE_URL}/login`);
        await fillLoginForm(page, USERS.owner);
        await expect(page, 'login form submitted over HTTP').toHaveURL(`${BASE_URL}/campgrounds`);
        expect(failed, 'requests to the app that failed').toEqual([]);
    });
