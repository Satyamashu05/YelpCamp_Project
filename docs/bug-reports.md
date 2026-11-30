# Bug reports

Defects found in YelpCamp by the CSE731 test suite. Every report names the tests that expose it; their results are in `docs/test-summary.md` and `docs/test-cases.md`, and the screenshot, video and trace of each failing test are in `test-results/` after a run.

**Version under test:** tag `v1.0-under-test`, plus the campground-page fix in commit `509cdaf` (D01). Environment: Node 24, Express 5, MongoDB 8.2, Chromium, Firefox and WebKit as bundled with Playwright 1.65.

**Severity:**

| Level | Meaning |
| --- | --- |
| Critical | Another person can damage a user's data without that user doing anything wrong |
| High | A common action fails, or data is left wrong, or the app is unusable for a group of users |
| Medium | An error page, a misleading message, or invalid data in a less common situation |
| Low | Cosmetic, a minor rule not enforced, or wasted storage |

**Class** follows the server-response categories from the lecture: a **fault** is an abnormal server error or a crash; an **exposure** is invalid input accepted, or internal behaviour shown to the user.

## Summary

| Id | Title | Severity | Class | Detected by |
| --- | --- | --- | --- | --- |
| D21 | A page on another site can delete a user's campground; logout is a GET | Critical | Exposure | AUTH-S5, BYP-C-05 |
| D16 | An owner can delete photos belonging to other users' campgrounds | Critical | Exposure | BYP-P-05 |
| D04 | Any password is accepted, even one character | High | Exposure | BYP-V-01 |
| D10 | A location the geocoder cannot find, or a geocoder failure, crashes campground creation | High | Fault | BYP-V-12, NET-07 |
| D19 | A failed edit leaves the campground half-updated | High | Exposure | NET-08, NET-10 |
| D26 | Over plain HTTP the app does not work in WebKit (Safari) | High | Fault | COMPAT-01 |
| D05 | Any email address is accepted | Medium | Exposure | BYP-V-02 |
| D06 | A taken email shows the raw MongoDB error to the user | Medium | Exposure | BYP-V-03 |
| D09 | Ordinary text containing &, < or > is refused as HTML | Medium | Fault | BYP-V-06 |
| D12 | Editing, updating or deleting a campground that no longer exists crashes | Medium | Fault | BYP-V-15, BYP-C-03, CONC-2, ATG-R05, USD-3 |
| D13 | A review posted to a campground that was deleted meanwhile crashes | Medium | Fault | CONC-1 |
| D14 | The review-edit endpoint skips validation | Medium | Fault, exposure | BYP-P-01, BYP-P-09 |
| D15 | A review can be deleted through another campground's URL | Medium | Exposure | BYP-P-08 |
| D27 | Upload errors return a server error page | Medium | Fault | BYP-V-13, NET-09 |
| D28 | Usernames differing only in case can both be registered | Medium | Exposure | AUTH-S6 |
| D31 | While the database is unreachable, requests hang | Medium | Fault | NET-11 |
| D02 | The review-form script crashes on every campground page | Low | Fault | SENT-03 |
| D03 | The layout's file-list script crashes on most pages | Low | Fault | SENT-02, 03, 06, 07, 08 |
| D07 | Ratings of 0 and fractional ratings are stored | Low | Exposure | BYP-V-10 |
| D08 | Blank and extremely long titles are stored | Low | Exposure | BYP-V-04, BYP-V-05 |
| D11 | A malformed campground id in the URL crashes | Low | Fault | BYP-V-14 |
| D17 | Photos of a rejected form stay in storage | Low | Exposure | BYP-P-11 |
| D18 | Deleting a campground leaves its photos in storage | Low | Exposure | E2E-05 |
| D23 | Fixed "2 days ago" text; leftover sample text on the error page | Low | Fault | CIM-4, CIM-5 |
| D24 | Footer and home-page links go nowhere | Low | Fault | LINK-3 |
| D25 | The logout message is never shown | Low | Fault | E2E-08 |
| D29 | The same owner can create identical campgrounds | Low | Exposure | NET-03, NET-12 |
| D30 | Campground photos have no alternative text | Low | Fault | NET-06b |
| D32 | Two tabs editing one campground: the second save silently undoes the first | Low | Exposure | CONC-6 |

**Not counted above:** D01 was found during manual use and fixed before testing began. D20 was predicted but refuted by NET-02. D22 is visible only in the code; see the end of this document.

---

## Critical

### D21: A page on another site can delete a user's campground; logout is a GET

