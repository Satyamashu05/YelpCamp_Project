// NET: network failures between the browser and the outside world.
// Runs in all three browsers.
//
//   NET-01  the browser goes offline while submitting a form
//   NET-02  a slow response and a double click on Submit
//   NET-03  the request reaches the server but the response is lost
//   NET-04  the MapTiler map scripts and tiles cannot be loaded
//   NET-05  the Bootstrap CDN cannot be loaded
//   NET-06  the image host cannot be loaded
//
// Server-side failures (geocoding, uploads, database) are in
// service-failures.api.spec.js.

const { test, expect, models, configureStubs } = require('../support/fixtures');
const { flash, fillCampgroundForm, createCampgroundViaUi } = require('../support/ui');

const { Campground } = models;
const defect = (id, text) => ({ annotation: { type: 'defect', description: `${id} ${text}` } });

const CAMP = { title: 'Network Camp', location: 'Portland, Oregon', price: 18, description: 'Testing network failures.' };
const countNetworkCamps = () => Campground.countDocuments({ title: CAMP.title });
const submit = page => page.getByRole('button', { name: 'Add campground' });

test('NET-01 offline while submitting, then back online and retry: exactly one campground',
    async ({ page, context, loginAs }) => {
        await loginAs('owner');
        await page.goto('/campgrounds/new');
        await fillCampgroundForm(page, CAMP);

        await context.setOffline(true);
        await submit(page).click();
        await expect.poll(countNetworkCamps, { message: 'nothing stored while offline' }).toBe(0);

        await context.setOffline(false);
        await createCampgroundViaUi(page, CAMP);
        await expect(flash(page)).toContainText('Successfully made a new campground!!');
        expect(await countNetworkCamps(), 'campgrounds after the retry').toBe(1);
    });

// Checks the strategy's prediction D20. Playwright's click() waits for the page
// to settle, so it cannot click twice quickly; the mouse is pressed at the
// button's position twice, 200 ms apart, as a person double-clicking would.
test('NET-02 a slow response and a double click on Submit create only one campground',
    { annotation: { type: 'prediction', description: 'D20 double click creates two records' } },
    async ({ page, loginAs, browserName }) => {
        await loginAs('owner');
        await configureStubs({ maptiler: { delayMs: 3000 } });
        await page.goto('/campgrounds/new');
        await fillCampgroundForm(page, CAMP);

        let submissions = 0;
        page.on('request', r => {
            if (r.method() === 'POST' && new URL(r.url()).pathname === '/campgrounds') submissions += 1;
        });
        const box = await submit(page).boundingBox();
        const centre = [box.x + box.width / 2, box.y + box.height / 2];
        await page.mouse.click(...centre);
        await page.waitForTimeout(200);
        await page.mouse.click(...centre);

        await expect(flash(page)).toContainText('Successfully made a new campground!!', { timeout: 15_000 });
        test.info().annotations.push({ type: 'result', description: `${browserName}: form submitted ${submissions} time(s)` });
        expect(await countNetworkCamps(), 'campgrounds created').toBe(1);
    });

test('NET-03 response lost after the server saved the campground, user resubmits: no duplicate',
    defect('D29', 'no duplicate check on campgrounds'),
    async ({ page, loginAs }) => {
        await loginAs('owner');
        // The first POST reaches the server, but the browser never gets the answer.
        let dropped = false;
        await page.route('**/campgrounds', async route => {
            if (route.request().method() !== 'POST' || dropped) return route.continue();
            dropped = true;
            await route.fetch({ maxRedirects: 0 });
            await route.abort('connectionreset');
        });
        await createCampgroundViaUi(page, CAMP);
        await expect.poll(countNetworkCamps, { message: 'saved by the server' }).toBe(1);

        // The user sees an error page, goes back to the form and submits again.
        await createCampgroundViaUi(page, CAMP);
        await expect(flash(page)).toBeVisible();
        expect(await countNetworkCamps(), 'campgrounds after resubmitting').toBe(1);
    });

test('NET-04 without the MapTiler scripts and tiles, campgrounds can still be browsed', async ({ page, pageErrors }) => {
    await page.route(/maptiler\.com/, route => route.abort());
    await page.goto('/campgrounds');
    for (const title of ['Seed Camp One', 'Seed Camp Two', 'Seed Camp Three']) {
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
    }
    await page.getByRole('link', { name: 'View Seed Camp One' }).click();
    await expect(page.getByRole('heading', { name: 'Seed Camp One' })).toBeVisible();
    await expect(page.getByText('$25/night')).toBeVisible();
    test.info().annotations.push({ type: 'result', description: `script errors without the map: ${pageErrors.length}` });
});

test('NET-05 without the Bootstrap CDN, the new-campground form still works', async ({ page, loginAs }) => {
    await page.route(/cdn\.jsdelivr\.net/, route => route.abort());
    await loginAs('owner');
    await createCampgroundViaUi(page, CAMP);
    await expect(page.getByRole('heading', { name: CAMP.title })).toBeVisible();
    expect(await countNetworkCamps()).toBe(1);
});

test('NET-06 without the image host, pages still render and list thumbnails have alt text', async ({ page, seed }) => {
    await page.route(/res\.cloudinary\.com/, route => route.abort());
    await page.goto('/campgrounds');
    await expect(page.getByRole('img', { name: 'Seed Camp One' })).toBeVisible();
    await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
    await expect(page.getByRole('heading', { name: 'Seed Camp One' })).toBeVisible();
    await expect(page.getByText('Austin, Texas')).toBeVisible();
});

test('NET-06b campground photos have alt text for when they cannot load',
    defect('D30', 'campground photos have empty alt text'),
    async ({ page, seed }) => {
        await page.route(/res\.cloudinary\.com/, route => route.abort());
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
        const photos = page.locator('.carousel-item img');
        await expect(photos).toHaveCount(2);
        for (const alt of await photos.evaluateAll(imgs => imgs.map(i => i.alt))) {
            expect(alt, 'alt text of a campground photo').not.toBe('');
        }
    });
