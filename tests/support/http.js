// Helpers for request-level tests that talk to the server directly, without a
// page. Bypass tests use these to send inputs the browser forms would block.
//
// `client` is any Playwright APIRequestContext: the `request` fixture, or
// `page.request`, which shares cookies with the page.

const { USERS } = require('./db');

// Logs the client in. Returns nothing; throws if the login is refused.
async function login(client, who) {
    const user = typeof who === 'string' ? USERS[who] : who;
    const response = await client.post('/login', {
        form: { username: user.username, password: user.password }
    });
    if (new URL(response.url()).pathname === '/login') {
        throw new Error(`Login failed for "${user.username}"`);
    }
}

// A valid new-campground form; override any field to make it invalid.
function campgroundForm(overrides = {}) {
    return {
        'campground[title]': 'Bypass Test Camp',
        'campground[location]': 'Austin, Texas',
        'campground[price]': '20',
        'campground[description]': 'Created by a bypass test.',
        ...overrides
    };
}

// Builds a multipart body like the browser sends for the campground forms.
// `files` are { name, mimeType, buffer } objects (see files.js).
function multipart(fields, files = []) {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) {
        for (const item of [].concat(value)) form.append(name, item);
    }
    for (const file of files) {
        form.append('images', new File([file.buffer], file.name, { type: file.mimeType }));
    }
    return form;
}

// Posts the new-campground form. Redirects are not followed, so the test sees
// the server's direct answer: 302 on success, an error page otherwise.
function postCampground(client, overrides = {}, files = []) {
    return client.post('/campgrounds', { multipart: multipart(campgroundForm(overrides), files), maxRedirects: 0 });
}

function postReview(client, campgroundId, fields) {
    return client.post(`/campgrounds/${campgroundId}/reviews`, { form: fields, maxRedirects: 0 });
}

function postRegister(client, fields) {
    return client.post('/register', { form: fields, maxRedirects: 0 });
}

const ENTITIES = { '&quot;': '"', '&#34;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };

// The message on the app's error page, or the flash message on a normal page,
// as plain text (HTML entities decoded).
function pageMessage(html) {
    const match = html.match(/<h4 class="alert-heading">\s*([\s\S]*?)\s*<\/h4>/)
        || html.match(/<div class="alert[^"]*"[^>]*>\s*([\s\S]*?)\s*<button/);
    return match ? match[1].trim().replace(/&(?:quot|#34|#39|lt|gt|amp);/g, e => ENTITIES[e]) : '';
}

// Server-response classes from the lecture: valid response, fault, exposure.
// Exposure needs a database check, so the test decides that itself.
const isServerError = status => status >= 500;

module.exports = {
    login, campgroundForm, multipart, postCampground, postReview, postRegister, pageMessage, isServerError
};
