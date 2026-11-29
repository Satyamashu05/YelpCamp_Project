// Records user sessions for session-based testing (Elbaum et al., IEEE TSE 2005).
//
// Loaded before the app with `node --require ./tests/support/session-recorder.js
// app.js`, only when NODE_ENV=test and SESSION_LOG names a file. The app code is
// not changed: the server's request handler is wrapped, and when each response
// finishes one JSON line is appended to SESSION_LOG with
//   client, method, path, form fields, uploaded files, status, redirect target.
//
// Requests are grouped into sessions by a "recorder_client" cookie that each
// simulated user carries (on one machine every user has the same IP address,
// so the address cannot tell them apart). Password values are masked.
// Static files (stylesheets, scripts, images) are not recorded.

const LOG = process.env.SESSION_LOG;

if (LOG) {
    if (process.env.NODE_ENV !== 'test') {
        throw new Error('session-recorder.js may only be loaded with NODE_ENV=test');
    }

    const fs = require('node:fs');
    const http = require('node:http');

    const STATIC = /^\/(stylesheets|javascripts|images)\/|^\/favicon/;

    const mask = value => {
        if (Array.isArray(value)) return value.map(mask);
        if (value && typeof value === 'object') {
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'password' ? '***' : mask(v)]));
        }
        return value;
    };

    const record = (req, res) => {
        const path = req.originalUrl || req.url;
        const client = (req.headers.cookie || '').match(/(?:^|;\s*)recorder_client=([^;]+)/)?.[1];
        if (!client || STATIC.test(path)) return;

        const contentType = req.headers['content-type'] || '';
        const hasBody = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0;
        const entry = {
            client,
            time: Date.now(),
            method: req.originalMethod || req.method,
            path,
            encoding: contentType.startsWith('multipart/') ? 'multipart' : contentType ? 'form' : null,
            body: hasBody ? mask(req.body) : null,
            files: (req.files || []).map(f => ({ name: f.originalname, type: f.mimetype, size: f.size })),
            status: res.statusCode,
            location: res.getHeader('location') || null
        };
        fs.appendFileSync(LOG, `${JSON.stringify(entry)}\n`);
    };

    const createServer = http.createServer;
    http.createServer = function (...args) {
        const listener = args.find(arg => typeof arg === 'function');
        const wrapped = (req, res) => {
            res.on('finish', () => record(req, res));
            return listener(req, res);
        };
        return createServer.apply(this, args.map(arg => (arg === listener ? wrapped : arg)));
    };

    console.log(`[session-recorder] recording sessions to ${LOG}`);
}
