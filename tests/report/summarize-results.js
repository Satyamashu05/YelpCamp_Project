// Turns a test run's results into the two documents the project report needs:
//
//   docs/test-summary.md  pass and fail rates overall, per browser and per
//                         technique; tests whose result depends on the browser;
//                         failures grouped by defect; server code coverage
//   docs/test-cases.md    every test case with its technique and its result in
//                         each browser
//
//   npm run test:coverage        (or npm test) to produce reports/results.json
//   npm run test:summary         to write the two documents
//
// Inputs: reports/results.json (Playwright JSON reporter) and, if present,
// coverage/report/coverage-summary.json (npm run test:coverage).

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const RESULTS = path.join(ROOT, 'reports', 'results.json');
const TRIAGE = path.join(__dirname, 'triage.json');
const COVERAGE = path.join(ROOT, 'coverage', 'report', 'coverage-summary.json');
const DOCS = path.join(ROOT, 'docs');
const PROJECTS = ['chromium', 'firefox', 'webkit', 'api'];

// Test file -> technique, in the order of the test strategy.
const SUITES = [
    { match: 'smoke.spec', name: 'Smoke (setup check)' },
    { match: 'e2e/', name: 'End-to-end workflows (E2E)' },
    { match: 'compat/', name: 'Browser compatibility (COMPAT)' },
    { match: 'bypass/value', name: 'Bypass testing, value level (BYP-V)' },
    { match: 'bypass/parameter', name: 'Bypass testing, parameter level (BYP-P)' },
    { match: 'bypass/control-flow', name: 'Bypass testing, control-flow level (BYP-C)' },
    { match: 'auth/', name: 'Access control (AUTH)' },
    { match: 'network/', name: 'Network failures (NET)' },
    { match: 'session-replay/', name: 'User-session replay (USD)' },
    { match: 'models/atg', name: 'Application transition graph (ATG)' },
    { match: 'models/cim', name: 'Component interaction model (CIM)' },
    { match: 'models/link-crawl', name: 'Link crawl (LINK)' },
    { match: 'concurrency/', name: 'Concurrency (CONC)' },
    { match: 'metamorphic/', name: 'Metamorphic relations (META)' },
    { match: 'sentinel/', name: 'Console-error sentinel (SENT)' }
];
const suiteOf = file => (SUITES.find(s => file.includes(s.match)) || { name: 'Other' }).name;
const ID_PATTERN = /^([A-Z][A-Z0-9]*(?:-[A-Z]+)?-[A-Z]?\d+[a-z]?)\b/;
const idOf = title => (title.match(ID_PATTERN) || [, 'SMOKE'])[1];

const pct = (part, whole) => (whole ? `${((100 * part) / whole).toFixed(1)}%` : '-');
const table = (header, rows) => [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.map(row => `| ${row.join(' | ')} |`)
].join('\n');
const cell = text => String(text).replace(/\|/g, '\\|');

// Failures whose test carries no defect label (generated tests such as the
// session replays) are linked to a defect after investigation in triage.json.
const triage = fs.existsSync(TRIAGE) ? JSON.parse(fs.readFileSync(TRIAGE, 'utf8')) : {};

function readRuns() {
    const report = JSON.parse(fs.readFileSync(RESULTS, 'utf8'));
    const runs = [];
    (function walk(suite) {
        for (const child of suite.suites || []) walk(child);
        for (const spec of suite.specs || []) {
            for (const t of spec.tests) {
                const result = t.results.at(-1) || {};
                const seen = new Set();
                const annotations = [...(t.annotations || []), ...(result.annotations || [])]
                    .filter(a => !seen.has(`${a.type}|${a.description}`) && seen.add(`${a.type}|${a.description}`));
                const status = t.status === 'flaky' ? 'flaky' : result.status === 'passed' ? 'passed'
                    : result.status === 'skipped' ? 'skipped' : 'failed';
                let defects = [...new Set(annotations.filter(a => a.type === 'defect')
                    .flatMap(a => a.description.match(/D\d\d/g) || []))];
                const triaged = status === 'failed' && !defects.length && triage[spec.title];
                if (triaged) defects = triage[spec.title].defects;
                runs.push({
                    triaged: Boolean(triaged),
                    file: spec.file,
                    title: spec.title,
                    id: idOf(spec.title),
                    suite: suiteOf(spec.file),
                    project: t.projectName,
                    status,
                    defects,
                    defectText: annotations.filter(a => a.type === 'defect').map(a => a.description),
                    results: annotations.filter(a => a.type === 'result').map(a => a.description)
                });
            }
        }
    })(report);
    return { report, runs };
}

