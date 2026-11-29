// Runs the Playwright suite with server code coverage, then writes the report.
//
//   npm run test:coverage                         the whole suite
//   npm run test:coverage -- --project=api        any Playwright arguments
//
// The test server records V8 coverage (playwright.config.js, COVERAGE=1) while
// every test runs, browser and request-level alike. c8 then turns the records
// into coverage/report (HTML, a per-file table, and coverage-summary.json),
// using the settings in .c8rc.json: server-side files only.
// The exit code is the test run's, so known failing tests still produce a report.

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const COVERAGE = path.join(ROOT, 'coverage');
const run = (args, env = process.env) => spawnSync('npx', args, {
    cwd: ROOT, stdio: 'inherit', env, shell: process.platform === 'win32'
});

fs.rmSync(COVERAGE, { recursive: true, force: true });
fs.mkdirSync(path.join(COVERAGE, 'tmp'), { recursive: true });

const tests = run(['playwright', 'test', ...process.argv.slice(2)], { ...process.env, COVERAGE: '1' });

const recorded = fs.readdirSync(path.join(COVERAGE, 'tmp')).length;
if (!recorded) {
    console.error('No coverage was recorded. Was an already running test server reused?');
    process.exit(1);
}
run(['c8', 'report']);
console.log(`\nCoverage report: ${path.relative(ROOT, path.join(COVERAGE, 'report', 'index.html'))}`);
process.exitCode = tests.status ?? 1;
