// Page helpers for the steps many tests share. Each one drives the real UI
// the way a user would, so they also exercise the forms they use.

const { expect } = require('@playwright/test');

// The flash message shown after a redirect.
const flash = page => page.locator('.alert[role="alert"]').first();

async function registerViaUi(page, { username, email, password }) {
    await page.goto('/register');
    await page.locator('#username').fill(username);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: 'Sign Up' }).click();
}

async function loginViaUi(page, { username, password }) {
    await page.goto('/login');
    await fillLoginForm(page, { username, password });
}

async function fillLoginForm(page, { username, password }) {
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: 'Log In' }).click();
}

// Logs out through the navbar and checks the user is back on the home page,
// logged out. (The goodbye message is checked separately by E2E-08.)
async function logoutViaUi(page) {
    await page.getByRole('link', { name: /Logout/ }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'Login' })).toBeVisible();
}

// Fills the new-campground or edit-campground form. Only given fields change.
async function fillCampgroundForm(page, { title, location, price, description, images }) {
    if (title !== undefined) await page.locator('#title').fill(title);
    if (location !== undefined) await page.locator('#location').fill(location);
    if (price !== undefined) await page.locator('#price').fill(String(price));
    if (description !== undefined) await page.locator('#description').fill(description);
    if (images) await page.locator('#images').setInputFiles(images);
}

async function createCampgroundViaUi(page, fields) {
    await page.goto('/campgrounds/new');
    await fillCampgroundForm(page, fields);
    await page.getByRole('button', { name: 'Add campground' }).click();
}

// Picks a star rating (1-5) on the review form and submits the review.
async function postReviewViaUi(page, { rating, body }) {
    await page.locator(`label[for="first-rate${rating}"]`).click();
    await page.locator('#body').fill(body);
    await page.getByRole('button', { name: 'Submit' }).click();
}

// The campground's own Delete button (not a review's).
const deleteCampgroundButton = page =>
    page.locator('form[action$="?_method=DELETE"]:not([action*="/reviews/"]) button');

// The Delete button on the review card with the given text.
const deleteReviewButton = (page, reviewText) =>
    page.locator('.card', { hasText: reviewText }).locator('form[action*="/reviews/"] button');

module.exports = {
    flash,
    registerViaUi,
    loginViaUi,
    fillLoginForm,
    logoutViaUi,
    fillCampgroundForm,
    createCampgroundViaUi,
    postReviewViaUi,
    deleteCampgroundButton,
    deleteReviewButton
};
