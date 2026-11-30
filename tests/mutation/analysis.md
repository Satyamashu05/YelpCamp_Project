## Analysis

**Score history.** The suite was measured three times.

| Run | Detected | Survived | Score | What changed |
| --- | --- | --- | --- | --- |
| 1 | 74 | 7 | 91.4% | Inflated: 10 false kills from flaky tests (see the last paragraph) |
| 2 | 64 | 17 | 79.0% | First clean run |
| 3 | 70 | 11 | 86.4% | After adding tests for the 6 gaps run 2 found; the tables above are this run |

**Equivalent mutants.** Six surviving mutants cannot change what any user or test observes: two `join` separators (Joi reports only the first error), a removed `console.log`, the always-true `returnTo` check, and two changes inside the HTML filter that leave its behaviour the same. No test can kill an equivalent mutant, so the score with them excluded, 93.3% (70 of 75), is the fairer measure of the suite.

**Covered elsewhere.** Four survivors change the "return to the page you wanted after login" behaviour or the login-required message. The browser tests E2E-06 and ATG-R02 check both, but the mutation run uses only the request-level suites, which do not exercise them.

**Gaps found and closed.** Run 2 left six survivors that were real gaps in the request-level suites: no test checked the message shown when a review is rejected, and no test used a review id that does not exist. BYP-V-11 now also checks the message, and AUTH-S7 and AUTH-S8 delete and edit a review that does not exist. In run 3 all six are killed, and no other mutant changed status.

**Open question.** One survivor remains a requirement decision rather than a gap: whether harmless formatting tags such as `<b>` should be refused in titles (they are escaped on display either way).

**A lesson from the first run.** The first run reported 91.4%. Ten of its "kills" came from tests that failed at random: the parallel runs shared Playwright's output folder, and each run emptied it at start, deleting files the others were still writing. A survivor cannot be caused by a flaky test, but a false kill can, so flakiness only ever inflates a mutation score. After giving each run its own output folder, twelve parallel runs of the unmutated code passed cleanly, and run 2 changed exactly those ten mutants from killed to survived.
