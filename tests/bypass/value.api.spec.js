// BYP-V: value-level bypass testing (Offutt et al., ISSRE 2004).
//
// Each test sends one form field with a value the page's own checks would
// block (HTML attributes such as required, minlength and type, or the page's
// script), straight to the server. The oracle classifies the server response
// as in the lecture:
//   valid response  the value is rejected with a 4xx and a message, or ignored
//   fault           the server answers with a 5xx error
//   exposure        the invalid value is stored (checked in the database)
//
// These tests open no browser; they run once in the "api" project.

const { test, expect, models, configureStubs, stubState } = require('../support/fixtures');
const { login, postCampground, postReview, postRegister, pageMessage } = require('../support/http');
const { gif, pdf, empty, largeJpeg } = require('../support/files');

const { User, Campground, Review } = models;
const defect = (id, text) => ({ annotation: { type: 'defect', description: `${id} ${text}` } });

const VALID_PASSWORD = 'valid-pass-1';

test.describe('BYP-V registration form', () => {
    test('BYP-V-01 password of 1 character is rejected', defect('D04', 'password length checked only in the browser'),
        async ({ request }) => {
            const response = await postRegister(request, { username: 'shortpw', email: 'shortpw@yelpcamp.test', password: 'a' });
            expect(response.status()).toBeLessThan(500);
            expect(await User.countDocuments({ username: 'shortpw' }), 'account created').toBe(0);
        });

    test('BYP-V-02 malformed email address is rejected', defect('D05', 'email format checked only in the browser'),
        async ({ request }) => {
            const response = await postRegister(request, { username: 'bademail', email: 'not-an-email', password: VALID_PASSWORD });
            expect(response.status()).toBeLessThan(500);
            expect(await User.countDocuments({ username: 'bademail' }), 'account created').toBe(0);
        });

    test('BYP-V-03 an email already in use gets a clear message, not a database error',
        defect('D06', 'duplicate email shows the raw MongoDB error'),
        async ({ request }) => {
            const response = await postRegister(request, { username: 'newname', email: 'owner@yelpcamp.test', password: VALID_PASSWORD });
            expect(response.status()).toBe(302);
            expect(await User.countDocuments({ email: 'owner@yelpcamp.test' }), 'accounts with that email').toBe(1);

            const message = pageMessage(await (await request.get('/register')).text());
            expect(message, 'message shown to the user').toMatch(/email/i);
            expect(message, 'no database internals').not.toMatch(/E11000|duplicate key|index|collection|yelp-camp/i);
        });
});

test.describe('BYP-V campground form', () => {
    test.beforeEach(async ({ request }) => {
        await login(request, 'owner');
    });

    test('BYP-V-04 a title of 100,000 characters is rejected', defect('D08', 'no maximum length on text fields'),
        async ({ request }) => {
            const title = 'x'.repeat(100_000);
            const response = await postCampground(request, { 'campground[title]': title });
            expect(response.status()).toBeLessThan(500);
            expect(await Campground.countDocuments({ title }), 'stored').toBe(0);
        });

    test('BYP-V-05 a title of only spaces is rejected', defect('D08', 'blank titles are accepted'),
        async ({ request }) => {
            const response = await postCampground(request, { 'campground[title]': '   ' });
            expect(response.status()).toBe(400);
            expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
        });

    test('BYP-V-06 ordinary text with &, < and > is accepted', defect('D09', 'legitimate text rejected as HTML'),
        async ({ request }) => {
            const response = await postCampground(request, {
                'campground[title]': 'Tom & Jerry Camp',
                'campground[description]': 'Price < 20 per night, kids > 5 stay free'
            });
            expect(response.status(), pageMessage(await response.text())).toBe(302);
            const stored = await Campground.findOne({ title: 'Tom & Jerry Camp' }).lean();
            expect(stored?.description).toBe('Price < 20 per night, kids > 5 stay free');
        });

    test('BYP-V-07 a script tag in the title is rejected with a message', async ({ request }) => {
        const response = await postCampground(request, { 'campground[title]': '<script>alert(1)</script>' });
        expect(response.status()).toBe(400);
        expect(pageMessage(await response.text())).toMatch(/must not include HTML/);
        expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
    });

    for (const price of ['-0.01', '12abc', '1e400', '99999999999999999999', 'NaN', 'Infinity', '']) {
        test(`BYP-V-08 price "${price}" is rejected`, async ({ request }) => {
            const response = await postCampground(request, { 'campground[price]': price });
            expect(response.status()).toBe(400);
            expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
        });
    }

    for (const [price, stored] of [['0', 0], ['0.01', 0.01]]) {
        test(`BYP-V-09 boundary price "${price}" is accepted`, async ({ request }) => {
            const response = await postCampground(request, { 'campground[price]': price });
            expect(response.status(), pageMessage(await response.text())).toBe(302);
            const camp = await Campground.findOne({ title: 'Bypass Test Camp' }).lean();
            expect(camp.price).toBe(stored);
        });
    }

    test('BYP-V-12 a location the geocoder cannot find gets a message, not a server error',
        defect('D10', 'unresolvable location crashes campground creation'),
        async ({ request }) => {
            await configureStubs({ maptiler: { mode: 'empty' } });
            const response = await postCampground(request, { 'campground[location]': 'zzqqxx no such place' });
            expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);
            expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
        });
});

