// Generates tests/session-replay/sessions.json: twelve user sessions recorded
// from realistic journeys through the real UI in Chromium.
//
//   npm run db:test:up
//   npm run sessions:record
//
// It starts its own copy of the app (port 3005, database yelp-camp-record) with
// the service stand-ins and the session recorder loaded, resets the database
// to the standard seed before each journey, and drives each journey as a
// separate user. Afterwards it groups the recorded requests by user into
// sessions and writes them, with the information the replayer needs to map
// recorded ids onto the ids of a fresh database.

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const PORT = 3005;
const STUB_PORT = 3905;
const DB_URL = 'mongodb://127.0.0.1:27018/yelp-camp-record';
const OUTPUT = path.join(__dirname, 'sessions.json');
const LOG = path.join(os.tmpdir(), `yelpcamp-sessions-${process.pid}.jsonl`);

// The helpers below read these when they are loaded.
process.env.TEST_DB_URL = DB_URL;
process.env.STUB_CONTROL_PORT = String(STUB_PORT);

const { chromium } = require('@playwright/test');
const mongoose = require('mongoose');
const { USERS, resetAndSeed, disconnect } = require('../support/db');
const { resetStubs } = require('../support/stubs');
const { jpeg, png } = require('../support/files');
const {
    registerViaUi, loginViaUi, fillLoginForm, logoutViaUi, fillCampgroundForm,
    createCampgroundViaUi, postReviewViaUi, deleteCampgroundButton, deleteReviewButton
} = require('../support/ui');

const BASE_URL = `http://localhost:${PORT}`;
const view = (page, title) => page.getByRole('link', { name: `View ${title}` }).click();
const browse = page => page.getByRole('link', { name: /Campgrounds/ }).first().click();
const camp = (id, title, extra = {}) => ({
    title, location: 'Portland, Oregon', price: 24, description: `Created in session ${id}.`, ...extra
});

// Each journey is one user's visit. Titles and review texts are unique per
// journey so the replayer can find the same records again.
const JOURNEYS = [
    {
        id: 'S01', persona: 'Guest browses two campgrounds and opens the login page',
        run: async page => {
            await page.goto('/');
            await page.getByRole('link', { name: 'View Campgrounds' }).click();
            await view(page, 'Seed Camp One');
            await browse(page);
            await view(page, 'Seed Camp Two');
            await page.goto('/login');
        }
    },
    {
        id: 'S02', persona: 'New user registers, reviews a campground and logs out',
        run: async page => {
            await registerViaUi(page, { username: 'hiker02', email: 'hiker02@yelpcamp.test', password: 'hiker02-pass' });
            await view(page, 'Seed Camp One');
            await postReviewViaUi(page, { rating: 5, body: 'S02 loved the river walk' });
            await logoutViaUi(page);
        }
    },
    {
        id: 'S03', persona: 'Owner creates a campground with a photo, then raises its price',
        run: async page => {
            await loginViaUi(page, USERS.owner);
            await createCampgroundViaUi(page, camp('S03', 'S03 Maple Hollow', { images: [jpeg('maple.jpg')] }));
            await page.getByRole('link', { name: 'Edit' }).click();
            await fillCampgroundForm(page, { price: 28 });
            await page.getByRole('button', { name: 'Update Campground' }).click();
            await logoutViaUi(page);
        }
    },
    {
        id: 'S04', persona: 'Reviewer reviews one campground and deletes an old review',
        run: async page => {
            await loginViaUi(page, USERS.reviewer);
            await view(page, 'Seed Camp Three');
            await postReviewViaUi(page, { rating: 3, body: 'S04 quiet but no shade' });
            await browse(page);
            await view(page, 'Seed Camp Two');
            await deleteReviewButton(page, 'Lovely spot by the river.').click();
            await logoutViaUi(page);
        }
    },
    {
        id: 'S05', persona: "Stranger tries to edit someone else's campground, then reviews it",
        run: async (page, seed) => {
            await loginViaUi(page, USERS.stranger);
            await view(page, 'Seed Camp One');
            await page.goto(`/campgrounds/${seed.campgrounds.one._id}/edit`);
            await postReviewViaUi(page, { rating: 4, body: 'S05 good value for money' });
            await logoutViaUi(page);
        }
    },
    {
        id: 'S06', persona: 'Owner deletes a campground',
        run: async page => {
            await loginViaUi(page, USERS.owner);
            await view(page, 'Seed Camp Three');
            await deleteCampgroundButton(page).click();
            await logoutViaUi(page);
        }
    },
    {
        id: 'S07', persona: 'Guest is sent to login, then creates and deletes a campground',
        run: async page => {
            await page.goto('/campgrounds/new');
            await fillLoginForm(page, USERS.stranger);
            await fillCampgroundForm(page, camp('S07', 'S07 Pop-up Camp'));
            await page.getByRole('button', { name: 'Add campground' }).click();
            await deleteCampgroundButton(page).click();
            await logoutViaUi(page);
        }
    },
    {
        id: 'S08', persona: 'Reviewer mistypes the password, logs in, leaves a low rating',
        run: async page => {
            await loginViaUi(page, { username: 'reviewer', password: 'wrong-password' });
            await fillLoginForm(page, USERS.reviewer);
            await view(page, 'Seed Camp One');
            await postReviewViaUi(page, { rating: 2, body: 'S08 too crowded at weekends' });
            await browse(page);
            await logoutViaUi(page);
        }
    },
    {
        id: 'S09', persona: 'New user picks a taken name, registers, creates with two photos, removes one',
        run: async page => {
            await registerViaUi(page, { username: 'owner', email: 'camper09@yelpcamp.test', password: 'camper09-pass' });
            await registerViaUi(page, { username: 'camper09', email: 'camper09@yelpcamp.test', password: 'camper09-pass' });
            await createCampgroundViaUi(page, camp('S09', 'S09 Twin Peaks', { images: [jpeg('peak-1.jpg'), png('peak-2.png')] }));
            await page.getByRole('link', { name: 'Edit' }).click();
            await page.locator('input[name="deleteImages[]"]').first().check();
            await page.getByRole('button', { name: 'Update Campground' }).click();
            await logoutViaUi(page);
        }
    },
    {
        id: 'S10', persona: "Owner moves a campground's location",
        run: async page => {
            await loginViaUi(page, USERS.owner);
            await view(page, 'Seed Camp Two');
            await page.getByRole('link', { name: 'Edit' }).click();
            await fillCampgroundForm(page, { location: 'Madison, Wisconsin' });
            await page.getByRole('button', { name: 'Update Campground' }).click();
            await logoutViaUi(page);
        }
    },
    {
        id: 'S11', persona: 'Reviewer reviews the campground the owner deletes in S06',
        run: async page => {
            await loginViaUi(page, USERS.reviewer);
            await view(page, 'Seed Camp Three');
            await postReviewViaUi(page, { rating: 5, body: 'S11 amazing night sky' });
            await logoutViaUi(page);
        }
    },
    {
        id: 'S12', persona: 'Stranger posts a review and then deletes it',
        run: async page => {
            await loginViaUi(page, USERS.stranger);
            await view(page, 'Seed Camp Two');
            await postReviewViaUi(page, { rating: 3, body: 'S12 decent for one night' });
            await deleteReviewButton(page, 'S12 decent for one night').click();
            await logoutViaUi(page);
        }
    }
];

