// Seeds the database with sample campgrounds owned by an existing user.
//
// Usage:
//   node seeds/index.js [--count 50] [--author <username>] [--seed 1] [--append]
//   npm run seed -- --count 50 --author Satyam
//
//   --count   number of campgrounds to create (1-1000, default 50)
//   --author  username of the owner; defaults to the first registered user
//   --seed    random seed; the same seed always produces the same campgrounds
//   --append  keep existing campgrounds and reviews instead of deleting them

if (process.env.NODE_ENV !== "production") {
    require('dotenv').config({ quiet: true });
}

const { parseArgs } = require('node:util');
const mongoose = require('mongoose');
const cities = require('./cities');
const { descriptors, places } = require('./seedHelpers');
const Campground = require('../models/campground');
const Review = require('../models/review');
const User = require('../models/user');

const dbUrl = process.env.DB_URL || 'mongodb://127.0.0.1:27017/yelp-camp';

const IMAGES = [
    {
        url: 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753939180/YelpCamp/xlszh5qeyhap3u8ddf7x.jpg',
        filename: 'YelpCamp/xlszh5qeyhap3u8ddf7x'
    },
    {
        url: 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753906370/YelpCamp/ouakg040vpsqphifjbbk.jpg',
        filename: 'YelpCamp/ouakg040vpsqphifjbbk'
    }
];

const DESCRIPTION = 'Lorem ipsum dolor sit amet consectetur, adipisicing elit. Quidem velit, aperiam iure tempora rerum beatae libero odio laboriosam nisi vel dicta dolore eum consequatur eveniet provident in consectetur quibusdam ullam.';

function parseOptions() {
    const { values } = parseArgs({
        options: {
            count: { type: 'string', default: '50' },
            author: { type: 'string' },
            seed: { type: 'string', default: '1' },
            append: { type: 'boolean', default: false }
        }
    });

    const count = Number(values.count);
    if (!Number.isInteger(count) || count < 1 || count > 1000) {
        throw new Error(`--count must be a whole number from 1 to 1000, got "${values.count}"`);
    }
    const seed = Number(values.seed);
    if (!Number.isInteger(seed)) {
        throw new Error(`--seed must be a whole number, got "${values.seed}"`);
    }
    return { count, seed, author: values.author, append: values.append };
}

// Small deterministic random number generator (mulberry32), so a given
// --seed always produces the same campgrounds.
function createRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

async function findAuthor(username) {
    if (username) {
        const user = await User.findOne({ username });
        if (!user) {
            const existing = (await User.find({}, 'username')).map(u => u.username);
            throw new Error(`No user named "${username}". Registered users: ${existing.join(', ') || 'none'}`);
        }
        return user;
    }
    const user = await User.findOne({}).sort({ _id: 1 });
    if (!user) {
        throw new Error('No users in the database. Register a user in the app first, then run the seed.');
    }
    return user;
}

function buildCampgrounds(count, authorId, random) {
    const pick = array => array[Math.floor(random() * array.length)];
    const campgrounds = [];
    for (let i = 0; i < count; i++) {
        const city = pick(cities);
        campgrounds.push({
            author: authorId,
            title: `${pick(descriptors)} ${pick(places)}`,
            location: `${city.city}, ${city.state}`,
            geometry: {
                type: 'Point',
                coordinates: [city.longitude, city.latitude]
            },
            images: random() < 0.5 ? IMAGES : [...IMAGES].reverse(),
            price: 10 + Math.floor(random() * 90),
            description: DESCRIPTION
        });
    }
    return campgrounds;
}

async function seedDB() {
    const options = parseOptions();

    await mongoose.connect(dbUrl);
    console.log(`Connected to ${dbUrl.includes('mongodb+srv') ? 'MongoDB Atlas' : dbUrl}`);

    try {
        const author = await findAuthor(options.author);

        if (!options.append) {
            // Reviews only exist on campgrounds, so clearing both leaves no orphans.
            const removedCampgrounds = await Campground.deleteMany({});
            const removedReviews = await Review.deleteMany({});
            console.log(`Removed ${removedCampgrounds.deletedCount} campgrounds and ${removedReviews.deletedCount} reviews`);
        }

        const campgrounds = buildCampgrounds(options.count, author._id, createRandom(options.seed));
        await Campground.insertMany(campgrounds);
        console.log(`Created ${campgrounds.length} campgrounds owned by "${author.username}" (seed ${options.seed})`);
    } finally {
        await mongoose.connection.close();
    }
}

seedDB().catch(err => {
    console.error(`Seeding failed: ${err.message}`);
    process.exitCode = 1;
});
