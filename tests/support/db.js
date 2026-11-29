// Direct access to the test database: reset it to a known state before each
// test, and check data invariants after each test.
//
// Uses the app's own Mongoose models so users get real password hashes and
// can log in through the app.

const mongoose = require('mongoose');
const { TEST_DB_URL } = require('./env');
const User = require('../../models/user');
const Campground = require('../../models/campground');
const Review = require('../../models/review');

const models = { User, Campground, Review };

// Images already hosted on Cloudinary, so pages show real pictures.
const IMAGE_A = 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753939180/YelpCamp/xlszh5qeyhap3u8ddf7x.jpg';
const IMAGE_B = 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753906370/YelpCamp/ouakg040vpsqphifjbbk.jpg';

// The three users every test starts with.
const USERS = {
    owner: { username: 'owner', email: 'owner@yelpcamp.test', password: 'owner-pass-1' },
    reviewer: { username: 'reviewer', email: 'reviewer@yelpcamp.test', password: 'reviewer-pass-1' },
    stranger: { username: 'stranger', email: 'stranger@yelpcamp.test', password: 'stranger-pass-1' }
};

let connecting;
function connect() {
    if (!connecting) {
        mongoose.set('strictQuery', true);
        connecting = mongoose.connect(TEST_DB_URL, { serverSelectionTimeoutMS: 5000 })
            .catch(err => {
                connecting = undefined;
                throw new Error(`Cannot reach the test database at ${TEST_DB_URL}. `
                    + `Start it with "npm run db:test:up". (${err.message})`);
            });
    }
    return connecting;
}

async function clearDatabase() {
    await connect();
    const db = mongoose.connection.db;
    for (const name of ['users', 'campgrounds', 'reviews', 'sessions']) {
        await db.collection(name).deleteMany({});
    }
}

// Empties the database and creates:
//   users        owner, reviewer, stranger
//   campgrounds  "Seed Camp One"   owner, 2 images, no reviews
//                "Seed Camp Two"   owner, 1 image, 1 review by reviewer (4 stars)
//                "Seed Camp Three" owner, no images, no reviews
// Returns the created documents so tests can use their ids.
async function resetAndSeed() {
    await clearDatabase();

    const users = {};
    for (const [key, { username, email, password }] of Object.entries(USERS)) {
        users[key] = await User.register(new User({ username, email }), password);
    }

    const base = { author: users.owner._id, description: 'A seeded campground for testing.' };
    const one = await Campground.create({
        ...base,
        title: 'Seed Camp One',
        location: 'Austin, Texas',
        price: 25,
        geometry: { type: 'Point', coordinates: [-97.7430608, 30.267153] },
        images: [
            { url: IMAGE_A, filename: 'YelpCamp/seed-1' },
            { url: IMAGE_B, filename: 'YelpCamp/seed-2' }
        ]
    });
    const two = await Campground.create({
        ...base,
        title: 'Seed Camp Two',
        location: 'Denver, Colorado',
        price: 40,
        geometry: { type: 'Point', coordinates: [-104.990251, 39.7392358] },
        images: [{ url: IMAGE_B, filename: 'YelpCamp/seed-3' }]
    });
    const three = await Campground.create({
        ...base,
        title: 'Seed Camp Three',
        location: 'Seattle, Washington',
        price: 0,
        geometry: { type: 'Point', coordinates: [-122.3320708, 47.6062095] },
        images: []
    });

    const review = await Review.create({ body: 'Lovely spot by the river.', rating: 4, author: users.reviewer._id });
    two.reviews.push(review._id);
    await two.save();

    return { users, campgrounds: { one, two, three }, reviews: { onTwo: review } };
}

// Data invariants that must hold after every test, whatever the test did.
// Returns a list of violations; an empty list means the data is consistent.
// `stubFiles` is the list of files held by the Cloudinary stand-in.
async function checkInvariants(stubFiles = []) {
    await connect();
    const db = mongoose.connection.db;
    const users = await db.collection('users').find().toArray();
    const campgrounds = await db.collection('campgrounds').find().toArray();
    const reviews = await db.collection('reviews').find().toArray();

    const userIds = new Set(users.map(u => String(u._id)));
    const reviewIds = new Set(reviews.map(r => String(r._id)));
    const violations = [];
    const label = c => `campground "${c.title}" (${c._id})`;

    const reviewOwners = new Map();
    for (const c of campgrounds) {
        // I1 every campground's author exists
        if (!userIds.has(String(c.author))) violations.push(`I1 ${label(c)} has a missing author ${c.author}`);

        // I2 every review listed on a campground exists
        for (const r of c.reviews || []) {
            if (!reviewIds.has(String(r))) violations.push(`I2 ${label(c)} lists a missing review ${r}`);
            reviewOwners.set(String(r), (reviewOwners.get(String(r)) || 0) + 1);
        }

        // I5 geometry is a valid point
        const coords = c.geometry && c.geometry.coordinates;
        const validPoint = c.geometry && c.geometry.type === 'Point' && Array.isArray(coords) && coords.length === 2
            && Math.abs(coords[0]) <= 180 && Math.abs(coords[1]) <= 90;
        if (!validPoint) violations.push(`I5 ${label(c)} has invalid geometry ${JSON.stringify(c.geometry)}`);

        // I6 price and title are sensible
        if (typeof c.price !== 'number' || !(c.price >= 0)) violations.push(`I6 ${label(c)} has invalid price ${c.price}`);
        if (typeof c.title !== 'string' || c.title.trim() === '') violations.push(`I6 ${label(c)} has a blank title`);
    }

    for (const r of reviews) {
        // I3 every review is listed by exactly one campground
        const owners = reviewOwners.get(String(r._id)) || 0;
        if (owners !== 1) violations.push(`I3 review ${r._id} is listed by ${owners} campgrounds`);

        // I4 every review's author exists
        if (!userIds.has(String(r.author))) violations.push(`I4 review ${r._id} has a missing author ${r.author}`);

        // I6 rating is a whole number from 1 to 5
        if (!Number.isInteger(r.rating) || r.rating < 1 || r.rating > 5) {
            violations.push(`I6 review ${r._id} has invalid rating ${r.rating}`);
        }
    }

    // I7 usernames and emails are unique
    for (const field of ['username', 'email']) {
        const seen = new Set();
        for (const u of users) {
            const value = String(u[field]).toLowerCase();
            if (seen.has(value)) violations.push(`I7 duplicate ${field} "${u[field]}"`);
            seen.add(value);
        }
    }

    // I8 uploaded files and campground images match. Only files created by
    // the Cloudinary stand-in (ids containing "/test-") are checked.
    const referenced = new Set(campgrounds.flatMap(c => (c.images || []).map(i => i.filename)));
    const stored = new Set(stubFiles.map(f => f.public_id));
    for (const id of stored) {
        if (!referenced.has(id)) violations.push(`I8 uploaded file ${id} is not used by any campground`);
    }
    for (const id of referenced) {
        if (id && id.includes('/test-') && !stored.has(id)) violations.push(`I8 campground image ${id} has no stored file`);
    }

    return violations;
}

async function disconnect() {
    if (connecting) {
        await mongoose.disconnect();
        connecting = undefined;
    }
}

module.exports = { USERS, models, connect, clearDatabase, resetAndSeed, checkInvariants, disconnect };