// Every campground and review id seen so far, with the titles or review texts
// it had, so the replayer can find the same record in a fresh database.
const ids = {};
const images = {};
async function snapshot() {
    const db = mongoose.connection.db;
    for (const c of await db.collection('campgrounds').find().toArray()) {
        const entry = (ids[String(c._id)] ||= { kind: 'campground', keys: [] });
        if (!entry.keys.includes(c.title)) entry.keys.push(c.title);
        (c.images || []).forEach((img, index) => { images[img.filename] ||= { campground: c.title, index }; });
    }
    for (const r of await db.collection('reviews').find().toArray()) {
        ids[String(r._id)] ||= { kind: 'review', keys: [r.body] };
    }
}

async function waitForApp(app) {
    for (let i = 0; i < 180; i++) {
        if (app.exitCode !== null) throw new Error('The app exited during startup. Is the test database running?');
        try {
            if ((await fetch(BASE_URL)).ok) return;
        } catch { /* not up yet */ }
        await new Promise(resolve => setTimeout(resolve, 1000));
    }
    throw new Error('The app did not start within 3 minutes.');
}

async function main() {
    fs.rmSync(LOG, { force: true });
    const app = spawn('node', [
        '--require', './tests/support/service-stubs.js',
        '--require', './tests/support/session-recorder.js',
        'app.js'
    ], {
        cwd: ROOT,
        stdio: 'ignore',
        env: { ...process.env, NODE_ENV: 'test', PORT: String(PORT), DB_URL, STUB_CONTROL_PORT: String(STUB_PORT), SESSION_LOG: LOG }
    });

    const browser = await chromium.launch();
    try {
        await waitForApp(app);
        for (const journey of JOURNEYS) {
            await resetStubs();
            const seed = await resetAndSeed();
            await snapshot();

            const context = await browser.newContext({ baseURL: BASE_URL });
            await context.addCookies([{ name: 'recorder_client', value: journey.id, url: BASE_URL }]);
            const page = await context.newPage();
            // Snapshot after every page load, so records deleted later are still known.
            page.on('load', () => { snapshot().catch(() => {}); });
            await journey.run(page, seed);
            await page.waitForLoadState('load');
            await snapshot();
            await context.close();
            console.log(`recorded ${journey.id}: ${journey.persona}`);
        }
    } finally {
        await browser.close();
        app.kill();
    }

    const entries = fs.readFileSync(LOG, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    const sessions = JOURNEYS.map(({ id, persona }) => ({
        id,
        persona,
        requests: entries
            .filter(e => e.client === id)
            .sort((a, b) => a.time - b.time)
            .map(({ client, time, ...request }) => request)
    }));

    const output = {
        description: 'User sessions recorded from the YelpCamp UI by tests/session-replay/record-sessions.js. '
            + 'Each session starts from the standard test seed. Passwords are masked as ***.',
        ids,
        images,
        sessions
    };
    fs.writeFileSync(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);
    fs.rmSync(LOG, { force: true });

    await mongoose.connection.db.dropDatabase();
    await disconnect();
    const total = sessions.reduce((n, s) => n + s.requests.length, 0);
    console.log(`wrote ${sessions.length} sessions, ${total} requests, to ${path.relative(ROOT, OUTPUT)}`);
}

main().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
