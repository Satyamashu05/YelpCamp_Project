// USD: user-session data-based testing (Elbaum et al., IEEE TSE 2005).
//
// Twelve sessions recorded from real use of the UI (sessions.json, made by
// record-sessions.js) are replayed as HTTP requests, in the lecture's three
// stand-alone variants:
//
//   USD-1  direct reuse: each session replayed as recorded. Oracle: every
//          response has the recorded status and redirect target.
//   USD-2  combined sessions: the start of one session joined to the end of
//          another at a shared URL. Oracle: no server error.
//   USD-3  form modifications: one request's form with a character deleted
//          from one value, or from every value. Oracle: no server error.
//
// Every test starts from the same seed the sessions were recorded on, and the
// database invariants are checked after each one.

const { test, expect } = require('../support/fixtures');
const { sessions, describe, normaliseLocation, send, combinations, modifications } = require('./replay');

// The browser sometimes asked "has this page changed?" and got 304 Not
// Modified. Replayed requests carry no browser cache, so the server answers
// 200 with the full page. Both mean the same page.
const sameMeaning = status => (status === 304 ? 200 : status);

test.describe('USD-1 direct reuse', () => {
    for (const session of sessions) {
        test(`USD-1 ${session.id} ${session.persona}`, async ({ request }) => {
            for (const [i, recorded] of session.requests.entries()) {
                const response = await send(request, recorded);
                expect({ status: sameMeaning(response.status()), location: normaliseLocation(response.headers().location) },
                    `request ${i + 1} of ${session.requests.length}: ${describe(recorded)}`)
                    .toEqual({ status: sameMeaning(recorded.status), location: normaliseLocation(recorded.location) });
            }
        });
    }
});

test.describe('USD-2 combined sessions', () => {
    for (const combined of combinations()) {
        test(`USD-2 ${combined.name}`, async ({ request }) => {
            for (const [i, recorded] of combined.requests.entries()) {
                const response = await send(request, recorded);
                expect(response.status(), `request ${i + 1} of ${combined.requests.length}: ${describe(recorded)}`)
                    .toBeLessThan(500);
            }
        });
    }
});

test.describe('USD-3 sessions with modified forms', () => {
    for (const modified of modifications()) {
        test(`USD-3 ${modified.name}`, async ({ request }) => {
            for (const [i, recorded] of modified.session.requests.entries()) {
                const response = await send(request, recorded, i === modified.index ? modified.mutate : undefined);
                expect(response.status(), `request ${i + 1} of ${modified.session.requests.length}: ${describe(recorded)}`)
                    .toBeLessThan(500);
            }
        });
    }
});
