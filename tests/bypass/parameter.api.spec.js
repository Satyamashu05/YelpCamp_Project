// BYP-P: parameter-level bypass testing (Offutt et al., ISSRE 2004).
//
// Value-level tests (BYP-V) break one field at a time. These tests break the
// relationships between fields, using the lecture's input patterns:
//   empty pattern         the form posted with no fields at all
//   universal pattern     every field invalid at once
//   differential pattern  every field valid except one
// plus fields the form never sends (extra or repeated parameters) and
// parameters carried between requests (ids in URLs, the session cookie).
//
// Same oracle as BYP-V: never a 5xx, and nothing invalid stored.

const { test, expect, models, stubState } = require('../support/fixtures');
const { BASE_URL } = require('../support/env');
const { login, campgroundForm, multipart, postCampground, postReview, postRegister, pageMessage } = require('../support/http');
const { jpeg } = require('../support/files');

const { User, Campground, Review } = models;
const defect = (id, text) => ({ annotation: { type: 'defect', description: `${id} ${text}` } });

const updateCampground = (client, id, fields, extra = {}) => client.post(`/campgrounds/${id}?_method=PUT`, {
    multipart: multipart({ ...campgroundForm(fields), ...extra }),
    maxRedirects: 0
});
const editReview = (client, seed, fields) => client.post(
    `/campgrounds/${seed.campgrounds.two._id}/reviews/${seed.reviews.onTwo._id}/edit?_method=PUT`,
    { form: fields, maxRedirects: 0 }
);
const seededReviewBody = async seed => (await Review.findById(seed.reviews.onTwo._id).lean()).body;

// A second, separately logged-in client, closed after the test.
async function otherClient(playwright, who) {
    const client = await playwright.request.newContext({ baseURL: BASE_URL });
    await login(client, who);
    return client;
}

test.describe('BYP-P-01 empty pattern: each form posted with no fields', () => {
    test('BYP-P-01 register', async ({ request }) => {
        const response = await postRegister(request, {});
        expect(response.status()).toBeLessThan(500);
        expect(await User.countDocuments(), 'users').toBe(3);
    });

    test('BYP-P-01 login', async ({ request }) => {
        const response = await request.post('/login', { form: {}, maxRedirects: 0 });
        expect(response.status()).toBeLessThan(500);
        const after = await request.get('/campgrounds/new', { maxRedirects: 0 });
        expect(after.headers().location, 'still logged out').toBe('/login');
    });

    test('BYP-P-01 new campground', async ({ request }) => {
        await login(request, 'owner');
        const response = await request.post('/campgrounds', { multipart: new FormData(), maxRedirects: 0 });
        expect(response.status(), pageMessage(await response.text())).toBe(400);
        expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
    });

    test('BYP-P-01 update campground', async ({ request, seed }) => {
        await login(request, 'owner');
        const response = await request.post(`/campgrounds/${seed.campgrounds.one._id}?_method=PUT`, {
            multipart: new FormData(),
            maxRedirects: 0
        });
        expect(response.status(), pageMessage(await response.text())).toBe(400);
        expect((await Campground.findById(seed.campgrounds.one._id).lean()).title).toBe('Seed Camp One');
    });

    test('BYP-P-01 new review', async ({ request, seed }) => {
        await login(request, 'reviewer');
        const response = await postReview(request, seed.campgrounds.one._id, {});
        expect(response.status(), pageMessage(await response.text())).toBe(400);
        expect(await Review.countDocuments(), 'reviews').toBe(1);
    });

    test('BYP-P-01 edit review', defect('D14', 'review edit endpoint has no validation'), async ({ request, seed }) => {
        await login(request, 'reviewer');
        const response = await editReview(request, seed, {});
        expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);
        expect(await seededReviewBody(seed)).toBe('Lovely spot by the river.');
    });
});

