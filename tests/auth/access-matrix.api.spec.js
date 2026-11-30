// AUTH: access control, request level.
//
// AUTH-01 to AUTH-08 form a matrix: every state-changing route is requested
// by each role, and the outcome must match the route's middleware chain.
//   guest      not logged in
//   stranger   logged in, owns nothing
//   owner      owns every seeded campground
//   reviewer   wrote the seeded review on "Seed Camp Two"
// Outcomes:
//   login      redirected to /login, nothing changed
//   denied     redirected back to the campground with "You do not have
//              permission to edit", nothing changed
//   allowed    the action happens
// Every cell also checks the database, so a redirect that hides a change
// is still caught.

const { test, expect, models, stubState } = require('../support/fixtures');
const { BASE_URL } = require('../support/env');
const { login, campgroundForm, multipart, postCampground, postReview, postRegister, pageMessage } = require('../support/http');
const { jpeg } = require('../support/files');

const { User, Campground, Review } = models;

const ROUTES = [
    {
        id: 'AUTH-01',
        label: 'GET new-campground form',
        roles: { guest: 'login', stranger: 'allowed', owner: 'allowed' },
        send: client => client.get('/campgrounds/new', { maxRedirects: 0 }),
        allowed: async response => {
            expect(response.status()).toBe(200);
            expect(await response.text()).toContain('New Campground');
        },
        unchanged: async () => {}
    },
    {
        id: 'AUTH-02',
        label: 'POST a new campground with an image',
        roles: { guest: 'login', stranger: 'allowed', owner: 'allowed' },
        send: client => postCampground(client, { 'campground[title]': 'Auth Camp' }, [jpeg()]),
        allowed: async () => {
            expect(await Campground.countDocuments({ title: 'Auth Camp' }), 'created').toBe(1);
        },
        unchanged: async () => {
            expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
            expect((await stubState()).files, 'uploaded files').toEqual([]);
        }
    },
    {
        id: 'AUTH-03',
        label: 'GET edit form of a campground',
        roles: { guest: 'login', stranger: 'denied', owner: 'allowed' },
        send: (client, seed) => client.get(`/campgrounds/${seed.campgrounds.one._id}/edit`, { maxRedirects: 0 }),
        allowed: async response => {
            expect(response.status()).toBe(200);
            expect(await response.text()).toContain('Edit Campground');
        },
        unchanged: async () => {}
    },
    {
        id: 'AUTH-04',
        label: 'PUT (update) a campground',
        roles: { guest: 'login', stranger: 'denied', owner: 'allowed' },
        send: (client, seed) => client.post(`/campgrounds/${seed.campgrounds.one._id}?_method=PUT`, {
            multipart: multipart(campgroundForm({ 'campground[title]': 'Taken Over' })),
            maxRedirects: 0
        }),
        allowed: async (response, seed) => {
            expect((await Campground.findById(seed.campgrounds.one._id).lean()).title).toBe('Taken Over');
        },
        unchanged: async seed => {
            expect((await Campground.findById(seed.campgrounds.one._id).lean()).title).toBe('Seed Camp One');
        }
    },
    {
        id: 'AUTH-05',
        label: 'DELETE a campground',
        roles: { guest: 'login', stranger: 'denied', owner: 'allowed' },
        send: (client, seed) => client.post(`/campgrounds/${seed.campgrounds.one._id}?_method=DELETE`, { maxRedirects: 0 }),
        allowed: async (response, seed) => {
            expect(await Campground.findById(seed.campgrounds.one._id), 'deleted').toBeNull();
        },
        unchanged: async seed => {
            expect(await Campground.findById(seed.campgrounds.one._id), 'still present').not.toBeNull();
        }
    },
    {
        id: 'AUTH-06',
        label: 'POST a review',
        roles: { guest: 'login', stranger: 'allowed', owner: 'allowed' },
        send: (client, seed) => postReview(client, seed.campgrounds.one._id, { 'review[rating]': '4', 'review[body]': 'Auth review' }),
        allowed: async (response, seed) => {
            const review = await Review.findOne({ body: 'Auth review' }).lean();
            expect(review, 'review stored').toBeTruthy();
            const camp = await Campground.findById(seed.campgrounds.one._id).lean();
            expect(camp.reviews.map(String)).toContain(String(review._id));
        },
        unchanged: async () => {
            expect(await Review.countDocuments({ body: 'Auth review' }), 'reviews').toBe(0);
        }
    },
    {
        id: 'AUTH-07',
        label: "PUT (edit) someone's review",
        roles: { guest: 'login', stranger: 'denied', owner: 'denied', reviewer: 'allowed' },
        send: (client, seed) => client.post(
            `/campgrounds/${seed.campgrounds.two._id}/reviews/${seed.reviews.onTwo._id}/edit?_method=PUT`,
            { form: { 'review[rating]': '2', 'review[body]': 'Edited by the test' }, maxRedirects: 0 }
        ),
        allowed: async (response, seed) => {
            expect((await Review.findById(seed.reviews.onTwo._id).lean()).body).toBe('Edited by the test');
        },
        unchanged: async seed => {
            expect((await Review.findById(seed.reviews.onTwo._id).lean()).body).toBe('Lovely spot by the river.');
        }
    },
    {
        id: 'AUTH-08',
        label: "DELETE someone's review",
        roles: { guest: 'login', stranger: 'denied', owner: 'denied', reviewer: 'allowed' },
        send: (client, seed) => client.post(
            `/campgrounds/${seed.campgrounds.two._id}/reviews/${seed.reviews.onTwo._id}?_method=DELETE`,
            { maxRedirects: 0 }
        ),
        allowed: async (response, seed) => {
            expect(await Review.findById(seed.reviews.onTwo._id), 'review deleted').toBeNull();
            expect((await Campground.findById(seed.campgrounds.two._id).lean()).reviews, 'reference removed').toEqual([]);
        },
        unchanged: async seed => {
            expect(await Review.findById(seed.reviews.onTwo._id), 'review still present').not.toBeNull();
        }
    }
];

