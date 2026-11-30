// The test command Stryker runs for each mutant (stryker.config.json).
//
// It runs the request-level bypass and access-control suites, which test the
// mutated files (schema.js, middleware.js), and tells Stryker whether the
// mutant was detected through its exit code:
//   0  survived: every test that passes on the original code still passes
//   1  killed:   at least one of those tests now fails
//
// Some tests fail on the original code because they expose real defects, so
// "a test failed" cannot mean "killed". Stryker first runs this command with
// no mutant active (its dry run); that run records which tests pass. A mutant
// then counts as killed only if one of those tests fails.
//
// Stryker runs several of these commands at once. Each claims a free slot (a
// lock file holding its process id) and uses that slot's own ports and
// database, so their test servers never collide. A slot whose process has
// died, for example one Stryker stopped after a timeout, is reclaimed.

const { spawnSync, execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const SUITES = ['tests/bypass', 'tests/auth'];
const BASELINE = path.join(os.tmpdir(), 'yelpcamp-mutation-baseline.json');

const SLOTS = path.join(os.tmpdir(), 'yelpcamp-mutation-slots');
const mutant = process.env.__STRYKER_ACTIVE_MUTANT__;

const isAlive = pid => {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
};

function claimSlot() {
    fs.mkdirSync(SLOTS, { recursive: true });
    for (let slot = 0; slot < 16; slot++) {
        const lock = path.join(SLOTS, `slot-${slot}.lock`);
        const claim = () => {
            try {
                fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); // fails if the file exists
                return true;
            } catch {
                return false;
            }
        };
        let claimed = claim();
        if (!claimed) {
            // Reclaim the slot of a process that has died. Only one process
            // can rename the stale lock away; the slot still goes to whoever
            // creates the lock file first.
            let owner = NaN;
            try { owner = Number(fs.readFileSync(lock, 'utf8')); } catch { /* just released */ }
            if (Number.isInteger(owner) && isAlive(owner)) continue;
            try { fs.renameSync(lock, `${lock}.stale-${process.pid}`); } catch { /* someone else did */ }
            fs.rmSync(`${lock}.stale-${process.pid}`, { force: true });
            claimed = claim();
        }
        if (!claimed) continue;
        process.on('exit', () => fs.rmSync(lock, { force: true }));
        return slot;
    }
    throw new Error('No free slot: more than 16 test commands are running.');
}

const slot = claimSlot();
const ports = {
    TEST_PORT: 4100 + slot * 10,
    WEBKIT_PROXY_PORT: 4101 + slot * 10,
    STUB_CONTROL_PORT: 4102 + slot * 10
};
const resultsFile = path.join(os.tmpdir(), `yelpcamp-mutation-slot-${slot}.json`);
console.log(`Slot ${slot} (ports ${Object.values(ports).join(', ')}), mutant ${mutant ?? 'none: baseline run'}`);

// A test server left over from a run Stryker stopped (a timed-out mutant)
// would otherwise still hold this slot's ports.
for (const port of Object.values(ports)) {
    try {
        execSync(`fuser -k -n tcp ${port}`, { stdio: 'ignore' });
    } catch { /* nothing was listening */ }
}

fs.rmSync(resultsFile, { force: true });
spawnSync('npx', [
    'playwright', 'test', '--project=api', ...SUITES,
    '--reporter=json', '--retries=0', '--timeout=15000',
    // Parallel runs must not share test-results/: each run empties it at start,
    // deleting files the other runs are still writing.
    `--output=${path.join(os.tmpdir(), `yelpcamp-mutation-slot-${slot}-output`)}`,
    '--trace=off'
], {
    cwd: ROOT,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {
        ...process.env,
        ...Object.fromEntries(Object.entries(ports).map(([name, port]) => [name, String(port)])),
        TEST_DB_URL: `mongodb://127.0.0.1:27018/yelp-camp-mutation-${slot}`,
        PLAYWRIGHT_JSON_OUTPUT_NAME: resultsFile,
        // Never reuse a running server: it could be running another mutant.
        CI: '1'
    }
});

if (!fs.existsSync(resultsFile)) {
    console.error('The test run produced no results.');
    process.exit(1);
}

const statuses = {};
(function collect(suite) {
    for (const child of suite.suites || []) collect(child);
    for (const spec of suite.specs || []) {
        for (const t of spec.tests) statuses[`${spec.file} > ${spec.title}`] = t.results.at(-1)?.status;
    }
})(JSON.parse(fs.readFileSync(resultsFile, 'utf8')));

if (!mutant) {
    const passing = Object.keys(statuses).filter(name => statuses[name] === 'passed');
    if (!passing.length) {
        console.error('No test passed on the original code; is the test database running?');
        process.exit(1);
    }
    fs.writeFileSync(BASELINE, JSON.stringify(passing, null, 2));
    console.log(`Baseline: ${passing.length} of ${Object.keys(statuses).length} tests pass on the original code.`);
    process.exit(0);
}

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
const detectedBy = baseline.filter(name => statuses[name] !== 'passed');
if (detectedBy.length) {
    console.log(`Mutant ${mutant} killed by ${detectedBy.length} test(s), first: ${detectedBy[0]}`);
    process.exit(1);
}
process.exit(0);
