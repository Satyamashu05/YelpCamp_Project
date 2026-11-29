// BYP-C: control-flow bypass, request level. The browser cases (Back,
// Refresh, stale forms, edited form targets) are in control-flow.spec.js.

const { test, expect, models } = require('../support/fixtures');
const { login, postCampground, postRegister } = require('../support/http');

const { User, Campground } = models;

test('BYP-C-01 forward: posting a campground without ever loading the form', async ({ request }) => {
    await login(request, 'owner');
    const response = await postCampground(request, { 'campground[title]': 'Skipped The Form' });
    expect(response.status()).toBe(302);
    expect(await Campground.countDocuments({ title: 'Skipped The Form' })).toBe(1);
});

test('BYP-C-04 transfer mode: GET with ?_method=DELETE does not delete', async ({ request, seed }) => {
    await login(request, 'owner');
    const response = await request.get(`/campgrounds/${seed.campgrounds.one._id}?_method=DELETE`, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(await Campground.findById(seed.campgrounds.one._id), 'still present').not.toBeNull();
});

test('BYP-C-09 registering a new account while logged in switches to the new account', async ({ request }) => {
    await login(request, 'owner');
    const response = await postRegister(request, { username: 'second', email: 'second@yelpcamp.test', password: 'second-pass-1' });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toBe('/campgrounds');
    expect(await User.countDocuments({ username: 'second' })).toBe(1);

    const page = await (await request.get('/campgrounds/new')).text();
    expect(page, 'logged in').toContain('Logout');
});
