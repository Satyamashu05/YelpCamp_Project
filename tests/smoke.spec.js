// Setup check: the test server starts, the database is seeded, and each
// browser can load the app.

const { test, expect } = require('./support/fixtures');

test('home page loads', async ({ page }) => {
    const response = await page.goto('/');
    expect(response.status()).toBe(200);
    await expect(page).toHaveTitle(/YelpCamp/);
    await expect(page.getByRole('link', { name: 'View Campgrounds' })).toBeVisible();
});

test('seeded campgrounds are listed', async ({ page }) => {
    await page.goto('/campgrounds');
    for (const title of ['Seed Camp One', 'Seed Camp Two', 'Seed Camp Three']) {
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
    }
});

test('seeded users can log in', async ({ page, loginAs }) => {
    await loginAs('owner');
    await page.goto('/campgrounds');
    await expect(page.getByRole('link', { name: /Logout/ })).toBeVisible();
});
