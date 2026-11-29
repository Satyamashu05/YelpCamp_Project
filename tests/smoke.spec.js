// Setup check: the test server starts and each browser can load the app.

const { test, expect } = require('@playwright/test');

test('home page loads', async ({ page }) => {
    const response = await page.goto('/');
    expect(response.status()).toBe(200);
    await expect(page).toHaveTitle(/YelpCamp/);
    await expect(page.getByRole('link', { name: 'View Campgrounds' })).toBeVisible();
});
