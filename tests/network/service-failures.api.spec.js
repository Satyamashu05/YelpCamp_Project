// NET: failures of the services the server depends on, request level.
//
//   NET-07  geocoding fails while creating a campground
//   NET-08  geocoding fails while editing a campground
//   NET-09  the image upload service fails
//   NET-10  the image delete service fails while editing
//   NET-11  the database becomes unreachable
//   NET-12  the same campground submitted twice on purpose (the deliberate
//           counterpart of NET-02 and NET-03)
//
// MapTiler and Cloudinary failures are switched on through the stand-ins
// (tests/support/service-stubs.js). The database failure pauses the Docker
// Compose MongoDB container.

const { execSync } = require('node:child_process');
const { test, expect, models, configureStubs } = require('../support/fixtures');
const { login, campgroundForm, multipart, postCampground, pageMessage } = require('../support/http');
const { jpeg } = require('../support/files');

const { Campground } = models;
const defect = (id, text) => ({ annotation: { type: 'defect', description: `${id} ${text}` } });

const updateCampground = (client, id, fields, extra = {}) => client.post(`/campgrounds/${id}?_method=PUT`, {
    multipart: multipart({ ...campgroundForm(fields), ...extra }),
    maxRedirects: 0
});

test.describe('NET-07 geocoding fails while creating a campground', () => {
    const modes = {
        'returns HTTP 500': { mode: 'error' },
        'times out': { mode: 'timeout', timeoutMs: 2000 },
        'returns a malformed answer': { mode: 'malformed' }
    };
    for (const [label, maptiler] of Object.entries(modes)) {
        test(`NET-07 geocoder ${label}: message shown, nothing stored`,
            defect('D10', 'geocoding failure crashes campground creation'),
            async ({ request }) => {
                await login(request, 'owner');
                await configureStubs({ maptiler });
                const response = await postCampground(request, { 'campground[title]': 'Geocode Failure Camp' });
                expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);
                expect(await Campground.countDocuments({ title: 'Geocode Failure Camp' }), 'stored').toBe(0);
            });
    }
});

test('NET-08 geocoding fails while editing: the campground is left unchanged',
    defect('D19', 'edit saves fields before calling external services'),
    async ({ request, seed }) => {
        await login(request, 'owner');
        await configureStubs({ maptiler: { mode: 'error' } });
        await updateCampground(request, seed.campgrounds.one._id, {
            'campground[title]': 'Half Updated', 'campground[location]': 'Portland, Oregon'
        });
        const camp = await Campground.findById(seed.campgrounds.one._id).lean();
        expect({ title: camp.title, location: camp.location }, 'campground after a failed edit')
            .toEqual({ title: 'Seed Camp One', location: 'Austin, Texas' });
    });

test('NET-09 the upload service fails: message shown, nothing stored',
    defect('D27', 'upload errors return a 500 error page'),
    async ({ request }) => {
        await login(request, 'owner');
        await configureStubs({ cloudinary: { upload: 'error' } });
        const response = await postCampground(request, { 'campground[title]': 'Upload Failure Camp' }, [jpeg()]);
        expect(response.status(), pageMessage(await response.text())).toBeLessThan(500);
        expect(await Campground.countDocuments({ title: 'Upload Failure Camp' }), 'stored').toBe(0);
    });

test('NET-10 the delete service fails while editing: all or nothing is saved',
    defect('D19', 'edit saves fields before calling external services'),
    async ({ request, seed }) => {
        await login(request, 'owner');
        await configureStubs({ cloudinary: { destroy: 'error' } });
        await updateCampground(request, seed.campgrounds.one._id, { 'campground[title]': 'Renamed During Outage' }, {
            'deleteImages[]': 'YelpCamp/seed-1'
        });
        const camp = await Campground.findById(seed.campgrounds.one._id).lean();
        const state = { title: camp.title, images: camp.images.map(i => i.filename) };
        const nothingSaved = { title: 'Seed Camp One', images: ['YelpCamp/seed-1', 'YelpCamp/seed-2'] };
        const everythingSaved = { title: 'Renamed During Outage', images: ['YelpCamp/seed-2'] };
        expect([nothingSaved, everythingSaved], 'campground is either untouched or fully updated').toContainEqual(state);
    });

test.describe('NET-11 the database becomes unreachable', () => {
    const container = 'yelpcamp-mongo-test';
    const docker = command => execSync(`docker ${command} ${container}`, { stdio: 'ignore' });
    const containerRunning = () => {
        try {
            return execSync(`docker inspect -f "{{.State.Running}}" ${container}`).toString().trim() === 'true';
        } catch {
            return false;
        }
    };

    test.beforeEach(() => {
        test.skip(!containerRunning(), 'needs the Docker Compose test database (npm run db:test:up)');
    });

    test('NET-11 while the database is down, a page request is answered within 5 seconds',
        defect('D31', 'requests hang while the database is unreachable'),
        async ({ request }) => {
            test.setTimeout(60_000);
            docker('pause');
            const started = Date.now();
            let outcome;
            try {
                const response = await request.get('/campgrounds', { timeout: 15_000 });
                outcome = `HTTP ${response.status()}`;
            } catch {
                outcome = 'no answer within 15 s';
            } finally {
                docker('unpause');
            }
            const seconds = (Date.now() - started) / 1000;
            test.info().annotations.push({ type: 'result', description: `${outcome} after ${seconds.toFixed(1)} s` });
            expect(seconds, 'seconds until the user got an answer').toBeLessThan(5);
        });

    test('NET-11b after a 5-second database outage the app recovers without a restart', async ({ request }) => {
        test.setTimeout(60_000);
        docker('pause');
        await new Promise(resolve => setTimeout(resolve, 5000));
        docker('unpause');
        const response = await request.get('/campgrounds', { timeout: 30_000 });
        expect(response.status()).toBe(200);
        expect(await response.text()).toContain('Seed Camp One');
    });
});

test('NET-12 the same owner cannot create the same campground twice',
    defect('D29', 'no duplicate check on campgrounds'),
    async ({ request }) => {
        await login(request, 'owner');
        const fields = { 'campground[title]': 'Twice Camp', 'campground[location]': 'Portland, Oregon' };
        expect((await postCampground(request, fields)).status(), 'first submission').toBe(302);
        const second = await postCampground(request, fields);
        expect(second.status()).toBeLessThan(500);
        expect(await Campground.countDocuments({ title: 'Twice Camp', location: 'Portland, Oregon' }), 'copies').toBe(1);
    });
