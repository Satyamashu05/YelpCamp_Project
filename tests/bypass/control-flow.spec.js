// BYP-C: control-flow bypass in the browser (Offutt et al., ISSRE 2004).
//
// These tests break the normal order of pages: the Back button, Refresh, a
// form left open after its record changed, a form whose target was edited,
// and a request triggered from another site. Browser history, caching and
// cookie rules differ, so they run in all three browsers.

const { test, expect, models, USERS } = require('../support/fixtures');
const { BASE_URL } = require('../support/env');
const {
    flash, loginViaUi, logoutViaUi, createCampgroundViaUi, postReviewViaUi, deleteReviewButton
} = require('../support/ui');

const { Campground, Review } = models;
const defect = (id, text) => ({ annotation: { type: 'defect', description: `${id} ${text}` } });

test('BYP-C-02 backward: after logout, Back to a review form and submit it', async ({ page, seed, browserName }) => {
    await loginViaUi(page, USERS.reviewer);
    await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
    await expect(page.getByRole('heading', { name: 'Leave a Review' })).toBeVisible();
    await logoutViaUi(page);

    await page.goBack();
    // Browsers differ: Back may show the cached page with the form, or reload
    // it from the server without the form. Either way the server must refuse.
    const cachedForm = await page.getByRole('heading', { name: 'Leave a Review' }).count() > 0;
    test.info().annotations.push({
        type: 'result',
        description: `${browserName}: Back showed ${cachedForm ? 'the cached form, which was submitted' : 'a fresh page without the form'}`
    });
    if (cachedForm) {
        await postReviewViaUi(page, { rating: 5, body: 'Posted after logout' });
        await expect(page).toHaveURL(/\/login$/);
    }
    expect(await Review.countDocuments({ body: 'Posted after logout' }), 'stored').toBe(0);
});

test('BYP-C-03 backward: an edit form submitted after its campground was deleted',
    defect('D12', 'ownership check dereferences a missing campground'),
    async ({ page, loginAs, seed }) => {
        await loginAs('owner');
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}/edit`);
        // Deleted meanwhile, as if from another tab, then the form is submitted.
        await page.request.post(`/campgrounds/${seed.campgrounds.one._id}?_method=DELETE`);

        const [response] = await Promise.all([
            page.waitForResponse(r => r.request().method() === 'POST'),
            page.getByRole('button', { name: 'Update Campground' }).click()
        ]);
        expect(response.status(), 'server error').toBeLessThan(500);
    });

test('BYP-C-05 transfer mode: an image on another site cannot log the user out',
    defect('D21', 'logout is a GET request'),
    async ({ page, browserName }) => {
        await loginViaUi(page, USERS.owner);
        await expect(page).toHaveURL(/\/campgrounds$/);

        await page.route('http://attacker.test/**', route => route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><title>Cute cats</title><img src="${BASE_URL}/logout">`
        }));
        await page.goto('http://attacker.test/');
        await page.waitForLoadState('load');

        const response = await page.request.get('/campgrounds/new', { maxRedirects: 0 });
        const loggedOut = response.headers().location === '/login';
        test.info().annotations.push({
            type: 'result',
            description: `${browserName}: ${loggedOut ? 'logged out by the image' : 'still logged in'}`
        });
        expect(loggedOut, 'logged out by an image on another site').toBe(false);
    });

test('BYP-C-06 target URL: a review form pointed at a different campground posts there', async ({ page, loginAs, seed }) => {
    await loginAs('reviewer');
    await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
    const otherId = String(seed.campgrounds.three._id);
    await page.locator('form[action$="/reviews"]').evaluate((form, id) => {
        form.action = form.action.replace(/campgrounds\/[0-9a-f]{24}/, `campgrounds/${id}`);
    }, otherId);

    await postReviewViaUi(page, { rating: 4, body: 'Redirected review' });
    await expect(page).toHaveURL(new RegExp(`/campgrounds/${otherId}$`));
    const three = await Campground.findById(otherId).populate('reviews').lean();
    expect(three.reviews.map(r => r.body)).toEqual(['Redirected review']);
});

test("BYP-C-07 target URL: a delete-review form pointed at someone else's review is refused", async ({ page, loginAs, seed }) => {
    // A second review on Seed Camp Two, written by the stranger.
    const strangers = await Review.create({ body: "Stranger's review", rating: 3, author: seed.users.stranger._id });
    await Campground.updateOne({ _id: seed.campgrounds.two._id }, { $push: { reviews: strangers._id } });

    await loginAs('reviewer');
    await page.goto(`/campgrounds/${seed.campgrounds.two._id}`);
    const ownDelete = page.locator('form[action*="/reviews/"]');
    await expect(ownDelete, "only the reviewer's own review has a Delete button").toHaveCount(1);
    await ownDelete.evaluate((form, id) => {
        form.action = form.action.replace(/reviews\/[0-9a-f]{24}/, `reviews/${id}`);
    }, String(strangers._id));

    await deleteReviewButton(page, 'Lovely spot by the river.').click();
    await expect(flash(page)).toContainText('You do not have permission');
    expect(await Review.findById(strangers._id), "stranger's review").not.toBeNull();
});

test('BYP-C-08 refresh after creating a campground does not create a duplicate', async ({ page, loginAs }) => {
    await loginAs('owner');
    await createCampgroundViaUi(page, {
        title: 'Refresh Camp', location: 'Portland, Oregon', price: 12, description: 'Refreshed.'
    });
    await expect(flash(page)).toContainText('Successfully made a new campground!!');
    await page.reload();
    await page.reload();
    expect(await Campground.countDocuments({ title: 'Refresh Camp' })).toBe(1);
});