test.describe('BYP-V image uploads', () => {
    test.beforeEach(async ({ request }) => {
        await login(request, 'owner');
    });

    for (const [label, file] of [['a PDF', pdf()], ['a GIF', gif()], ['an empty file', empty()]]) {
        test(`BYP-V-13 uploading ${label} is refused with a message, not a server error`,
            defect('D27', 'refused image uploads return a 500 error page'),
            async ({ request }) => {
                const response = await postCampground(request, {}, [file]);
                expect(response.status(), pageMessage(await response.text())).toBeGreaterThanOrEqual(400);
                expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);
                expect(await Campground.countDocuments(), 'campgrounds').toBe(3);
                expect((await stubState()).files, 'stored files').toEqual([]);
            });
    }

    test('BYP-V-13 uploading a 20 MB image does not cause a server error', async ({ request }) => {
        const response = await postCampground(request, {}, [largeJpeg(20)]);
        expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);
    });
});

test.describe('BYP-V review form', () => {
    test.beforeEach(async ({ request }) => {
        await login(request, 'reviewer');
    });

    for (const rating of ['0', '2.5']) {
        test(`BYP-V-10 rating "${rating}" is rejected`, defect('D07', 'ratings of 0 and fractions are stored'),
            async ({ request, seed }) => {
                const body = `Rating ${rating} review`;
                const response = await postReview(request, seed.campgrounds.one._id, { 'review[rating]': rating, 'review[body]': body });
                expect(response.status()).toBeLessThan(500);
                expect(await Review.countDocuments({ body }), 'stored').toBe(0);
            });
    }

    for (const rating of ['-1', '5.01', '6', 'five']) {
        test(`BYP-V-11 rating "${rating}" is rejected with a message`, async ({ request, seed }) => {
            const body = `Rating ${rating} review`;
            const response = await postReview(request, seed.campgrounds.one._id, { 'review[rating]': rating, 'review[body]': body });
            expect(response.status()).toBe(400);
            expect(pageMessage(await response.text()), 'message naming the field').toContain('"review.rating"');
            expect(await Review.countDocuments({ body }), 'stored').toBe(0);
        });
    }
});

test.describe('BYP-V ids in the URL', () => {
    test('BYP-V-14 a malformed campground id gets "not found", not a server error',
        defect('D11', 'malformed id causes a database cast error'),
        async ({ request }) => {
            const response = await request.get('/campgrounds/abc', { maxRedirects: 0 });
            expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);
        });

    const missingId = '64b000000000000000000000';
    for (const [method, path] of [['GET', `/campgrounds/${missingId}/edit`], ['PUT', `/campgrounds/${missingId}?_method=PUT`], ['DELETE', `/campgrounds/${missingId}?_method=DELETE`]]) {
        test(`BYP-V-15 ${method} on a campground that does not exist gets "not found", not a server error`,
            defect('D12', 'ownership check dereferences a missing campground'),
            async ({ request }) => {
                await login(request, 'owner');
                const response = method === 'GET'
                    ? await request.get(path, { maxRedirects: 0 })
                    : await request.post(path, { form: { 'campground[title]': 'x' }, maxRedirects: 0 });
                expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);
            });
    }
});

