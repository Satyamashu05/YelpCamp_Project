// Helpers for tests to control the MapTiler and Cloudinary stand-ins
// running inside the test server (see service-stubs.js).
//
//   await resetStubs();                                   // all services healthy, nothing stored
//   await configureStubs({ maptiler: { mode: 'error' } });
//   await configureStubs({ cloudinary: { upload: 'timeout', timeoutMs: 2000 } });
//   const { files, log } = await stubState();

const { STUB_CONTROL_PORT } = require('./env');

const STUB_URL = `http://127.0.0.1:${STUB_CONTROL_PORT}`;

async function call(method, path, body) {
    const response = await fetch(`${STUB_URL}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`Stub control ${method} ${path} failed: ${data.error}`);
    return data;
}

const resetStubs = () => call('POST', '/reset');
const configureStubs = update => call('PUT', '/config', update);
const stubState = () => call('GET', '/state');

module.exports = { STUB_URL, resetStubs, configureStubs, stubState };
