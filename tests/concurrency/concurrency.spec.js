// CONC: several users or tabs acting on the same data, in the browser.
//
// The server-side lecture lists "multiple users, session data, concurrency" as
// an open problem for graph models. Playwright can run several isolated
// browsers (contexts) and tabs in one test, so these cases are tested directly.
// Runs in all three browsers. Request-level races are in concurrency.api.spec.js.

const { test, expect, models, USERS } = require('../support/fixtures');
const { flash, loginViaUi, logoutViaUi, fillCampgroundForm, postReviewViaUi, deleteCampgroundButton } = require('../support/ui');

const { Campground, Review } = models;
const defect = (id, text) => ({ annotation: { type: 'defect', description: `${id} ${text}` } });

test('CONC-1 a review submitted after another user deleted the campground gets a message, not a server error',
    defect('D13', 'a review posted to a deleted campground returns 500'),
    async ({ page, newContext, seed }) => {
        test.slow(); // two browsers, two logins
        // User B (reviewer) has the campground page open.
        await loginViaUi(page, USERS.reviewer);
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);

        // Meanwhile the owner deletes it in another browser.
        const ownerPage = await (await newContext()).newPage();
        await loginViaUi(ownerPage, USERS.owner);
        await ownerPage.goto(`/campgrounds/${seed.campgrounds.one._id}`);
        await deleteCampgroundButton(ownerPage).click();
        await expect(flash(ownerPage)).toContainText('Successfully deleted a campground!!');

        // B submits the review form that is still on screen.
        const [response] = await Promise.all([
            page.waitForResponse(r => r.request().method() === 'POST'),
            postReviewViaUi(page, { rating: 4, body: 'Written before it vanished' })
        ]);
        expect(response.status(), 'server error').toBeLessThan(500);
        expect(await Review.countDocuments({ body: 'Written before it vanished' }), 'orphan review stored').toBe(0);
    });

test('CONC-2 an edit saved in one tab after the campground was deleted in another tab gets a message, not a server error',
    defect('D12', 'ownership check dereferences a missing campground'),
    async ({ page, context, loginAs, seed }) => {
        await loginAs('owner');
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}/edit`);

        const otherTab = await context.newPage();
        await otherTab.goto(`/campgrounds/${seed.campgrounds.one._id}`);
        await deleteCampgroundButton(otherTab).click();
        await expect(flash(otherTab)).toContainText('Successfully deleted a campground!!');

        const [response] = await Promise.all([
            page.waitForResponse(r => r.request().method() === 'POST'),
            page.getByRole('button', { name: 'Update Campground' }).click()
        ]);
        expect(response.status(), 'server error').toBeLessThan(500);
    });

test('CONC-5 logging out in one browser leaves the same user logged in elsewhere', async ({ page, newContext }) => {
    await loginViaUi(page, USERS.owner);
    const otherPage = await (await newContext()).newPage();
    await loginViaUi(otherPage, USERS.owner);

    await logoutViaUi(otherPage);
    await page.goto('/campgrounds/new');
    await expect(page.getByRole('heading', { name: 'New Campground' }), 'still logged in').toBeVisible();
});

test('CONC-6 two tabs editing different fields of the same campground do not undo each other',
    defect('D32', 'lost update: the last edit silently overwrites the other'),
    async ({ page, context, loginAs, seed }) => {
        test.slow(); // two tabs, two saves
        await loginAs('owner');
        const id = seed.campgrounds.one._id;
        const otherTab = await context.newPage();
        await page.goto(`/campgrounds/${id}/edit`);
        await otherTab.goto(`/campgrounds/${id}/edit`);

        // Tab 1 renames the campground and saves.
        await fillCampgroundForm(page, { title: 'Renamed In Tab One' });
        await page.getByRole('button', { name: 'Update Campground' }).click();
        await expect(flash(page)).toContainText('Successfully updated campground!!');

        // Tab 2, opened before the rename, changes only the price and saves.
        await fillCampgroundForm(otherTab, { price: 99 });
        await otherTab.getByRole('button', { name: 'Update Campground' }).click();
        await expect(flash(otherTab)).toBeVisible();

        const camp = await Campground.findById(id).lean();
        test.info().annotations.push({ type: 'result', description: `final title "${camp.title}", price ${camp.price}` });
        expect(camp.title, "tab one's rename is kept (or tab two is warned instead of saving)").toBe('Renamed In Tab One');
    });
