// Settings shared by playwright.config.js and the test helpers.

const TEST_PORT = Number(process.env.TEST_PORT || 3001);
const TEST_DB_URL = process.env.TEST_DB_URL || 'mongodb://127.0.0.1:27018/yelp-camp-test';
const STUB_CONTROL_PORT = Number(process.env.STUB_CONTROL_PORT || 3901);
const WEBKIT_PROXY_PORT = Number(process.env.WEBKIT_PROXY_PORT || TEST_PORT + 1);

// The app under test, as Chromium and Firefox reach it.
const BASE_URL = `http://localhost:${TEST_PORT}`;
// The same app through the WebKit proxy (see webkit-proxy.js).
const WEBKIT_BASE_URL = `http://localhost:${WEBKIT_PROXY_PORT}`;

module.exports = { TEST_PORT, TEST_DB_URL, STUB_CONTROL_PORT, WEBKIT_PROXY_PORT, BASE_URL, WEBKIT_BASE_URL };
