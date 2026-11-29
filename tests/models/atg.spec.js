// ATG: Application Transition Graph coverage (Offutt and Wu, SoSyM 2010).
//
// The graph in the strategy document has seven page components (Home, List,
// Show, New, Edit, Login, Register) plus the error page. Each test below
// performs one transition through the UI and checks that the browser lands on
// the expected component. The coverage criterion is every transition
// exercised at least once; each test is annotated with the transition and its
// type in the lecture's terms:
//   simple link      an <a> tag
//   form link        a form submission (here always followed by a redirect)
//   redirect         a server-side transition the user does not choose
//   operational      Back, Forward, Refresh, a typed URL, a page from cache
// Component-expression transitions (a page rendered differently by state) are
// covered by cim.spec.js.

const { test, expect, models, USERS } = require('../support/fixtures');
const {
    flash, registerViaUi, loginViaUi, fillLoginForm, logoutViaUi, fillCampgroundForm,
    postReviewViaUi, deleteCampgroundButton, deleteReviewButton
} = require('../support/ui');

const { Review } = models;
const ID = '[0-9a-f]{24}';

const NODES = {
    Home: /^\/$/,
    List: /^\/campgrounds$/,
    New: /^\/campgrounds\/new$/,
    Show: new RegExp(`^/campgrounds/${ID}$`),
    Edit: new RegExp(`^/campgrounds/${ID}/edit$`),
    Login: /^\/login$/,
    Register: /^\/register$/
};

// The component the browser is showing now.
async function currentNode(page) {
    if (await page.locator('h4.alert-heading').count()) return 'Error';
    const path = new URL(page.url()).pathname;
    return Object.keys(NODES).find(node => NODES[node].test(path)) || `unknown (${path})`;
}

async function expectNode(page, node) {
    await page.waitForLoadState();
    await expect.poll(() => currentNode(page), { message: `expected to land on ${node}` }).toBe(node);
}

// Navbar links carry a Font Awesome icon whose glyph becomes part of the link's
// accessible name (" Campgrounds"), so match on how the name ends.
const navLink = (page, name) => page.locator('nav').getByRole('link', { name: new RegExp(`(^|\\s)${name}$`) });
const transition = (type, description) => ({ annotation: { type: 'transition', description: `${type}: ${description}` } });

