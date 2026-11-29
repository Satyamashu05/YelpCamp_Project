// SENT: console-error sentinel. Runs in all three browsers.
//
// A page can look right while one of its scripts has crashed; no functional
// assertion notices, but whatever that script should have done (validation,
// a file list, a map) silently stops. Each test opens one page and fails if
// the page raised an uncaught script error or logged a console error, such as
// a Content Security Policy violation.
//
// The MapTiler SDK is replaced by a stand-in (maptiler-stub.js), so the result
// does not depend on an API key, the network or WebGL. "Failed to load
// resource" messages are network events, not script errors, and are covered
// by the NET suite, so they are not counted here.
//
// Every test, not just these, records browser errors and attaches them to the
// report (the page fixture in fixtures.js). These tests are the ones that fail
// on them.

const { test, expect } = require('../support/fixtures');
const { useMapStub } = require('../support/maptiler-stub');

const scriptErrors = pageErrors => pageErrors
    .filter(e => !(e.kind === 'console' && e.message.startsWith('Failed to load resource')))
    .map(e => `${e.kind}: ${e.message.split('\n')[0]}`);

const PAGES = [
    { id: 'SENT-01', name: 'home page', path: () => '/' },
    { id: 'SENT-02', name: 'campground list', path: () => '/campgrounds', defects: 'D03' },
    { id: 'SENT-03', name: 'campground page', path: seed => `/campgrounds/${seed.campgrounds.one._id}`, defects: 'D02, D03' },
    { id: 'SENT-04', name: 'new-campground form', path: () => '/campgrounds/new' },
    { id: 'SENT-05', name: 'edit form', path: seed => `/campgrounds/${seed.campgrounds.one._id}/edit` },
    { id: 'SENT-06', name: 'login page', path: () => '/login', guest: true, defects: 'D03' },
    { id: 'SENT-07', name: 'registration page', path: () => '/register', guest: true, defects: 'D03' },
    { id: 'SENT-08', name: 'not-found error page', path: () => '/no-such-page', defects: 'D03' }
];

for (const target of PAGES) {
    const details = target.defects
        ? { annotation: { type: 'defect', description: `${target.defects} script errors on every page load` } }
        : {};
    test(`${target.id} the ${target.name} loads without script errors`, details, async ({ page, loginAs, seed, pageErrors }) => {
        await useMapStub(page);
        if (!target.guest) await loginAs('owner');
        await page.goto(target.path(seed));
        await page.waitForLoadState('load');
        // Let deferred scripts (the map's "load" handler) run.
        await page.waitForTimeout(500);
        expect(scriptErrors(pageErrors), 'script errors on this page').toEqual([]);
    });
}
