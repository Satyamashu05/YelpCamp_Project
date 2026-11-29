// Stand-ins for MapTiler geocoding and Cloudinary image storage.
//
// Loaded before the app with `node --require ./tests/support/service-stubs.js app.js`
// (playwright.config.js does this). The app code is not changed: this file
// replaces three functions on the same library objects the app uses:
//
//   @maptiler/client   geocoding.forward       (called when a campground is created or edited)
//   cloudinary v2      uploader.upload_stream  (called by multer when images are uploaded)
//   cloudinary v2      uploader.destroy        (called when images are deleted)
//
// No API keys are needed and nothing leaves the machine. A control server on
// STUB_CONTROL_PORT (default 3901) lets tests switch each service into a
// failure mode and inspect what was uploaded or deleted; see tests/support/stubs.js.

if (process.env.NODE_ENV !== 'test') {
    throw new Error('service-stubs.js may only be loaded with NODE_ENV=test');
}

const http = require('node:http');
const { Writable } = require('node:stream');
const maptilerClient = require('@maptiler/client');
const { v2: cloudinary } = require('cloudinary');
const cities = require('../../seeds/cities');

const CONTROL_PORT = Number(process.env.STUB_CONTROL_PORT || 3901);

// Uploaded files point at real images already hosted on Cloudinary, so pages
// still show a picture and the app's Content Security Policy is satisfied.
const IMAGE_URLS = [
    'https://res.cloudinary.com/djt66cfgl/image/upload/v1753939180/YelpCamp/xlszh5qeyhap3u8ddf7x.jpg',
    'https://res.cloudinary.com/djt66cfgl/image/upload/v1753906370/YelpCamp/ouakg040vpsqphifjbbk.jpg'
];

const DEFAULT_CONFIG = {
    // mode: ok | empty | malformed | error | timeout
    maptiler: { mode: 'ok', delayMs: 0, timeoutMs: 10_000 },
    // upload and destroy: ok | error | timeout
    cloudinary: { upload: 'ok', destroy: 'ok', delayMs: 0, timeoutMs: 10_000 }
};

let config;
let files;      // public_id -> stored file record
let log;        // every call, in order
let uploadCounter;

function reset() {
    config = structuredClone(DEFAULT_CONFIG);
    files = new Map();
    log = [];
    uploadCounter = 0;
}
reset();

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function timeoutError(service, ms) {
    const err = new Error(`${service} stub: request timed out after ${ms} ms`);
    err.name = 'TimeoutError';
    return err;
}

// ---------------------------------------------------------------- MapTiler

const cityIndex = new Map(
    cities.map(c => [`${c.city}, ${c.state}`.toLowerCase(), [c.longitude, c.latitude]])
);

// Known "City, State" pairs from the seed data get their real coordinates.
// Anything else gets stable made-up coordinates derived from the text, so the
// same location always maps to the same point.
function coordinatesFor(query) {
    const key = String(query).trim().toLowerCase();
    if (cityIndex.has(key)) return cityIndex.get(key);
    let hash = 2166136261;
    for (const ch of key) {
        hash = Math.imul(hash ^ ch.codePointAt(0), 16777619) >>> 0;
    }
    const lng = (hash % 36000) / 100 - 180;
    const lat = (Math.floor(hash / 36000) % 17000) / 100 - 85;
    return [Number(lng.toFixed(5)), Number(lat.toFixed(5))];
}

maptilerClient.geocoding.forward = async function stubForward(query) {
    const { mode, delayMs, timeoutMs } = config.maptiler;
    log.push({ service: 'maptiler', call: 'forward', query, mode });

    if (delayMs) await sleep(delayMs);

    switch (mode) {
        case 'error':
            throw new Error('MapTiler stub: geocoding service returned HTTP 500');
        case 'timeout':
            await sleep(timeoutMs);
            throw timeoutError('MapTiler', timeoutMs);
        case 'malformed':
            return { type: 'FeatureCollection' };
        case 'empty':
            return { type: 'FeatureCollection', features: [], query: [query] };
        default: {
            const coordinates = coordinatesFor(query);
            return {
                type: 'FeatureCollection',
                query: [query],
                features: [{
                    type: 'Feature',
                    place_name: String(query),
                    center: coordinates,
                    geometry: { type: 'Point', coordinates }
                }]
            };
        }
    }
};

