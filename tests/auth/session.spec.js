// AUTH: access control as seen in the browser. Runs in all three browsers.
//
// AUTH-S3: each role sees only the controls it may use.
// AUTH-S5: a page on another site submits a hidden form to delete the logged-in
// user's campground. The app has no anti-forgery token, so whether the attack
// works depends on whether the browser sends the session cookie with a
// cross-site form post. The result is recorded per browser.

const { test, expect, models, USERS } = require('../support/fixtures');
const { loginViaUi } = require('../support/ui');
const { BASE_URL } = require('../support/env');

const { Campground } = models;

const editLink = page => page.getByRole('link', { name: 'Edit' });
const deleteCampground = page => page.locator('form[action$="?_method=DELETE"]:not([action*="/reviews/"])');
const reviewForm = page => page.getByRole('heading', { name: 'Leave a Review' });
const deleteReview = page => page.locator('form[action*="/reviews/"]');

const VISIBILITY = [
    { role: 'guest', editAndDelete: false, reviewForm: false, deleteOwnReview: false },
    { role: 'stranger', editAndDelete: false, reviewForm: true, deleteOwnReview: false },
    { role: 'owner', editAndDelete: true, reviewForm: true, deleteOwnReview: false },
    { role: 'reviewer', editAndDelete: false, reviewForm: true, deleteOwnReview: true }
];

for (const expected of VISIBILITY) {
    test(`AUTH-S3 campground page controls as ${expected.role}`, async ({ page, loginAs, seed }) => {
        if (expected.role !== 'guest') await loginAs(expected.role);
        await page.goto(`/campgrounds/${seed.campgrounds.two._id}`);
        await expect(page.getByRole('heading', { name: 'Seed Camp Two' })).toBeVisible();

        await expect(editLink(page), 'Edit link').toHaveCount(expected.editAndDelete ? 1 : 0);
        await expect(deleteCampground(page), 'Delete campground button').toHaveCount(expected.editAndDelete ? 1 : 0);
        await expect(reviewForm(page), 'review form').toHaveCount(expected.reviewForm ? 1 : 0);
        await expect(deleteReview(page), "Delete button on the reviewer's review").toHaveCount(expected.deleteOwnReview ? 1 : 0);
    });
}

test('AUTH-S5 a forged form on another site cannot delete a campground',
    { annotation: { type: 'defect', description: 'D21 no anti-forgery token on state-changing forms' } },
    async ({ page, seed, browserName }) => {
        // Log in through the real form, so the browser stores the session
        // cookie exactly as the app sets it. (loginAs stores it with an
        // explicit SameSite=Lax, which would hide the browser's own default.)
        await loginViaUi(page, USERS.owner);
        await expect(page).toHaveURL(/\/campgrounds$/);

        // The forged form posts to the app directly, as a real attacker's page
        // would. (In WebKit the test otherwise runs through the D26 proxy, which
        // trips an internal Playwright error on this cross-site post. Cookies on
        // localhost are shared across ports, so the login above still counts.)
        const target = `${BASE_URL}/campgrounds/${seed.campgrounds.one._id}?_method=DELETE`;

        // The attacker's page, served from a different site.
        await page.route('http://attacker.test/**', route => route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><title>Free prizes</title>
                   <form id="f" method="POST" action="${target}"></form>
                   <script>document.getElementById('f').submit()</script>`
        }));
        // The page submits its form at once, so wait only for it to start loading.
        await page.goto('http://attacker.test/', { waitUntil: 'commit' });
        await page.waitForURL(url => url.hostname === 'localhost');
        await page.waitForLoadState();

        const stillThere = await Campground.findById(seed.campgrounds.one._id);
        test.info().annotations.push({
            type: 'result',
            description: `${browserName}: forged delete ${stillThere ? 'was blocked' : 'succeeded'}`
        });
        expect(stillThere, 'campground deleted by a cross-site form').not.toBeNull();
    });
