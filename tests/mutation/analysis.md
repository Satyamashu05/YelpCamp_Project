## Analysis

**Equivalent mutants.** Six surviving mutants cannot change what any user or test observes: two `join` separators (Joi reports only the first error), a removed `console.log`, the always-true `returnTo` check, and two changes inside the HTML filter that leave its behaviour the same. No test can kill an equivalent mutant, so the score with them excluded, 85.3% (64 of 75), is the fairer measure of the suite.

**Covered elsewhere.** Four survivors change the "return to the page you wanted after login" behaviour or the login-required message. The browser tests E2E-06 and ATG-R02 check both, but the mutation run uses only the request-level suites, which do not exercise them.

**Gaps.** Six survivors showed real gaps in the request-level suites: no test checked the message shown when a review is rejected, and no test used a review id that does not exist. One more, the HTML filter's allowed tags, is a requirement question rather than a gap.

**A lesson from the first run.** The first full run reported 91.4%. Ten of its "kills" came from tests that failed at random: the parallel runs shared Playwright's output folder, and each run emptied it at start, deleting files the others were still writing. A survivor cannot be caused by a flaky test, but a false kill can, so flakiness only ever inflates a mutation score. After giving each run its own output folder, twelve parallel runs of the unmutated code passed cleanly, and the rerun above changed exactly those ten mutants from killed to survived.