test.describe('BYP-P-02 universal pattern: every field invalid at once', () => {
    test('BYP-P-02 campground form', async ({ request }) => {
        await login(request, 'owner');
        const response = await postCampground(request, {
            'campground[title]': '',
            'campground[location]': '',
            'campground[price]': '-1',
            'campground[description]': ''
        });
        expect(response.status()).toBe(400);
        expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
    });

    test('BYP-P-02 registration form', async ({ request }) => {
        const response = await postRegister(request, { username: '', email: 'not-an-email', password: '' });
        expect(response.status()).toBeLessThan(500);
        expect(await User.countDocuments(), 'users').toBe(3);
    });
});

test.describe('BYP-P-03 differential pattern: all fields valid except one', () => {
    for (const field of ['title', 'location', 'price', 'description']) {
        test(`BYP-P-03 campground form with only ${field} empty`, async ({ request }) => {
            await login(request, 'owner');
            const response = await postCampground(request, { [`campground[${field}]`]: '' });
            expect(response.status()).toBe(400);
            expect(pageMessage(await response.text())).toContain(`"campground.${field}"`);
            expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
        });
    }

    for (const [missing, fields] of [['rating', { 'review[body]': 'No rating given' }], ['body', { 'review[rating]': '4' }]]) {
        test(`BYP-P-03 review form without ${missing}`, async ({ request, seed }) => {
            await login(request, 'reviewer');
            const response = await postReview(request, seed.campgrounds.one._id, fields);
            expect(response.status()).toBe(400);
            expect(await Review.countDocuments(), 'reviews').toBe(1);
        });
    }
});

test.describe('BYP-P-04 extra parameters the forms never send', () => {
    test("BYP-P-04 campground[author] set to another user's id", async ({ request, seed }) => {
        await login(request, 'owner');
        const response = await postCampground(request, { 'campground[author]': String(seed.users.stranger._id) });
        expect(response.status()).toBe(400);
        expect(await Campground.countDocuments({ author: seed.users.stranger._id }), "campgrounds credited to stranger").toBe(0);
    });

    test('BYP-P-04 campground[reviews][] pointing at an existing review', async ({ request, seed }) => {
        await login(request, 'owner');
        const response = await postCampground(request, { 'campground[reviews][]': String(seed.reviews.onTwo._id) });
        expect(response.status()).toBe(400);
        expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
    });

    test('BYP-P-04 a top-level author field', async ({ request, seed }) => {
        await login(request, 'owner');
        const response = await postCampground(request, { author: String(seed.users.stranger._id) });
        expect(response.status()).toBe(400);
        expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
    });

    test("BYP-P-04 review[author] set to another user's id", async ({ request, seed }) => {
        await login(request, 'reviewer');
        const response = await postReview(request, seed.campgrounds.one._id, {
            'review[rating]': '5', 'review[body]': 'Posted as someone else', 'review[author]': String(seed.users.owner._id)
        });
        expect(response.status()).toBe(400);
        expect(await Review.countDocuments({ body: 'Posted as someone else' }), 'stored').toBe(0);
    });

    test('BYP-P-04 registration with password hash and salt fields', async ({ request, playwright }) => {
        const response = await postRegister(request, {
            username: 'massassign', email: 'massassign@yelpcamp.test', password: 'real-pass-123', hash: 'aa', salt: 'bb'
        });
        expect(response.status()).toBeLessThan(500);
        const stored = await User.collection.findOne({ username: 'massassign' });
        expect(stored.hash, 'hash not taken from the form').not.toBe('aa');
        expect(stored.salt, 'salt not taken from the form').not.toBe('bb');
        const client = await otherClient(playwright, { username: 'massassign', password: 'real-pass-123' });
        await client.dispose();
    });
});