- **Severity:** Critical. **Class:** exposure. **Browsers:** Chromium and Firefox (deletion); Firefox (logout).
- **Detected by:** AUTH-S5 (fails in Chromium and Firefox, passes in WebKit), BYP-C-05 (fails in Firefox).

**Steps to reproduce**
1. Log in as a campground owner.
2. Within two minutes, open a page on another site that contains `<form method="POST" action="http://<app>/campgrounds/<id>?_method=DELETE">` and submits it automatically.

**Expected:** the request is refused; the campground remains.
**Actual:** the campground is deleted. Separately, an `<img src="http://<app>/logout">` on another site logs the user out in Firefox.

**Cause:** no form carries an anti-forgery (CSRF) token, so the server cannot tell a forged request from a real one. The session cookie sets no `SameSite` attribute (`app.js`, `sessionConfig.cookie`), so the browser's default decides: Firefox treats it as `SameSite=None`, and Chromium allows cross-site POSTs for two minutes after the cookie is set. WebKit treats it as `Lax` and blocks the attack. Logout is a GET route (`routes/user.js:22`), which any embedded resource can trigger.

**Suggested fix:** add CSRF tokens to every state-changing form (for example with `csrf-sync`); set `sameSite: 'lax'` on the session cookie; make logout a POST.

### D16: An owner can delete photos belonging to other users' campgrounds

- **Severity:** Critical. **Class:** exposure. **Browsers:** not browser dependent (request level).
- **Detected by:** BYP-P-05.

**Steps to reproduce**
1. User A creates a campground with a photo; note its storage name (for example `YelpCamp/abc123`, visible in the page source).
2. User B edits B's own campground, adding `deleteImages[]=YelpCamp/abc123` to the form.

**Expected:** A's photo is untouched; B can only remove B's own photos.
**Actual:** A's photo is deleted from Cloudinary. A's campground still lists it, so A's page shows a broken image.

**Cause:** `controllers/campgrounds.js:64` calls `cloudinary.uploader.destroy` for every name in `deleteImages` without checking that it belongs to the campground being edited.

**Suggested fix:** delete only names found in `campground.images`; ignore the rest.

---

## High

### D04: Any password is accepted, even one character

- **Severity:** High. **Class:** exposure. **Detected by:** BYP-V-01.