test.describe('AUTH matrix: route x role', () => {
    for (const route of ROUTES) {
        for (const [role, outcome] of Object.entries(route.roles)) {
            test(`${route.id} ${route.label} as ${role}: ${outcome}`, async ({ request, seed }) => {
                if (role !== 'guest') await login(request, role);
                const response = await route.send(request, seed);
                const location = response.headers().location;

                if (outcome === 'login') {
                    expect(response.status(), 'redirect').toBe(302);
                    expect(location).toBe('/login');
                    await route.unchanged(seed);
                } else if (outcome === 'denied') {
                    expect(response.status(), 'redirect').toBe(302);
                    expect(location).toMatch(/^\/campgrounds\/[0-9a-f]{24}$/);
                    expect(pageMessage(await (await request.get(location)).text())).toContain('You do not have permission');
                    await route.unchanged(seed);
                } else {
                    expect(response.status(), pageMessage(await response.text())).toBeLessThan(400);
                    await route.allowed(response, seed);
                }
            });
        }
    }
});

test.describe('AUTH sessions', () => {
    test('AUTH-S1 a session cookie stops working after logout', async ({ request, playwright }) => {
        await login(request, 'owner');
        const savedCookies = await request.storageState();
        await request.get('/logout');

        const replay = await playwright.request.newContext({ baseURL: BASE_URL, storageState: savedCookies });
        const response = await replay.get('/campgrounds/new', { maxRedirects: 0 });
        expect(response.headers().location, 'treated as a guest').toBe('/login');
        await replay.dispose();
    });

    test('AUTH-S2 a session deleted on the server mid-task sends the user to login', async ({ request }) => {
        await login(request, 'owner');
        await Campground.db.collection('sessions').deleteMany({});

        const response = await request.get('/campgrounds/new', { maxRedirects: 0 });
        expect(response.status()).toBe(302);
        expect(response.headers().location).toBe('/login');
    });

    test('AUTH-S4 a look-alike account (username differing only in case) has no access', async ({ request, seed }) => {
        // The look-alike account itself breaks invariant I7; AUTH-S6 reports that.
        test.info().annotations.push({ type: 'invariants', description: 'off' });
        const owner2 = await User.register(new User({ username: 'OWNER', email: 'lookalike@yelpcamp.test' }), 'lookalike-pass-1');
        expect(owner2.username).toBe('OWNER');
        await login(request, { username: 'OWNER', password: 'lookalike-pass-1' });

        const update = await request.post(`/campgrounds/${seed.campgrounds.one._id}?_method=PUT`, {
            multipart: multipart(campgroundForm({ 'campground[title]': 'Lookalike Edit' })),
            maxRedirects: 0
        });
        expect(update.status()).toBe(302);
        expect((await Campground.findById(seed.campgrounds.one._id).lean()).title).toBe('Seed Camp One');
    });

    test('AUTH-S6 registering a username that differs from an existing one only in case is refused',
        { annotation: { type: 'defect', description: 'D28 look-alike usernames allow impersonation' } },
        async ({ request }) => {
            const response = await postRegister(request, { username: 'OWNER', email: 'lookalike@yelpcamp.test', password: 'lookalike-pass-1' });
            expect(response.status()).toBeLessThan(500);
            expect(await User.countDocuments({ username: 'OWNER' }), 'look-alike account created').toBe(0);
        });

    // AUTH-S7 and AUTH-S8 reach the "Review not found" branch of isReviewAuthor,
    // which mutation testing showed no test exercised (docs/mutation-testing.md).
    const missingReview = '64b000000000000000000000';
    for (const [id, action, send] of [
        ['AUTH-S7', 'deleting', (client, camp) => client.post(`/campgrounds/${camp}/reviews/${missingReview}?_method=DELETE`, { maxRedirects: 0 })],
        ['AUTH-S8', 'editing', (client, camp) => client.post(`/campgrounds/${camp}/reviews/${missingReview}/edit?_method=PUT`, {
            form: { 'review[rating]': '3', 'review[body]': 'Edited' }, maxRedirects: 0
        })]
    ]) {
        test(`${id} ${action} a review that does not exist sends the user back with a message`, async ({ request, seed }) => {
            await login(request, 'reviewer');
            const camp = String(seed.campgrounds.two._id);
            const response = await send(request, camp);
            expect(response.status()).toBe(302);
            expect(response.headers().location).toBe(`/campgrounds/${camp}`);
            expect(pageMessage(await (await request.get(response.headers().location)).text())).toBe('Review not found.');
            expect(await Review.countDocuments(), 'reviews').toBe(1);
        });
    }
});
