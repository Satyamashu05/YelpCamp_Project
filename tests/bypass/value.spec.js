// BYP-V: value-level bypass by modifying the page in the browser, as in the
// lecture's "save and modify the HTML" method. The test edits the form's
// HTML (a preset value, a required attribute) and submits it normally.
// Runs in all three browsers. Request-level cases are in value.api.spec.js.

const { test, expect, models } = require('../support/fixtures');
const { fillCampgroundForm, postReviewViaUi } = require('../support/ui');

const { Campground, Review } = models;

test('BYP-V-18 edited HTML: a star rating radio button changed to 6 is rejected', async ({ page, loginAs, seed }) => {
    await loginAs('reviewer');
    await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
    await page.locator('#first-rate5').evaluate(radio => { radio.value = '6'; });

    const [response] = await Promise.all([
        page.waitForResponse(r => r.request().method() === 'POST'),
        postReviewViaUi(page, { rating: 5, body: 'Six stars, edited in the page.' })
    ]);
    expect(response.status()).toBe(400);
    await expect(page.getByRole('heading', { level: 4 })).toContainText('must be less than or equal to 5');
    expect(await Review.countDocuments({ body: 'Six stars, edited in the page.' }), 'stored').toBe(0);
});

test('BYP-V-19 edited HTML: "required" removed from the title, empty title is rejected', async ({ page, loginAs }) => {
    await loginAs('owner');
    await page.goto('/campgrounds/new');
    await page.locator('#title').evaluate(input => input.removeAttribute('required'));
    await fillCampgroundForm(page, { location: 'Austin, Texas', price: 20, description: 'No title given.' });

    const [response] = await Promise.all([
        page.waitForResponse(r => r.request().method() === 'POST'),
        page.getByRole('button', { name: 'Add campground' }).click()
    ]);
    expect(response.status()).toBe(400);
    await expect(page.getByRole('heading', { level: 4 })).toContainText('"campground.title" is not allowed to be empty');
    expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
});