**Steps to reproduce:** send `POST /register` with `username=shortpw&email=shortpw@example.com&password=a` (the browser form's `minlength="6"` stops this only in the browser).
**Expected:** registration refused with a message about password length.
**Actual:** the account is created and logged in.
**Cause:** the length rule exists only as an HTML attribute in `views/users/register.ejs`; the server (`controllers/users.js`, passport-local-mongoose's default validator) accepts any non-empty password.
**Suggested fix:** pass a `passwordValidator` to passport-local-mongoose in `models/user.js`, enforcing at least the same rule as the form.

### D10: A location the geocoder cannot find, or a geocoder failure, crashes campground creation

- **Severity:** High. **Class:** fault. **Detected by:** BYP-V-12, NET-07 (error, timeout and malformed answer).

**Steps to reproduce:** create a campground with a location the geocoder does not know (for example `zzqqxx no such place`), or while the geocoding service is down.
**Expected:** the form is shown again with a message; nothing is stored.
**Actual:** HTTP 500 with `Cannot read properties of undefined (reading 'geometry')`, or the geocoder's own error (`request timed out`, `Cannot read properties of undefined (reading '0')`).
**Cause:** `controllers/campgrounds.js:29` uses `geoData.features[0].geometry` without checking that a result exists, and geocoding errors are not caught.
**Suggested fix:** check `geoData.features?.length`; on no result or an error, flash "We could not find that location" and redirect back to the form.

### D19: A failed edit leaves the campground half-updated

- **Severity:** High. **Class:** exposure. **Detected by:** NET-08 (geocoding fails), NET-10 (photo deletion fails).

**Steps to reproduce:** edit a campground's title and location (or title plus a photo to delete) while the geocoding (or Cloudinary) service is failing.
**Expected:** the edit is saved completely or not at all.
**Actual:** the new title and location are saved but the coordinates are not (NET-08), or the title is saved but the photo is not removed (NET-10); the user sees an error page.
**Cause:** `controllers/campgrounds.js:53` saves the form fields with `findByIdAndUpdate` first, then calls the external services.
**Suggested fix:** call the geocoder and delete photos first, then update the document once; or apply all changes in memory and `save()` at the end.

### D26: Over plain HTTP the app does not work in WebKit (Safari)

- **Severity:** High for any HTTP deployment (none over HTTPS). **Class:** fault. **Browsers:** WebKit only.
- **Detected by:** COMPAT-01 (fails in WebKit, passes in Chromium and Firefox).

**Steps to reproduce:** serve the app over `http://` (as in development) and open it in Safari or Playwright's WebKit; log in.
**Expected:** the page is styled and the form submits.
**Actual:** every request to the app is rewritten to `https://` and fails (`Error performing TLS handshake`): stylesheets and scripts do not load and no form can be submitted.
**Cause:** Helmet's default Content Security Policy, used in `app.js:115`, includes `upgrade-insecure-requests`, which WebKit applies to `localhost`; Chromium and Firefox do not.
**Suggested fix:** omit `upgrade-insecure-requests` when the app is not served over HTTPS (`upgradeInsecureRequests: null` in the directives outside production).

**Note:** the rest of the suite runs WebKit through a proxy that removes only this directive (`tests/support/webkit-proxy.js`), so other WebKit results are still measured.

---

## Medium

### D05: Any email address is accepted

- **Detected by:** BYP-V-02. **Class:** exposure.
- **Steps:** `POST /register` with `email=not-an-email`. **Expected:** refused. **Actual:** account created.
- **Cause:** `type="email"` exists only in the browser form; `models/user.js:6` has no format check.
- **Fix:** add a `match` (or Joi email) validation on the server.

### D06: A taken email shows the raw MongoDB error to the user

- **Detected by:** BYP-V-03. **Class:** exposure (internal details shown to the user).
- **Steps:** register a new username with an email that is already used.
- **Expected:** "An account with that email already exists."
- **Actual:** the page shows `E11000 duplicate key error collection: yelp-camp-test.users index: email_1 dup key: { email: "owner@yelpcamp.test" }`, revealing the database, collection and index names.
- **Cause:** `controllers/users.js:18` flashes `e.message` for every error.
- **Fix:** map duplicate-key errors (code 11000) to a friendly message; show a generic message for anything else.

### D09: Ordinary text containing &, < or > is refused as HTML

- **Detected by:** BYP-V-06. **Class:** fault (valid input rejected).
- **Steps:** create a campground titled `Tom & Jerry Camp`, or with the description `Price < 20 per night`.
- **Expected:** accepted and shown as typed. **Actual:** HTTP 400, `"campground.title" must not include HTML!`
- **Cause:** the `escapeHTML` rule in `schema.js:18` compares the value with its sanitized form; sanitize-html encodes `&`, `<` and `>`, so any text containing them is "different".
- **Fix:** reject only when sanitizing removes tags (compare after decoding entities), and rely on EJS escaping for output, which the views already do.

### D12: Editing, updating or deleting a campground that no longer exists crashes

- **Detected by:** BYP-V-15 (GET edit, PUT, DELETE), BYP-C-03 and CONC-2 (stale form or second tab, all browsers), ATG-R05 (all browsers), USD-3 (a replayed session). **Class:** fault.
- **Steps:** open a campground's edit form; delete the campground in another tab; submit the form.
- **Expected:** "Cannot find that campground", redirect to the list.
- **Actual:** HTTP 500, `Cannot read properties of null (reading 'author')`.
- **Cause:** `middleware.js:45` (`isAuthor`) uses `campground.author` without checking that the campground exists. The edit handler's own not-found branch (`controllers/campgrounds.js:43-45`) is therefore unreachable: the transition-graph model showed this before any test ran, and server coverage confirms those three lines never ran in any of the 492 test runs.
- **Fix:** in `isAuthor`, if the campground is missing, flash an error and redirect to `/campgrounds`.

### D13: A review posted to a campground that was deleted meanwhile crashes

- **Detected by:** CONC-1 (all browsers). **Class:** fault.
- **Steps:** user B opens a campground page; the owner deletes the campground; B submits a review.
- **Expected:** "Cannot find that campground". **Actual:** HTTP 500 (`campground` is null).
- **Cause:** `controllers/review.js:8` pushes onto `campground.reviews` without checking that the campground exists.
- **Fix:** check for `null` and redirect with a message.

### D14: The review-edit endpoint skips validation

- **Detected by:** BYP-P-01 (empty form), BYP-P-09 (rating 99, HTML body). **Class:** fault and exposure.
- **Steps:** as a review's author, send `PUT /campgrounds/<id>/reviews/<rid>/edit` with no fields, or with `review[rating]=99&review[body]=<b>shouting</b>`.
- **Expected:** HTTP 400; review unchanged.
- **Actual:** empty form: HTTP 500, `Cannot destructure property 'body' of 'req.body.review' as it is undefined`. Invalid values: accepted with a normal redirect (302) instead of 400; the handler then writes them as given (`controllers/review.js:18-19`).
- **Cause:** `routes/review.js:9` has no `validateReview` middleware.
- **Fix:** add `validateReview` to the route (no page uses this endpoint yet, but it is reachable).

### D15: A review can be deleted through another campground's URL

- **Detected by:** BYP-P-08 (also database invariant I2). **Class:** exposure.
- **Steps:** as a review's author, send `DELETE /campgrounds/<other campground>/reviews/<review>`.
- **Expected:** refused, or not found. **Actual:** the review is deleted, but the campground it belongs to still lists it (a dangling reference).
- **Cause:** `controllers/review.js` removes the review id from the campground in the URL, not from the campground that holds it, and never checks that they match.
- **Fix:** check that `campground.reviews` contains the review before deleting.

### D27: Upload errors return a server error page

- **Detected by:** BYP-V-13 (PDF, GIF, empty file), NET-09 (upload service fails). **Class:** fault.
- **Steps:** create a campground with a PDF as its photo.
- **Expected:** the form again, with "Only JPEG and PNG images are allowed".
- **Actual:** HTTP 500, `Image file format pdf not allowed` (or `Empty file`, or the service's error).
- **Cause:** errors from `upload.array('images')` (`routes/campground.js:12`) reach the generic error handler, which uses `err.statusCode` (absent) and so answers 500.
- **Fix:** handle upload errors next to the route: flash the message and redirect to the form.

### D28: Usernames differing only in case can both be registered

- **Detected by:** AUTH-S6 (also database invariant I7). **Class:** exposure.
- **Steps:** with `owner` registered, register `OWNER`.
- **Expected:** "That username is taken". **Actual:** a second account is created, and its reviews appear under a name readers will take for `owner`.
- **Cause:** passport-local-mongoose compares usernames case-sensitively (`models/user.js`).
- **Fix:** enable `usernameCaseInsensitive: true` (or store a lower-cased copy with a unique index).

### D31: While the database is unreachable, requests hang

- **Detected by:** NET-11 (NET-11b confirms the app recovers afterwards). **Class:** fault.
- **Steps:** pause the database; request any page.
- **Expected:** an error page within a few seconds. **Actual:** no answer for at least 15 seconds.
- **Cause:** `app.js:30` connects with Mongoose's defaults; every request first loads the session from MongoDB, and operations wait for the database without a short timeout.
- **Fix:** set `serverSelectionTimeoutMS` and `socketTimeoutMS` on the connection, and turn the resulting error into a "Service unavailable" page.

---

## Low

### D02: The review-form script crashes on every campground page

- **Detected by:** SENT-03 (all browsers). **Class:** fault.
- **Actual:** `Cannot read properties of null (reading 'addEventListener')` on load; the review form's own checks (rating chosen, text entered) never run.
- **Cause:** `views/campgrounds/show.ejs:137` selects `.validated-form`, a class no element has (the form uses `needs-validation`).
- **Fix:** select the review form by its id, and only when it exists (guests have no form).

### D03: The layout's file-list script crashes on most pages

- **Detected by:** SENT-02, SENT-03, SENT-06, SENT-07, SENT-08 (all browsers); SENT-01, 04 and 05 pass. **Class:** fault.
- **Actual:** `document.getElementById(...) is null` on the list, campground, login, registration and error pages.
- **Cause:** `views/layouts/boilerplate.ejs:38` attaches a listener to `#images`, which exists only on the new and edit forms.
- **Fix:** check that the element exists, or move the script into those two forms.

### D07: Ratings of 0 and fractional ratings are stored

- **Detected by:** BYP-V-10 (also invariant I6). **Class:** exposure.
- **Actual:** `review[rating]=0` and `review[rating]=2.5` are stored. **Cause:** `schema.js:40` allows `min(0)` and any number. **Fix:** `Joi.number().integer().min(1).max(5)`.

### D08: Blank and extremely long titles are stored

- **Detected by:** BYP-V-04 (100,000 characters), BYP-V-05 (three spaces). **Class:** exposure.
- **Cause:** `schema.js:29` has no `trim()` and no maximum length. **Fix:** `Joi.string().trim().max(100).required()`, and similar limits for the other text fields.

### D11: A malformed campground id in the URL crashes

- **Detected by:** BYP-V-14. **Class:** fault.
- **Actual:** `GET /campgrounds/abc` answers HTTP 500, `Cast to ObjectId failed for value "abc"`. **Expected:** "Cannot find that campground".
- **Cause:** `controllers/campgrounds.js:17` passes the raw id to `findById`. **Fix:** check `mongoose.isValidObjectId(id)` first (in one middleware for all `:id` routes).

### D17: Photos of a rejected form stay in storage

- **Detected by:** BYP-P-11 (also invariant I8). **Class:** exposure (wasted storage).
- **Actual:** submitting a photo with an invalid price uploads the photo, rejects the form, and never deletes the photo.
- **Cause:** `routes/campground.js:12` runs `upload.array('images')` before `validateCampground`. **Fix:** delete `req.files` when validation fails, or validate first.

### D18: Deleting a campground leaves its photos in storage

- **Detected by:** E2E-05 (all browsers; also invariant I8). **Class:** exposure (wasted storage).
- **Cause:** `controllers/campgrounds.js:78` deletes the document and its reviews but not its Cloudinary images. **Fix:** destroy each `campground.images[].filename` after deleting.

### D23: Fixed "2 days ago" text; leftover sample text on the error page

- **Detected by:** CIM-4 (all browsers), CIM-5 (all browsers). **Class:** fault.
- **Actual:** a campground created a moment ago says "2 days ago" (`views/campgrounds/show.ejs:62`); every error page ends with "Whenever you need to, be sure to use margin utilities to keep things nice and tidy." (`views/error.ejs:14`), Bootstrap's example text.
- **Fix:** store a creation date (`timestamps: true`) and show it; delete the sample paragraph.

### D24: Footer and home-page links go nowhere

- **Detected by:** LINK-3. **Class:** fault.
- **Actual:** the footer's Facebook, Twitter, Instagram and GitHub links (`views/partials/footer.ejs:18-27`) and the home page's "Home" link (`views/home.ejs:23`) have `href="#"`.
- **Fix:** link them to real pages, or remove them.

### D25: The logout message is never shown

- **Detected by:** E2E-08 (all browsers). **Class:** fault.
- **Actual:** logging out sets "Good Bye!!" and redirects to `/`, but the home page (`views/home.ejs`) does not include the flash partial, so the message is discarded.
- **Fix:** include `partials/flash` in the home page, or redirect logout to `/campgrounds`.

### D29: The same owner can create identical campgrounds

- **Detected by:** NET-12 (deliberate), NET-03 (a lost response followed by a resubmit, all browsers); first noticed by hand. **Class:** exposure. Requirements gap: no rule exists.
- **Actual:** submitting the same title and location twice creates two campgrounds.
- **Proposed rule:** one owner cannot have two campgrounds with the same title and location; the second attempt shows a message.

### D30: Campground photos have no alternative text

- **Detected by:** NET-06b (all browsers). **Class:** fault (accessibility).
- **Actual:** the carousel images in `views/campgrounds/show.ejs:12` have `alt=""`; when they fail to load, or for screen-reader users, nothing describes them.
- **Fix:** `alt="<campground title>, photo <n>"`.

### D32: Two tabs editing one campground: the second save silently undoes the first

- **Detected by:** CONC-6 (all browsers). **Class:** exposure (lost update). Requirements gap.
- **Steps:** open the edit form in two tabs; rename the campground in tab 1 and save; change only the price in tab 2 and save.
- **Expected:** both changes kept, or tab 2 warned that the campground changed.
- **Actual:** the final title is the old one: tab 2's stale form overwrote tab 1's rename.
- **Fix:** send the document version (`__v`) with the form and refuse to save if it changed (optimistic locking).

---

## Not counted

### D01 (fixed before testing): the campground page never showed its map

Found by hand on the first day: a stray space in an EJS tag (`<% -` instead of `<%-`) left the map's data empty, and the map script read a variable that was never defined. Fixed in commit `509cdaf`, which also added a default photo for campgrounds without one. SENT-03 confirms no map-script error remains.

### D20 (refuted): a double click on Submit creates two records

Predicted from code review. NET-02 double-clicks with real mouse presses 200 ms apart while the server is slow: all three browsers submit the form only once. The prediction was wrong; the test stays as a regression check.

### D22 (code inspection only): the registration handler calls an undefined `next`

`controllers/users.js:13` calls `next(err)` if logging the new user in fails, but `next` is not a parameter of the handler, so that error path would throw `ReferenceError` instead of reaching the error page. Logging in right after a successful registration does not fail in any test environment, so no black-box test can reach this branch: server coverage shows it was never taken in the official run (`users.js` branch coverage 78.6%). It is reported from code review. **Fix:** add `next` to the handler's parameters.