test.describe('BYP-P parameters carried between requests', () => {
    test("BYP-P-05 deleteImages[] naming another owner's image does not delete it",
        defect('D16', "an owner can delete other campgrounds' images"),
        async ({ request, playwright, seed }) => {
            const stranger = await otherClient(playwright, 'stranger');
            await postCampground(stranger, { 'campground[title]': 'Stranger Camp' }, [jpeg()]);
            await stranger.dispose();
            const strangerImage = (await Campground.findOne({ title: 'Stranger Camp' }).lean()).images[0].filename;

            await login(request, 'owner');
            await updateCampground(request, seed.campgrounds.one._id, { 'campground[title]': 'Seed Camp One' }, { 'deleteImages[]': strangerImage });

            const stored = (await stubState()).files.map(f => f.public_id);
            expect(stored, "stranger's image still stored").toContain(strangerImage);
        });

    test('BYP-P-06 deleteImages sent as a single string', async ({ request, seed }) => {
        await login(request, 'owner');
        const response = await updateCampground(request, seed.campgrounds.one._id, {}, { deleteImages: 'YelpCamp/seed-1' });
        expect(response.status()).toBe(400);
        expect((await Campground.findById(seed.campgrounds.one._id).lean()).images).toHaveLength(2);
    });

    test('BYP-P-07 review[rating] sent twice', async ({ request, seed }) => {
        await login(request, 'reviewer');
        const response = await request.post(`/campgrounds/${seed.campgrounds.one._id}/reviews`, {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            data: 'review%5Brating%5D=3&review%5Brating%5D=5&review%5Bbody%5D=Two+ratings',
            maxRedirects: 0
        });
        expect(response.status()).toBe(400);
        expect(await Review.countDocuments({ body: 'Two ratings' }), 'stored').toBe(0);
    });

    test("BYP-P-08 a review cannot be deleted through another campground's URL",
        defect('D15', 'review deleted through the wrong campground leaves a dangling reference'),
        async ({ request, seed }) => {
            await login(request, 'reviewer');
            const response = await request.post(
                `/campgrounds/${seed.campgrounds.one._id}/reviews/${seed.reviews.onTwo._id}?_method=DELETE`,
                { maxRedirects: 0 }
            );
            expect(response.status()).toBeLessThan(500);
            expect(await Review.findById(seed.reviews.onTwo._id), 'review on Seed Camp Two').not.toBeNull();
        });

    test('BYP-P-09 the review edit endpoint rejects a rating of 99 and HTML',
        defect('D14', 'review edit endpoint has no validation'),
        async ({ request, seed }) => {
            await login(request, 'reviewer');
            const response = await editReview(request, seed, { 'review[rating]': '99', 'review[body]': '<b>shouting</b>' });
            expect(response.status()).toBe(400);
            const review = await Review.findById(seed.reviews.onTwo._id).lean();
            expect(review.rating).toBe(4);
            expect(review.body).toBe('Lovely spot by the river.');
        });

    test('BYP-P-11 an image is not kept when the rest of the form is invalid',
        defect('D17', 'images are uploaded before the form is validated'),
        async ({ request }) => {
            await login(request, 'owner');
            const response = await postCampground(request, { 'campground[price]': '-5' }, [jpeg()]);
            expect(response.status()).toBe(400);
            expect((await stubState()).files, 'files left in storage').toEqual([]);
        });
});

test.describe('BYP-P-10 altered session cookie', () => {
    const variants = {
        removed: () => '',
        truncated: value => value.slice(0, -6),
        'signature changed': value => value.slice(0, -1) + (value.endsWith('A') ? 'B' : 'A')
    };

    for (const [name, alter] of Object.entries(variants)) {
        test(`BYP-P-10 session cookie ${name} is treated as a guest`, async ({ request, playwright }) => {
            await login(request, 'owner');
            const real = (await request.storageState()).cookies.find(c => c.name === 'session').value;

            const client = await playwright.request.newContext({
                baseURL: BASE_URL,
                extraHTTPHeaders: { cookie: `session=${alter(real)}` }
            });
            const response = await client.get('/campgrounds/new', { maxRedirects: 0 });
            expect(response.status()).toBe(302);
            expect(response.headers().location).toBe('/login');
            await client.dispose();
        });
    }
});