test.describe('BYP-V login form', () => {
    test('BYP-V-16 a query operator in the username does not log anyone in', async ({ request }) => {
        const response = await request.post('/login', {
            form: { 'username[$ne]': 'nobody', password: 'anything' },
            maxRedirects: 0
        });
        expect(response.status()).toBe(302);
        expect(response.headers().location).toBe('/login');
        const after = await request.get('/campgrounds/new', { maxRedirects: 0 });
        expect(after.headers().location, 'still logged out').toBe('/login');
    });
});

// BYP-V-17: the lecture's security-violation inputs, sent in every free-text
// field. Oracle: the server never answers 5xx, and a value that is accepted is
// stored exactly as sent.
const SPECIAL_INPUTS = {
    'empty string': '',
    'comma': 'Pine, Oak',
    'quotes': `O'Brien "Camp"`,
    'tag symbols': '<b>bold</b>',
    'directory path': '../../etc/passwd',
    'leading slash': '/campgrounds',
    'leading period': '.hidden',
    'ampersand': 'Fish & Chips',
    'control characters': 'line one\nline two\u0000end',
    'high-bit characters': 'Café þÿ'
};

// Each field: how to submit a value, and how to read back what was stored.
const FIELDS = {
    'register username': {
        submit: (request, value) => postRegister(request, { username: value, email: 'matrix@yelpcamp.test', password: VALID_PASSWORD }),
        stored: async () => (await User.findOne({ email: 'matrix@yelpcamp.test' }).lean())?.username
    },
    'register email': {
        submit: (request, value) => postRegister(request, { username: 'matrixuser', email: value, password: VALID_PASSWORD }),
        stored: async () => (await User.findOne({ username: 'matrixuser' }).lean())?.email
    },
    'login username': {
        submit: (request, value) => request.post('/login', { form: { username: value, password: VALID_PASSWORD }, maxRedirects: 0 }),
        stored: async () => undefined
    },
    'campground title': {
        login: 'owner',
        submit: (request, value) => postCampground(request, { 'campground[title]': value, 'campground[description]': 'matrix' }),
        stored: async () => (await Campground.findOne({ description: 'matrix' }).lean())?.title
    },
    'campground location': {
        login: 'owner',
        submit: (request, value) => postCampground(request, { 'campground[location]': value, 'campground[description]': 'matrix' }),
        stored: async () => (await Campground.findOne({ description: 'matrix' }).lean())?.location
    },
    'campground description': {
        login: 'owner',
        submit: (request, value) => postCampground(request, { 'campground[title]': 'Matrix Camp', 'campground[description]': value }),
        stored: async () => (await Campground.findOne({ title: 'Matrix Camp' }).lean())?.description
    },
    'review body': {
        login: 'reviewer',
        submit: (request, value, seed) => postReview(request, seed.campgrounds.three._id, { 'review[rating]': '3', 'review[body]': value }),
        stored: async seed => {
            const camp = await Campground.findById(seed.campgrounds.three._id).populate('reviews').lean();
            return camp.reviews[0]?.body;
        }
    }
};

test.describe('BYP-V-17 security-violation inputs in every text field', () => {
    for (const [fieldName, field] of Object.entries(FIELDS)) {
        for (const [inputName, value] of Object.entries(SPECIAL_INPUTS)) {
            test(`BYP-V-17 ${fieldName}: ${inputName}`, async ({ request, seed }) => {
                if (field.login) await login(request, field.login);
                const response = await field.submit(request, value, seed);
                expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);

                const stored = await field.stored(seed);
                if (stored !== undefined) {
                    expect(stored, 'accepted value is stored exactly as sent').toBe(value);
                }
            });
        }
    }
});