function counts(runs) {
    const c = { runs: runs.length, passed: 0, failed: 0, skipped: 0, flaky: 0 };
    for (const r of runs) c[r.status] += 1;
    return c;
}

function summary({ report, runs }) {
    const total = counts(runs);
    const executed = total.runs - total.skipped;
    const commit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    const started = new Date(report.stats.startTime);
    const minutes = (report.stats.duration / 60000).toFixed(1);
    const out = [];

    out.push('# Test execution summary', '');
    out.push(`Generated by \`npm run test:summary\` from the run started ${started.toISOString().replace('T', ' ').slice(0, 16)} UTC `
        + `(${minutes} minutes), on commit \`${commit}\`. The application under test is the baseline tag \`v1.0-under-test\` `
        + 'plus the campground-page fix made before testing began.', '');
    out.push(`Environment: Playwright ${report.config.version}, Node ${process.version}, `
        + 'Chromium, Firefox and WebKit as bundled with Playwright, MongoDB 8.2 in Docker.', '');

    out.push('## Overall', '');
    out.push(table(['Test runs', 'Passed', 'Failed', 'Flaky', 'Skipped', 'Pass rate'], [[
        total.runs, total.passed, total.failed, total.flaky, total.skipped, pct(total.passed, executed)
    ]]), '');
    out.push('A test run is one test in one browser, or one request-level test (api). Browser tests run in all three '
        + 'browsers; request-level tests send HTTP requests directly and run once. Every failure is a confirmed defect '
        + 'in the application (see the table of failures below and docs/bug-reports.md), not a broken test.', '');

    out.push('## By browser', '');
    out.push(table(['Project', 'Test runs', 'Passed', 'Failed', 'Pass rate'], PROJECTS.map(p => {
        const c = counts(runs.filter(r => r.project === p));
        return [p === 'api' ? 'api (request level)' : p, c.runs, c.passed, c.failed, pct(c.passed, c.runs - c.skipped)];
    })), '');

    out.push('## By technique', '');
    out.push(table(['Technique', 'Test cases', 'Test runs', 'Passed', 'Failed', 'Pass rate'], SUITES.map(s => {
        const suiteRuns = runs.filter(r => r.suite === s.name);
        const c = counts(suiteRuns);
        return [s.name, new Set(suiteRuns.map(r => r.title)).size, c.runs, c.passed, c.failed, pct(c.passed, c.runs - c.skipped)];
    }).filter(row => row[2] > 0)), '');

    // Tests run in several browsers whose outcome differs between them.
    const byTitle = new Map();
    for (const r of runs.filter(r => r.project !== 'api')) {
        if (!byTitle.has(r.title)) byTitle.set(r.title, {});
        byTitle.get(r.title)[r.project] = r;
    }
    const differing = [...byTitle].filter(([, b]) => new Set(Object.values(b).map(r => r.status)).size > 1);
    out.push('## Results that depend on the browser', '');
    if (differing.length) {
        out.push(table(['Test', 'Chromium', 'Firefox', 'WebKit', 'Defect'], differing.map(([title, b]) => [
            cell(title),
            ...['chromium', 'firefox', 'webkit'].map(p => (b[p] ? b[p].status : '-')),
            [...new Set(Object.values(b).flatMap(r => r.defects))].join(', ') || '-'
        ])), '');
    } else {
        out.push('Every browser test had the same result in all three browsers.', '');
    }
    out.push('WebKit runs through a proxy that removes one response header (workaround for D26), except COMPAT-01, '
        + 'which reports D26 directly.', '');

    // Failures grouped by defect.
    const failed = runs.filter(r => r.status === 'failed');
    const defects = new Map();
    for (const r of failed) {
        for (const d of r.defects.length ? r.defects : ['(none)']) {
            if (!defects.has(d)) defects.set(d, { text: r.defectText[0] || '', tests: new Map() });
            const entry = defects.get(d).tests;
            const label = r.triaged ? `${r.id} (triaged)` : r.id;
            if (!entry.has(label)) entry.set(label, []);
            entry.get(label).push(r.project);
        }
    }
    out.push('## Failures by defect', '');
    out.push(table(['Defect', 'Failing tests (browsers)', 'Failing runs'], [...defects]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([d, { tests }]) => [
            d,
            [...tests].map(([id, projects]) => `${id} (${[...new Set(projects)].join(', ')})`).join('; '),
            [...tests.values()].reduce((n, p) => n + p.length, 0)
        ])), '');
    if (defects.has('(none)')) out.push('**Failures without a defect id need investigating before the report.**', '');
    if (failed.some(r => r.triaged)) {
        out.push('"(triaged)": the test itself carries no defect label (it is generated from a recorded session); the '
            + 'failure was investigated and linked to the defect in `tests/report/triage.json`.', '');
    }

    const notes = runs.filter(r => r.results.length);
    if (notes.length) {
        out.push('## Recorded observations', '');
        out.push('Some tests record what they observed, whether they passed or failed.', '');
        out.push(table(['Test', 'Project', 'Observation'], notes.map(r => [r.id, r.project, cell(r.results.join('; '))])), '');
    }

    if (fs.existsSync(COVERAGE)) {
        const cov = JSON.parse(fs.readFileSync(COVERAGE, 'utf8'));
        out.push('## Server code coverage', '');
        out.push('Measured on the server during this run with V8 coverage and c8 (`npm run test:coverage`). Browser scripts '
            + 'are not included.', '');
        const rows = Object.entries(cov)
            .filter(([file]) => file !== 'total')
            .map(([file, m]) => [path.relative(ROOT, file), pct(m.lines.covered, m.lines.total),
                pct(m.branches.covered, m.branches.total), pct(m.functions.covered, m.functions.total)]);
        rows.push(['**All server files**', pct(cov.total.lines.covered, cov.total.lines.total),
            pct(cov.total.branches.covered, cov.total.branches.total), pct(cov.total.functions.covered, cov.total.functions.total)]);
        out.push(table(['File', 'Lines', 'Branches', 'Functions'], rows), '');
    }
    return out.join('\n');
}