test.describe('ATG simple links', () => {
    test('ATG-L01 Home -> List', transition('simple link', 'Home -> List ("View Campgrounds")'), async ({ page }) => {
        await page.goto('/');
        await page.getByRole('link', { name: 'View Campgrounds' }).click();
        await expectNode(page, 'List');
    });

    test('ATG-L02 Home -> Login', transition('simple link', 'Home -> Login (navbar)'), async ({ page }) => {
        await page.goto('/');
        await navLink(page, 'Login').click();
        await expectNode(page, 'Login');
    });

    test('ATG-L03 Login -> Register', transition('simple link', 'Login -> Register ("Register here")'), async ({ page }) => {
        await page.goto('/login');
        await page.getByRole('link', { name: 'Register here' }).click();
        await expectNode(page, 'Register');
    });

    test('ATG-L04 Register -> Login', transition('simple link', 'Register -> Login ("Login here")'), async ({ page }) => {
        await page.goto('/register');
        await page.getByRole('link', { name: 'Login here' }).click();
        await expectNode(page, 'Login');
    });

    test('ATG-L05 List -> Show', transition('simple link', 'List -> Show ("View <title>")'), async ({ page }) => {
        await page.goto('/campgrounds');
        await page.getByRole('link', { name: 'View Seed Camp One' }).click();
        await expectNode(page, 'Show');
        await expect(page.getByRole('heading', { name: 'Seed Camp One' })).toBeVisible();
    });

    test('ATG-L06 Show -> Edit', transition('simple link', 'Show -> Edit ("Edit", owner only)'), async ({ page, loginAs, seed }) => {
        await loginAs('owner');
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
        await page.getByRole('link', { name: 'Edit' }).click();
        await expectNode(page, 'Edit');
    });

    test('ATG-L07 Edit -> Show', transition('simple link', 'Edit -> Show ("Cancel")'), async ({ page, loginAs, seed }) => {
        await loginAs('owner');
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}/edit`);
        await page.getByRole('link', { name: 'Cancel' }).click();
        await expectNode(page, 'Show');
    });

    test('ATG-L08 List -> New', transition('simple link', 'any page -> New (navbar "Add Campground")'), async ({ page, loginAs }) => {
        await loginAs('owner');
        await page.goto('/campgrounds');
        await navLink(page, 'Add Campground').click();
        await expectNode(page, 'New');
    });

    test('ATG-L09 Show -> List', transition('simple link', 'any page -> List (navbar "Campgrounds")'), async ({ page, seed }) => {
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
        await navLink(page, 'Campgrounds').click();
        await expectNode(page, 'List');
    });

    test('ATG-L10 List -> Home', transition('simple link', 'any page -> Home (navbar "Home")'), async ({ page }) => {
        await page.goto('/campgrounds');
        await navLink(page, 'Home').click();
        await expectNode(page, 'Home');
    });
});

test.describe('ATG form links', () => {
    test('ATG-F01 Login -> List (login succeeds)', transition('form link', 'Login -> List via redirect'), async ({ page }) => {
        await loginViaUi(page, USERS.owner);
        await expectNode(page, 'List');
    });

    test('ATG-F02 Login -> Login (login fails)', transition('form link', 'Login -> Login via redirect, with a message'), async ({ page }) => {
        await loginViaUi(page, { username: 'owner', password: 'not-the-password' });
        await expectNode(page, 'Login');
        await expect(flash(page)).toContainText('Password or username is incorrect');
    });

    test('ATG-F03 Register -> List (registration succeeds)', transition('form link', 'Register -> List via redirect'), async ({ page }) => {
        await registerViaUi(page, { username: 'atguser', email: 'atg@yelpcamp.test', password: 'atg-pass-123' });
        await expectNode(page, 'List');
    });

    test('ATG-F04 Register -> Register (name taken)', transition('form link', 'Register -> Register via redirect, with a message'), async ({ page }) => {
        await registerViaUi(page, { username: 'owner', email: 'other@yelpcamp.test', password: 'atg-pass-123' });
        await expectNode(page, 'Register');
        await expect(flash(page)).toContainText('already registered');
    });

    test('ATG-F05 New -> Show (campground created)', transition('form link', 'New -> Show via redirect'), async ({ page, loginAs }) => {
        await loginAs('owner');
        await page.goto('/campgrounds/new');
        await fillCampgroundForm(page, { title: 'ATG Camp', location: 'Portland, Oregon', price: 10, description: 'ATG.' });
        await page.getByRole('button', { name: 'Add campground' }).click();
        await expectNode(page, 'Show');
    });

    test('ATG-F06 New -> Error (server rejects the form)', transition('form link', 'New -> Error page (400)'), async ({ page, loginAs }) => {
        await loginAs('owner');
        await page.goto('/campgrounds/new');
        await fillCampgroundForm(page, { title: '<b>ATG</b>', location: 'Portland, Oregon', price: 10, description: 'ATG.' });
        await page.getByRole('button', { name: 'Add campground' }).click();
        await expectNode(page, 'Error');
    });

    test('ATG-F07 Edit -> Show (campground updated)', transition('form link', 'Edit -> Show via redirect'), async ({ page, loginAs, seed }) => {
        await loginAs('owner');
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}/edit`);
        await fillCampgroundForm(page, { price: 26 });
        await page.getByRole('button', { name: 'Update Campground' }).click();
        await expectNode(page, 'Show');
    });

    test('ATG-F08 Show -> List (campground deleted)', transition('form link', 'Show -> List via redirect'), async ({ page, loginAs, seed }) => {
        await loginAs('owner');
        await page.goto(`/campgrounds/${seed.campgrounds.three._id}`);
        await deleteCampgroundButton(page).click();
        await expectNode(page, 'List');
    });

    test('ATG-F09 Show -> Show (review posted)', transition('form link', 'Show -> Show via redirect'), async ({ page, loginAs, seed }) => {
        await loginAs('reviewer');
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
        await postReviewViaUi(page, { rating: 4, body: 'ATG review' });
        await expectNode(page, 'Show');
    });

    test('ATG-F10 Show -> Show (review deleted)', transition('form link', 'Show -> Show via redirect'), async ({ page, loginAs, seed }) => {
        await loginAs('reviewer');
        await page.goto(`/campgrounds/${seed.campgrounds.two._id}`);
        await deleteReviewButton(page, 'Lovely spot by the river.').click();
        await expectNode(page, 'Show');
    });

    test('ATG-F11 any page -> Home (logout)', transition('simple link', 'any page -> Home via redirect ("Logout")'), async ({ page, loginAs }) => {
        await loginAs('owner');
        await page.goto('/campgrounds');
        await logoutViaUi(page);
        await expectNode(page, 'Home');
    });
});

