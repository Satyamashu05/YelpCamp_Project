// CIM: Component Interaction Model of the campground page (Offutt and Wu, SoSyM 2010).
//
// The page (views/campgrounds/show.ejs) is built from nine atomic sections:
//   P1  layout head, navbar, flash message, map container       always
//   P2  one carousel image                                       once per image
//   P2' the default image                                        when there are no images
//   P3  carousel previous and next controls                      more than one image
//   P4  title, description, location, author, price              always
//   P5  Edit and Delete controls                                 viewer is the owner
//   P6  review form                                              viewer is logged in
//   P7  one review card                                          once per review
//   P8  delete-review button inside a card                       viewer wrote that review
//   P9  scripts and footer                                       always
//
// Component expression:
//   P1 . (P2* | P2') . (P3 | e) . P4 . (P5 | e) . (P6 | e) . (P7 . (P8 | e))* . P9
//
// CIM-1 to CIM-3 send every section, take both sides of every selection, and
// run each iteration zero, one and many times.

const { test, expect, models } = require('../support/fixtures');

const { Campground, Review } = models;
const IMAGE = 'https://res.cloudinary.com/djt66cfgl/image/upload/v1753939180/YelpCamp/xlszh5qeyhap3u8ddf7x.jpg';

const SECTIONS = {
    P1: page => page.locator('nav.navbar'),
    map: page => page.locator('#map'),
    P2: page => page.locator('.carousel-item img:not([alt="Default campground image"])'),
    P2default: page => page.locator('.carousel-item img[alt="Default campground image"]'),
    P3: page => page.locator('.carousel-control-prev, .carousel-control-next'),
    P4title: page => page.locator('.card-title').first(),
    P5: page => page.locator('a.btn', { hasText: 'Edit' }).or(page.locator('form[action$="?_method=DELETE"]:not([action*="/reviews/"])')),
    P6: page => page.getByRole('heading', { name: 'Leave a Review' }),
    P7: page => page.locator('.card .card-text', { hasText: 'Review:' }),
    P8: page => page.locator('form[action*="/reviews/"]'),
    P9: page => page.locator('footer')
};

// Creates a campground owned by `owner` with `images` photos and reviews by
// the given authors, and returns its id.
async function makeCampground(seed, { title, images, reviewers }) {
    const reviews = await Review.create(reviewers.map((who, i) => ({
        body: `${title} review ${i + 1} by ${who}`, rating: 3 + (i % 3), author: seed.users[who]._id
    })));
    const camp = await Campground.create({
        title,
        location: 'Austin, Texas',
        price: 30,
        description: `${title} for the component model.`,
        author: seed.users.owner._id,
        geometry: { type: 'Point', coordinates: [-97.74, 30.27] },
        images: Array.from({ length: images }, (_, i) => ({ url: IMAGE, filename: `YelpCamp/cim-${i + 1}` })),
        reviews: reviews.map(r => r._id)
    });
    return camp._id;
}

async function expectSections(page, expected) {
    await expect(SECTIONS.P1(page), 'P1 navbar').toHaveCount(1);
    await expect(SECTIONS.map(page), 'P1 map container').toHaveCount(1);
    await expect(SECTIONS.P2(page), 'P2 carousel images').toHaveCount(expected.P2);
    await expect(SECTIONS.P2default(page), "P2' default image").toHaveCount(expected.P2 === 0 ? 1 : 0);
    await expect(SECTIONS.P3(page), 'P3 carousel controls').toHaveCount(expected.P3 ? 2 : 0);
    await expect(SECTIONS.P4title(page), 'P4 title').toHaveText(expected.title);
    await expect(page.getByText('/night'), 'P4 price').toHaveCount(1);
    await expect(SECTIONS.P5(page), 'P5 owner controls').toHaveCount(expected.P5 ? 2 : 0);
    await expect(SECTIONS.P6(page), 'P6 review form').toHaveCount(expected.P6 ? 1 : 0);
    await expect(SECTIONS.P7(page), 'P7 review cards').toHaveCount(expected.P7);
    await expect(SECTIONS.P8(page), 'P8 delete-review buttons').toHaveCount(expected.P8);
    await expect(SECTIONS.P9(page), 'P9 footer').toHaveCount(1);
}

test('CIM-1 guest, no images, no reviews: P1 P2\' P4 P9', async ({ page, seed }) => {
    await page.goto(`/campgrounds/${seed.campgrounds.three._id}`);
    await expectSections(page, { title: 'Seed Camp Three', P2: 0, P3: false, P5: false, P6: false, P7: 0, P8: 0 });
});

test('CIM-2 owner, one image, one own review: P1 P2 P4 P5 P6 P7.P8 P9', async ({ page, loginAs, seed }) => {
    const id = await makeCampground(seed, { title: 'CIM Two', images: 1, reviewers: ['owner'] });
    await loginAs('owner');
    await page.goto(`/campgrounds/${id}`);
    await expectSections(page, { title: 'CIM Two', P2: 1, P3: false, P5: true, P6: true, P7: 1, P8: 1 });
});

test('CIM-3 non-owner, three images, three reviews, one by the viewer: P2x3 P3 P6 P7x3 P8x1', async ({ page, loginAs, seed }) => {
    const id = await makeCampground(seed, { title: 'CIM Three', images: 3, reviewers: ['owner', 'reviewer', 'stranger'] });
    await loginAs('reviewer');
    await page.goto(`/campgrounds/${id}`);
    await expectSections(page, { title: 'CIM Three', P2: 3, P3: true, P5: false, P6: true, P7: 3, P8: 1 });
});

test('CIM-4 the campground page shows when the campground was added, not a fixed text',
    { annotation: { type: 'defect', description: 'D23 the page always says "2 days ago"' } },
    async ({ page, loginAs }) => {
        await loginAs('owner');
        await page.goto('/campgrounds/new');
        await page.locator('#title').fill('Brand New Camp');
        await page.locator('#location').fill('Austin, Texas');
        await page.locator('#price').fill('10');
        await page.locator('#description').fill('Added a moment ago.');
        await page.getByRole('button', { name: 'Add campground' }).click();
        await expect(page.getByRole('heading', { name: 'Brand New Camp' })).toBeVisible();
        await expect(page.locator('.card-footer'), 'age of a campground added just now').not.toHaveText('2 days ago');
    });

test('CIM-5 the error page contains only the error, no leftover template text',
    { annotation: { type: 'defect', description: 'D23 error page has leftover template text' } },
    async ({ page }) => {
        await page.goto('/no-such-page');
        await expect(page.locator('h4.alert-heading')).toHaveText('Page Not Found');
        await expect(page.getByText('margin utilities'), 'leftover Bootstrap example text').toHaveCount(0);
    });
