# YelpCamp

A campground review site: users register, add campgrounds with photos and a map location, and review other users' campgrounds.

This repository is also the application under test for our CSE731 Software Testing final project. It contains the application and its end-to-end test suite.

**Team:** Satyam Dewangan, Ansh Gupta

## Tech stack

| Layer | Technology |
| --- | --- |
| Pages | EJS templates with ejs-mate layouts, Bootstrap 5 |
| Server | Node.js, Express 5 |
| Database | MongoDB through Mongoose |
| Authentication | Passport local strategy, sessions stored in MongoDB |
| Validation and security | Joi schemas, sanitize-html, express-mongo-sanitize, Helmet |
| Images | Cloudinary, uploaded with multer |
| Maps and geocoding | MapTiler |
| Tests | Playwright (Chromium, Firefox, WebKit), Docker Compose for the test database |

## Prerequisites

- Node.js 20 or newer
- Docker with Docker Compose, for the test database
- For running the app itself: a MongoDB server, a Cloudinary account and a MapTiler key

## Installation

```bash
git clone https://github.com/Satyamashu05/YelpCamp_Project.git
cd YelpCamp_Project
npm install
npx playwright install chromium firefox webkit
cp .env.example .env
```

Then fill in `.env`; each variable is explained in `.env.example`.

On Linux, WebKit also needs system libraries. If Node was installed with nvm, keep your PATH when using sudo:

```bash
sudo env "PATH=$PATH" npx playwright install-deps webkit
```

## Running the app

```bash
node app.js
```

The app runs at <http://localhost:3000>.

To fill the database with sample campgrounds, register a user in the app first, then run:

```bash
npm run seed -- --count 50 --author <username>
```

| Option | Default | Meaning |
| --- | --- | --- |
| `--count` | 50 | Number of campgrounds to create, 1 to 1000 |
| `--author` | first registered user | Username of the owner |
| `--seed` | 1 | The same seed always produces the same campgrounds |
| `--append` | off | Keep existing campgrounds and reviews instead of replacing them |

## Running the tests

```bash
npm run db:test:up      # start the test MongoDB on port 27018
npm test                # run all tests in all three browsers
npm run test:report     # open the HTML report
npm run db:test:down    # stop the test MongoDB and delete its data
```

Useful variations:

```bash
npx playwright test --project=chromium     # one browser only
npx playwright test tests/smoke.spec.js    # one file only
npx playwright test --headed               # watch the browser while tests run
npm run test:coverage                      # the suite with server code coverage
```

`npm run test:coverage` records which server lines the tests run (V8 coverage, reported by c8) and writes `coverage/report/index.html`. Only server-side files are measured; the settings are in `.c8rc.json`.

The test suite does not need a `.env` file or any API keys. Playwright starts its own copy of the app with:

- **Port 3001**, so it can run while the development app is open on port 3000.
- **A separate database**, `yelp-camp-test`, in a Docker container whose data is kept in memory and wiped when the container stops.
- **Stand-ins for MapTiler and Cloudinary**, loaded only in test mode. Tests can switch either service into a failure mode. See `tests/support/service-stubs.js`.

These defaults can be changed with environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `TEST_PORT` | 3001 | Port of the app under test |
| `TEST_DB_URL` | `mongodb://127.0.0.1:27018/yelp-camp-test` | Test database |
| `STUB_CONTROL_PORT` | 3901 | Port tests use to control the stand-ins |

### Test results

| Output | Location |
| --- | --- |
| HTML report | `playwright-report/index.html` |
| Pass and fail counts and per-test results, as JSON | `reports/results.json` |
| Screenshot, video and trace of each failed test | `test-results/` |

Each run replaces the previous results. Copy these folders first if you want to keep a run.

To replay a failed test step by step:

```bash
npx playwright show-trace test-results/<test-folder>/trace.zip
```

### Mutation testing

```bash
npm run test:mutation            # about 25 minutes; needs the test database
npm run test:mutation:summary    # writes docs/mutation-testing.md
```

Stryker makes small changes (mutants) to `schema.js` and `middleware.js` and runs the request-level bypass and access-control suites against each one, to measure how many faults those tests would catch. A mutant counts as killed only if a test that passes on the original code fails (`tests/mutation/run-focused-suite.js`), and several mutants run at once, each with its own ports and database. The full report is `reports/mutation/mutation.html`.

Each mutant restarts the app, so if the project folder is on a slow or synced drive (for example OneDrive under WSL), run it from a copy on a local disk.

## Results

The documents in `docs/` record the official test run and what it found:

| Document | Contents |
| --- | --- |
| `docs/test-summary.md` | Pass and fail rates overall, per browser and per technique; results that differ between browsers; failures grouped by defect; server code coverage |
| `docs/test-cases.md` | Every test case with its technique and its result in each browser |
| `docs/bug-reports.md` | One report per defect found: severity, steps to reproduce, expected and actual result, cause and suggested fix |
| `docs/mutation-testing.md` | Mutation score of the validation and access-control code, and why each surviving mutant survived |

To regenerate the first two after a run:

```bash
npm run test:coverage    # the whole suite, with server code coverage
npm run test:summary     # writes docs/test-summary.md and docs/test-cases.md
```

## Project structure

```text
app.js                   Express app: middleware, sessions, routes, error handler
routes/                  URL to controller mapping, with login and ownership checks
controllers/             Request handlers for users, campgrounds and reviews
models/                  Mongoose models: User, Campground, Review
middleware.js            isLoggedIn, isAuthor, isReviewAuthor, Joi validation
schema.js                Joi validation schemas
views/                   EJS pages and partials
public/                  Browser scripts and stylesheets
cloudinary/              Cloudinary and multer storage setup
seeds/                   Sample data script
tests/                   Playwright tests
tests/support/           Service stand-ins and helpers shared by tests
playwright.config.js     Browsers, test server and reports
docker-compose.yml       MongoDB for the tests
```

## Baseline under test

The tag `v1.0-under-test` marks the version of the application that the test suite was written against. Bug reports refer to that tag.
