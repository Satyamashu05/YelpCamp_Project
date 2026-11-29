// Replays recorded user sessions (sessions.json) as HTTP requests.
//
// Recorded ids cannot be reused: every test starts from a freshly seeded
// database with new ids. The recorder saved, for each id, the campground
// titles or review text it had; the replayer looks the same record up in the
// current database just before each request. A record that no longer exists
// maps to an id that matches nothing, as a deleted record would.
//
// Passwords were masked when recording. Seeded users get their known
// password; a login that failed in the recording is replayed with a wrong
// password; anyone else gets REPLAY_PASSWORD, used for both their
// registration and their logins.

const recording = require('./sessions.json');
const { USERS, models } = require('../support/db');
const { jpeg, png } = require('../support/files');

const { Campground, Review } = models;
const ID = /[0-9a-f]{24}/g;
const MISSING_ID = '000000000000000000000000';
const REPLAY_PASSWORD = 'replay-pass-123';
const WRONG_PASSWORD = 'wrong-password';

const sessions = recording.sessions;

// Small deterministic random number generator (mulberry32).
function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const pick = (random, list) => list[Math.floor(random() * list.length)];

// "GET /campgrounds/{Seed Camp One}": the request with ids replaced by the
// record they named, so requests from different sessions can be compared.
function describe(request) {
    const path = request.path.replace(ID, id => (recording.ids[id] ? `{${recording.ids[id].keys[0]}}` : ':id'));
    return `${request.method} ${path}`;
}

const normaliseLocation = location => (location ? location.replace(ID, ':id') : null);

async function currentId(recordedId) {
    const info = recording.ids[recordedId];
    if (!info) return recordedId;
    const [Model, field] = info.kind === 'campground' ? [Campground, 'title'] : [Review, 'body'];
    const doc = await Model.findOne({ [field]: { $in: info.keys } }).sort({ _id: -1 }).lean();
    return doc ? String(doc._id) : MISSING_ID;
}

async function resolvePath(path) {
    let resolved = path;
    for (const id of path.match(ID) || []) resolved = resolved.replace(id, await currentId(id));
    return resolved;
}

async function currentImage(filename) {
    const info = recording.images[filename];
    if (!info) return filename;
    const camp = await Campground.findOne({ title: info.campground }).lean();
    return camp?.images[info.index]?.filename ?? filename;
}

function passwordFor(request) {
    if (request.path === '/login' && request.location === '/login') return WRONG_PASSWORD;
    const user = Object.values(USERS).find(u => u.username === request.body.username);
    return user ? user.password : REPLAY_PASSWORD;
}

// Nested form values as the browser sends them: campground[title], deleteImages[]
function flatten(value, prefix = '', pairs = []) {
    for (const [key, item] of Object.entries(value)) {
        const name = prefix ? `${prefix}[${key}]` : key;
        if (Array.isArray(item)) item.forEach(entry => pairs.push([`${name}[]`, String(entry)]));
        else if (item && typeof item === 'object') flatten(item, name, pairs);
        else pairs.push([name, String(item)]);
    }
    return pairs;
}

async function formPairs(request) {
    const pairs = flatten(request.body);
    for (const pair of pairs) {
        if (pair[1] === '***') pair[1] = passwordFor(request);
        if (pair[0] === 'deleteImages[]') pair[1] = await currentImage(pair[1]);
    }
    return pairs;
}

const FILES = { 'image/jpeg': jpeg, 'image/png': png };

// Sends one recorded request. `mutate`, if given, may change the form's
// name-value pairs before sending (USD-3).
async function send(client, request, mutate) {
    const path = await resolvePath(request.path);
    const options = { method: request.method, maxRedirects: 0 };
    if (request.body || request.files.length) {
        let pairs = request.body ? await formPairs(request) : [];
        if (mutate) pairs = mutate(pairs);
        if (request.encoding === 'multipart') {
            const form = new FormData();
            for (const [name, value] of pairs) form.append(name, value);
            for (const file of request.files) {
                const made = (FILES[file.type] || jpeg)(file.name);
                form.append('images', new File([made.buffer], made.name, { type: made.mimeType }));
            }
            options.multipart = form;
        } else {
            options.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
            options.data = new URLSearchParams(pairs).toString();
        }
    }
    return client.fetch(path, options);
}

// USD-2: the lecture's combination of sessions. Take requests 1..i of session
// A; find a later request in another session B with the same URL as request
// i; continue with B's requests after it. If no session shares that URL, the
// result is A unchanged (direct reuse).
function combinations(perSession = 3, seed = 731) {
    const random = seededRandom(seed);
    const result = [];
    for (const a of sessions) {
        for (let n = 0; n < perSession; n++) {
            const i = 1 + Math.floor(random() * a.requests.length);
            const target = describe(a.requests[i - 1]);
            const others = sessions.filter(s => s !== a).sort(() => random() - 0.5);
            let combined = null;
            for (const b of others) {
                const j = b.requests.findIndex(r => describe(r) === target);
                if (j !== -1 && j < b.requests.length - 1) {
                    combined = {
                        name: `${a.id}[1-${i}] + ${b.id}[${j + 2}-${b.requests.length}] joined at ${target}`,
                        requests: [...a.requests.slice(0, i), ...b.requests.slice(j + 1)]
                    };
                    break;
                }
            }
            combined ||= { name: `${a.id} unchanged (no other session shares ${target})`, requests: a.requests };
            if (!result.some(r => r.name === combined.name)) result.push(combined);
        }
    }
    return result;
}

// USD-3: replay a session with one request's form changed, as in the lecture:
// delete one random character from one value, or from every value.
function modifications(seed = 2005) {
    const random = seededRandom(seed);
    const result = [];
    for (const session of sessions) {
        const candidates = session.requests
            .map((request, index) => ({ request, index }))
            .filter(({ request }) => request.body && flatten(request.body).some(([, v]) => v.length > 0));
        if (!candidates.length) continue;
        const { request, index } = pick(random, candidates);
        const recorded = flatten(request.body);
        // Where to delete in each value, fixed now (as a fraction of its
        // length) so every run of the test is identical.
        const positions = recorded.map(() => random());
        const deleteOne = (value, k) => {
            if (!value.length) return value;
            const at = Math.floor(positions[k] * value.length);
            return value.slice(0, at) + value.slice(at + 1);
        };
        const filled = recorded.map((_, k) => k).filter(k => recorded[k][1].length > 0);
        for (const scope of ['one value', 'every value']) {
            const chosen = pick(random, filled);
            result.push({
                name: `${session.id} request ${index + 1} (${describe(request)}), ${scope}`
                    + (scope === 'one value' ? ` [${recorded[chosen][0]}]` : ''),
                session,
                index,
                mutate: pairs => pairs.map(([name, value], k) => [
                    name,
                    scope === 'every value' || k === chosen ? deleteOne(value, k) : value
                ])
            });
        }
    }
    return result;
}

module.exports = { sessions, describe, normaliseLocation, send, combinations, modifications };