// -------------------------------------------------------------- Cloudinary

function detectFormat(buffer) {
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
    if (buffer.length >= 4 && buffer.readUInt32BE(0) === 0x89504e47) return 'png';
    if (buffer.length >= 3 && buffer.toString('latin1', 0, 3) === 'GIF') return 'gif';
    if (buffer.length >= 4 && buffer.toString('latin1', 0, 4) === '%PDF') return 'pdf';
    return 'unknown';
}

function uploadError(message, httpCode) {
    const err = new Error(message);
    err.http_code = httpCode;
    return err;
}

cloudinary.uploader.upload_stream = function stubUploadStream(options = {}, callback) {
    if (typeof options === 'function') [options, callback] = [{}, options];
    const chunks = [];

    return new Writable({
        write(chunk, _encoding, next) {
            chunks.push(chunk);
            next();
        },
        final(done) {
            done();
            handleUpload(Buffer.concat(chunks), options).then(
                result => callback(undefined, result),
                err => callback(err)
            );
        }
    });
};

async function handleUpload(buffer, options) {
    const { upload, delayMs, timeoutMs } = config.cloudinary;
    const format = detectFormat(buffer);
    const allowed = options.allowedFormats || options.allowed_formats;
    log.push({ service: 'cloudinary', call: 'upload', bytes: buffer.length, format, mode: upload });

    if (delayMs) await sleep(delayMs);
    if (upload === 'error') throw uploadError('Cloudinary stub: upload service returned HTTP 500', 500);
    if (upload === 'timeout') {
        await sleep(timeoutMs);
        throw timeoutError('Cloudinary', timeoutMs);
    }

    // The same checks the real service makes for this app's settings.
    if (buffer.length === 0) throw uploadError('Empty file', 400);
    if (allowed && !allowed.map(f => f.toLowerCase()).includes(format)) {
        throw uploadError(`Image file format ${format} not allowed`, 400);
    }

    uploadCounter += 1;
    const folder = options.folder ? `${options.folder}/` : '';
    const publicId = `${folder}test-${String(uploadCounter).padStart(4, '0')}`;
    const url = IMAGE_URLS[(uploadCounter - 1) % IMAGE_URLS.length];
    const record = { public_id: publicId, secure_url: url, url, bytes: buffer.length, format, resource_type: 'image' };
    files.set(publicId, record);
    return record;
}

cloudinary.uploader.destroy = function stubDestroy(publicId, options, callback) {
    if (typeof options === 'function') [options, callback] = [{}, options];

    const promise = (async () => {
        const { destroy, delayMs, timeoutMs } = config.cloudinary;
        log.push({ service: 'cloudinary', call: 'destroy', public_id: publicId, mode: destroy });

        if (delayMs) await sleep(delayMs);
        if (destroy === 'error') throw uploadError('Cloudinary stub: destroy service returned HTTP 500', 500);
        if (destroy === 'timeout') {
            await sleep(timeoutMs);
            throw timeoutError('Cloudinary', timeoutMs);
        }
        return { result: files.delete(publicId) ? 'ok' : 'not found' };
    })();

    if (callback) {
        promise.then(result => callback(undefined, result), err => callback(err));
        return undefined;
    }
    return promise;
};

// ---------------------------------------------------------- control server

function mergeConfig(update) {
    for (const service of Object.keys(DEFAULT_CONFIG)) {
        if (update && typeof update[service] === 'object') {
            Object.assign(config[service], update[service]);
        }
    }
}

function send(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
}

const control = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
        try {
            if (req.method === 'GET' && req.url === '/state') {
                return send(res, 200, { config, files: [...files.values()], log });
            }
            if (req.method === 'PUT' && req.url === '/config') {
                mergeConfig(JSON.parse(body || '{}'));
                return send(res, 200, { config });
            }
            if (req.method === 'POST' && req.url === '/reset') {
                reset();
                return send(res, 200, { config });
            }
            send(res, 404, { error: `No route ${req.method} ${req.url}` });
        } catch (err) {
            send(res, 400, { error: err.message });
        }
    });
});

control.listen(CONTROL_PORT, '127.0.0.1', () => {
    console.log(`[service-stubs] MapTiler and Cloudinary replaced; control server on 127.0.0.1:${CONTROL_PORT}`);
});

// Let the app process exit normally even though this server is open.
control.unref();
