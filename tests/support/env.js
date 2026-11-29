// Settings shared by playwright.config.js and the test helpers.

const TEST_PORT = Number(process.env.TEST_PORT || 3001);
const TEST_DB_URL = process.env.TEST_DB_URL || 'mongodb://127.0.0.1:27018/yelp-camp-test';
const STUB_CONTROL_PORT = Number(process.env.STUB_CONTROL_PORT || 3901);
const BASE_URL = `http://localhost:${TEST_PORT}`;

module.exports = { TEST_PORT, TEST_DB_URL, STUB_CONTROL_PORT, BASE_URL };
