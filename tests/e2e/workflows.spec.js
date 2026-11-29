// E2E: end-to-end workflows through the real UI.
//
// Each test drives the pages like a user and then checks the database
// directly, so a page that only looks right cannot hide a wrong update.
// Ids match the test-case list in the strategy document.

const { test, expect, USERS, models, stubState } = require('../support/fixtures');
const { jpeg, png } = require('../support/files');
const {
    flash, registerViaUi, loginViaUi, fillLoginForm, logoutViaUi, fillCampgroundForm,
    createCampgroundViaUi, postReviewViaUi, deleteCampgroundButton, deleteReviewButton
} = require('../support/ui');

const { User, Campground, Review } = models;

// Coordinates the geocoding stand-in returns for these seed-list cities.
const PORTLAND = [-122.6764816, 45.5230622];
const MADISON = [-89.4012302, 43.0730517];

const idFromUrl = page => new URL(page.url()).pathname.split('/').pop();

test.describe('E2E workflows', () => {
    test('E2E-01 register, log out, and log in again', async ({ page }) => {
        const newUser = { username: 'newcamper', email: 'newcamper@yelpcamp.test', password: 'camper-pass-1' };

        await registerViaUi(page, newUser);
        await expect(page).toHaveURL(/\/campgrounds$/);
        await expect(flash(page)).toContainText('Welcome to the Yelp-camp');
        await expect(page.getByRole('link', { name: /Logout/ })).toBeVisible();

        await logoutViaUi(page);
        await expect(page.getByRole('link', { name: /Logout/ })).toHaveCount(0);

        await loginViaUi(page, newUser);
        await expect(page).toHaveURL(/\/campgrounds$/);
        await expect(flash(page)).toContainText('Welcome back!');

        const stored = await User.collection.findOne({ username: 'newcamper' });
        expect(stored, 'user document').toBeTruthy();
        expect(stored.email).toBe('newcamper@yelpcamp.test');
        expect(stored.hash, 'password hash').toMatch(/^[0-9a-f]{100,}$/);
        expect(stored.salt, 'password salt').toMatch(/^[0-9a-f]+$/);
        expect(stored, 'no plain-text password').not.toHaveProperty('password');
        expect(JSON.stringify(stored)).not.toContain(newUser.password);
    });

    test('E2E-02 owner creates a campground with two images', async ({ page, loginAs, seed }) => {
        await loginAs('owner');
        await createCampgroundViaUi(page, {
            title: 'Pine Ridge',
            location: 'Portland, Oregon',
            price: 35,
            description: 'Tall pines and a quiet lake.',
            images: [jpeg('ridge-1.jpg'), png('ridge-2.png')]
        });

        await expect(flash(page)).toContainText('Successfully made a new campground!!');
        await expect(page.getByRole('heading', { name: 'Pine Ridge' })).toBeVisible();
        await expect(page.locator('.carousel-item img')).toHaveCount(2);

        const created = await Campground.findById(idFromUrl(page)).lean();
        expect(created.title).toBe('Pine Ridge');
        expect(created.location).toBe('Portland, Oregon');
        expect(created.price).toBe(35);
        expect(String(created.author)).toBe(String(seed.users.owner._id));
        expect(created.geometry).toEqual({ type: 'Point', coordinates: PORTLAND });
        expect(created.images.map(i => i.filename)).toEqual(['YelpCamp/test-0001', 'YelpCamp/test-0002']);

        const { files } = await stubState();
        expect(files.map(f => f.format)).toEqual(['jpg', 'png']);
    });

    test('E2E-03 owner edits fields, adds one image and removes one', async ({ page, loginAs, seed }) => {
        const id = String(seed.campgrounds.one._id);
        await loginAs('owner');
        await page.goto(`/campgrounds/${id}/edit`);

        await fillCampgroundForm(page, {
            title: 'Seed Camp One Renamed',
            location: 'Madison, Wisconsin',
            price: 30.5,
            images: [jpeg('extra.jpg')]
        });
        await page.locator('input[name="deleteImages[]"][value="YelpCamp/seed-1"]').check();
        await page.getByRole('button', { name: 'Update Campground' }).click();

        await expect(page).toHaveURL(new RegExp(`/campgrounds/${id}$`));
        await expect(flash(page)).toContainText('Successfully updated campground!!');
        await expect(page.getByRole('heading', { name: 'Seed Camp One Renamed' })).toBeVisible();

        const updated = await Campground.findById(id).lean();
        expect(updated.title).toBe('Seed Camp One Renamed');
        expect(updated.location).toBe('Madison, Wisconsin');
        expect(updated.price).toBe(30.5);
        expect(updated.geometry.coordinates).toEqual(MADISON);
        expect(updated.images.map(i => i.filename)).toEqual(['YelpCamp/seed-2', 'YelpCamp/test-0001']);
        expect(await Campground.countDocuments(), 'no campground added or removed').toBe(3);
    });

    test('E2E-04 second user posts a review and deletes it', async ({ page, loginAs, seed }) => {
        const id = String(seed.campgrounds.one._id);
        await loginAs('reviewer');
        await page.goto(`/campgrounds/${id}`);

        await postReviewViaUi(page, { rating: 5, body: 'Best sunrise I have seen.' });
        await expect(flash(page)).toContainText('Successfully added a new review!!');
        await expect(page.getByText('Best sunrise I have seen.')).toBeVisible();

        const review = await Review.findOne({ body: 'Best sunrise I have seen.' }).lean();
        expect(review.rating).toBe(5);
        expect(String(review.author)).toBe(String(seed.users.reviewer._id));
        let camp = await Campground.findById(id).lean();
        expect(camp.reviews.map(String)).toEqual([String(review._id)]);

        await deleteReviewButton(page, 'Best sunrise I have seen.').click();
        await expect(flash(page)).toContainText('Successfully deleted review!!');
        await expect(page.getByText('Best sunrise I have seen.')).toHaveCount(0);

        expect(await Review.findById(review._id)).toBeNull();
        camp = await Campground.findById(id).lean();
        expect(camp.reviews).toEqual([]);
    });

    test('E2E-05 owner deletes a campground that has three reviews',
        { annotation: { type: 'defect', description: 'D18 uploaded images are never deleted' } },
        async ({ page, loginAs, seed }) => {
            await loginAs('owner');
            await createCampgroundViaUi(page, {
                title: 'Short-lived Camp',
                location: 'Portland, Oregon',
                price: 15,
                description: 'Here today.',
                images: [jpeg()]
            });
            await expect(flash(page)).toContainText('Successfully made a new campground!!');
            const id = idFromUrl(page);

            // Reviews from all three users, added directly: posting them is covered by E2E-04.
            const reviews = await Review.create(['owner', 'reviewer', 'stranger'].map((who, i) => ({
                body: `Review ${i + 1}`, rating: i + 3, author: seed.users[who]._id
            })));
            await Campground.updateOne({ _id: id }, { $push: { reviews: { $each: reviews.map(r => r._id) } } });

            await page.reload();
            await expect(page.locator('.card-text', { hasText: 'Review:' })).toHaveCount(3);
            await deleteCampgroundButton(page).click();

            await expect(page).toHaveURL(/\/campgrounds$/);
            await expect(flash(page)).toContainText('Successfully deleted a campground!!');
            expect(await Campground.findById(id)).toBeNull();
            expect(await Review.countDocuments({ _id: { $in: reviews.map(r => r._id) } }), 'reviews deleted').toBe(0);

            // The uploaded image should be deleted from storage too.
            const { files } = await stubState();
            expect(files.map(f => f.public_id), 'stored images after delete').toEqual([]);
        });

    test('E2E-06 guest is sent to login and returned to the page they wanted', async ({ page }) => {
        await page.goto('/campgrounds/new');
        await expect(page).toHaveURL(/\/login$/);
        await expect(flash(page)).toContainText('You must be signed in first!');

        await fillLoginForm(page, USERS.owner);
        await expect(page).toHaveURL(/\/campgrounds\/new$/);
        await expect(page.getByRole('heading', { name: 'New Campground' })).toBeVisible();
        expect(await Campground.countDocuments(), 'nothing created').toBe(3);
    });

    test('E2E-07 full journey: two users, one campground, reviews, edit, delete',
        async ({ page, newContext }) => {
            // User A registers and creates a campground.
            const userA = { username: 'hikerann', email: 'ann@yelpcamp.test', password: 'ann-pass-123' };
            await registerViaUi(page, userA);
            await expect(flash(page)).toContainText('Welcome to the Yelp-camp');
            await page.getByRole('link', { name: /Add Campground/ }).click();
            await fillCampgroundForm(page, {
                title: 'Journey Camp',
                location: 'Portland, Oregon',
                price: 20,
                description: 'Made for the full journey test.'
            });
            await page.getByRole('button', { name: 'Add campground' }).click();
            await expect(flash(page)).toContainText('Successfully made a new campground!!');
            const campUrl = page.url();

            // User B, in a separate browser, finds it in the list and reviews it.
            const pageB = await (await newContext()).newPage();
            await loginViaUi(pageB, USERS.reviewer);
            await pageB.getByRole('link', { name: 'View Journey Camp' }).click();
            await postReviewViaUi(pageB, { rating: 4, body: 'Great for families.' });
            await expect(flash(pageB)).toContainText('Successfully added a new review!!');

            // User A sees the review, reviews too, edits the campground, then deletes it.
            await page.goto(campUrl);
            await expect(page.getByText('Great for families.')).toBeVisible();
            await postReviewViaUi(page, { rating: 3, body: 'Owner here, thanks!' });
            await expect(flash(page)).toContainText('Successfully added a new review!!');
            await page.getByRole('link', { name: 'Edit' }).click();
            await fillCampgroundForm(page, { price: 22 });
            await page.getByRole('button', { name: 'Update Campground' }).click();
            await expect(page.getByText('$22/night')).toBeVisible();
            await deleteCampgroundButton(page).click();
            await expect(flash(page)).toContainText('Successfully deleted a campground!!');
            await logoutViaUi(page);

            // User B's page no longer finds it.
            await pageB.goto(campUrl);
            await expect(flash(pageB)).toContainText('Cannot find that campground!!');

            // Everything except the new account is back to the seeded state.
            expect(await Campground.countDocuments()).toBe(3);
            expect(await Review.countDocuments()).toBe(1);
            expect(await User.countDocuments()).toBe(4);
        });

    test('E2E-08 logging out confirms with a goodbye message',
        { annotation: { type: 'defect', description: 'D25 logout message is never shown' } },
        async ({ page, loginAs }) => {
            await loginAs('owner');
            await page.goto('/campgrounds');
            await page.getByRole('link', { name: /Logout/ }).click();
            await expect(page.getByText('Good Bye!!')).toBeVisible();
        });
});
