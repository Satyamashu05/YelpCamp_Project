// Pass-through proxy used only by the WebKit test project (workaround for D26).
//
// The app sends the CSP directive `upgrade-insecure-requests` even when served
// over plain HTTP. WebKit then rewrites every request to the app as HTTPS,
// which fails, so stylesheets, scripts and form submissions all break.
// Chromium and Firefox do not upgrade requests to localhost.
//
// This proxy forwards every request to the test app unchanged and removes only
// that one directive from responses, so WebKit can still test everything else.
// COMPAT-01 talks to the app directly, without the proxy, to report D26.

const http = require('node:http');
const { TEST_PORT, WEBKIT_PROXY_PORT } = require('./env');

const server = http.createServer((req, res) => {
    const upstream = http.request(
        { host: '127.0.0.1', port: TEST_PORT, method: req.method, path: req.url, headers: req.headers },
        response => {
            const headers = { ...response.headers };
            if (headers['content-security-policy']) {
                headers['content-security-policy'] = headers['content-security-policy']
                    .replace(/;?\s*upgrade-insecure-requests/, '');
            }
            res.writeHead(response.statusCode, headers);
            response.pipe(res);
        }
    );
    upstream.on('error', err => {
        res.writeHead(502, { 'Content-Type': 'text/plain' });
        res.end(`Test app not reachable: ${err.message}`);
    });
    req.pipe(upstream);
});

server.listen(WEBKIT_PROXY_PORT, '127.0.0.1', () => {
    console.log(`[webkit-proxy] localhost:${WEBKIT_PROXY_PORT} -> localhost:${TEST_PORT}`);
});
