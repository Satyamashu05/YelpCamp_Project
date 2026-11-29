// CONC: simultaneous requests from several users, request level.

const { test, expect, models } = require('../support/fixtures');
const { BASE_URL } = require('../support/env');
const { login, postReview, postRegister } = require('../support/http');

const { User, Campground, Review } = models;

async function loggedInClient(playwright, who) {
    const client = await playwright.request.newContext({ baseURL: BASE_URL });
    await login(client, who);
    return client;
}

test('CONC-3 ten reviews posted at the same moment by two users are all stored and listed', async ({ playwright, seed }) => {
    const clients = [await loggedInClient(playwright, 'reviewer'), await loggedInClient(playwright, 'stranger')];
    const id = seed.campgrounds.three._id;

    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) =>
        postReview(clients[i % 2], id, { 'review[rating]': String(1 + (i % 5)), 'review[body]': `Simultaneous review ${i + 1}` })
    ));
    expect(responses.map(r => r.status()), 'responses').toEqual(Array(10).fill(302));

    const camp = await Campground.findById(id).lean();
    expect(await Review.countDocuments({ body: /^Simultaneous review/ }), 'reviews stored').toBe(10);
    expect(camp.reviews, 'reviews listed on the campground').toHaveLength(10);
    for (const client of clients) await client.dispose();
});

test('CONC-4 five registrations of the same username at the same moment create exactly one account', async ({ playwright }) => {
    const clients = await Promise.all(Array.from({ length: 5 }, () => playwright.request.newContext({ baseURL: BASE_URL })));
    const responses = await Promise.all(clients.map((client, i) =>
        postRegister(client, { username: 'racer', email: `racer${i}@yelpcamp.test`, password: 'racer-pass-1' })
    ));
    for (const response of responses) expect(response.status(), 'server error').toBeLessThan(500);
    expect(await User.countDocuments({ username: 'racer' }), 'accounts named racer').toBe(1);
    for (const client of clients) await client.dispose();
});
