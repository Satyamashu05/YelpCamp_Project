// Makes the test server exit normally when Playwright stops it.
//
// Loaded before the app (playwright.config.js). Node writes V8 code coverage
// (NODE_V8_COVERAGE, used by npm run test:coverage) only when a process exits
// normally; a process killed by a signal writes nothing. Playwright stops the
// server with SIGTERM (webServer.gracefulShutdown), and this turns that into a
// normal exit.

for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => process.exit(0));
}