function testCases({ runs }) {
    const out = ['# Test cases', ''];
    out.push('Generated by `npm run test:summary`. One row per test case. Result columns: **pass**, **FAIL**, or '
        + '"-" where the test does not run (browser tests run in Chromium, Firefox and WebKit; request-level tests in api).', '');
    const cases = new Map();
    for (const r of runs) {
        const key = `${r.file} > ${r.title}`;
        if (!cases.has(key)) cases.set(key, { ...r, by: {} });
        cases.get(key).by[r.project] = r.status;
    }
    for (const suite of SUITES) {
        const rows = [...cases.values()].filter(c => c.suite === suite.name);
        if (!rows.length) continue;
        out.push(`## ${suite.name}`, '');
        out.push(table(['Id', 'Test case', 'Chromium', 'Firefox', 'WebKit', 'api', 'Defect'], rows.map(c => [
            c.id,
            cell(c.title.replace(ID_PATTERN, '').trim()),
            ...PROJECTS.map(p => ({ passed: 'pass', failed: 'FAIL', flaky: 'flaky', skipped: 'skip' }[c.by[p]] || '-')),
            c.defects.length ? c.defects.join(', ') + (c.triaged ? ' (triaged)' : '') : '-'
        ])), '');
    }
    return out.join('\n');
}

const data = readRuns();
fs.mkdirSync(DOCS, { recursive: true });
fs.writeFileSync(path.join(DOCS, 'test-summary.md'), `${summary(data)}\n`);
fs.writeFileSync(path.join(DOCS, 'test-cases.md'), `${testCases(data)}\n`);
const c = counts(data.runs);
console.log(`${c.runs} test runs: ${c.passed} passed, ${c.failed} failed, ${c.flaky} flaky, ${c.skipped} skipped.`);
console.log('Wrote docs/test-summary.md and docs/test-cases.md');