test.describe('ATG redirects the user does not choose', () => {
    test('ATG-R01 guest -> New is sent to Login', transition('redirect', 'New -> Login (isLoggedIn)'), async ({ page }) => {
        await page.goto('/campgrounds/new');
        await expectNode(page, 'Login');
    });

    test('ATG-R02 after that login, back to New', transition('redirect', 'Login -> New (returnTo)'), async ({ page }) => {
        await page.goto('/campgrounds/new');
        await fillLoginForm(page, USERS.owner);
        await expectNode(page, 'New');
    });

    test('ATG-R03 non-owner -> Edit is sent back to Show', transition('redirect', 'Edit -> Show (isAuthor)'), async ({ page, loginAs, seed }) => {
        await loginAs('stranger');
        await page.goto(`/campgrounds/${seed.campgrounds.one._id}/edit`);
        await expectNode(page, 'Show');
        await expect(flash(page)).toContainText('You do not have permission');
    });

    test('ATG-R04 Show of a campground that does not exist -> List', transition('redirect', 'Show -> List ("Cannot find")'), async ({ page }) => {
        await page.goto('/campgrounds/64b000000000000000000000');
        await expectNode(page, 'List');
        await expect(flash(page)).toContainText('Cannot find that campground');
    });

    test('ATG-R05 Edit of a campground that does not exist -> List',
        {
            annotation: [
                { type: 'transition', description: 'redirect: Edit -> List (the edit handler\'s own "not found" branch)' },
                { type: 'defect', description: 'D12 this transition is infeasible: isAuthor crashes first' }
            ]
        },
        async ({ page, loginAs }) => {
            await loginAs('owner');
            await page.goto('/campgrounds/64b000000000000000000000/edit');
            await expectNode(page, 'List');
        });
});

test.describe('ATG operational transitions', () => {
    test('ATG-O1 Back after logout, then Refresh: the page shows a guest view',
        transition('operational', 'Back after logout, then Refresh'),
        async ({ page, seed }) => {
            await loginViaUi(page, USERS.owner);
            await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
            await logoutViaUi(page);
            await page.goBack();
            await page.reload();
            await expectNode(page, 'Show');
            await expect(page.getByRole('link', { name: 'Edit' }), 'owner controls after logout').toHaveCount(0);
            await expect(navLink(page, 'Login')).toBeVisible();
        });

    test('ATG-O2 Back after deleting, then Refresh: sent to List',
        transition('operational', 'Back after delete, then Refresh'),
        async ({ page, loginAs, seed }) => {
            await loginAs('owner');
            await page.goto(`/campgrounds/${seed.campgrounds.three._id}`);
            await deleteCampgroundButton(page).click();
            await expectNode(page, 'List');
            await page.goBack();
            await page.reload();
            await expectNode(page, 'List');
            await expect(flash(page)).toContainText('Cannot find that campground');
        });

    test('ATG-O3 Refresh after posting a review does not post it again',
        transition('operational', 'Refresh after a form post'),
        async ({ page, loginAs, seed }) => {
            await loginAs('reviewer');
            await page.goto(`/campgrounds/${seed.campgrounds.one._id}`);
            await postReviewViaUi(page, { rating: 5, body: 'ATG refresh review' });
            await page.reload();
            await page.reload();
            expect(await Review.countDocuments({ body: 'ATG refresh review' })).toBe(1);
        });

    test('ATG-O4 a typed URL to a guarded page sends a guest to Login',
        transition('operational', 'typed URL to Edit as a guest'),
        async ({ page, seed }) => {
            await page.goto(`/campgrounds/${seed.campgrounds.one._id}/edit`);
            await expectNode(page, 'Login');
        });

    test('ATG-O5 Back and Forward between List and Show',
        transition('operational', 'Back and Forward (page possibly from cache)'),
        async ({ page }) => {
            await page.goto('/campgrounds');
            await page.getByRole('link', { name: 'View Seed Camp Two' }).click();
            await expectNode(page, 'Show');
            await page.goBack();
            await expectNode(page, 'List');
            await page.goForward();
            await expectNode(page, 'Show');
            await expect(page.getByRole('heading', { name: 'Seed Camp Two' })).toBeVisible();
        });
});
