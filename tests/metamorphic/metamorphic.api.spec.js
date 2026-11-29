// META: metamorphic testing of location and map data.
//
// For location data there is often no exact expected value to compare with
// (what are the "right" coordinates for a place name?). A metamorphic test
// instead checks a relation between two or more runs: change the input in a
// known way and check the output changes, or does not change, as it must.
//
//   META-1  editing only the title leaves the coordinates unchanged
//   META-2  changing the location changes the coordinates; changing it back
//           restores them exactly
//   META-3  the map on the list page always has one point per campground,
//           before and after a create and a delete
//   META-4  saving the edit form without changes leaves the campground unchanged
//   META-5  each campground's point on the list map equals the marker on its
//           own page
//
// The strategy's original META-4 (the same place typed in different letter
// case gives the same coordinates) was dropped: with the geocoding stand-in,
// that relation would test the stand-in, not the app.

const { test, expect, models } = require('../support/fixtures');
const { login, campgroundForm, multipart, postCampground } = require('../support/http');

const { Campground } = models;

const geometryOf = async id => (await Campground.findById(id).lean()).geometry.coordinates;

function editForm(camp, changes = {}) {
    return campgroundForm({
        'campground[title]': camp.title,
        'campground[location]': camp.location,
        'campground[price]': String(camp.price),
        'campground[description]': camp.description,
        ...changes
    });
}
const update = (request, id, fields) => request.post(`/campgrounds/${id}?_method=PUT`, {
    multipart: multipart(fields), maxRedirects: 0
});

// The map data embedded in the list page's script.
async function listMapPoints(request) {
    const html = await (await request.get('/campgrounds')).text();
    const json = html.match(/const campgrounds =\s*\{features:\s*([\s\S]*?)\};\s*<\/script>/)[1];
    return JSON.parse(json).map(c => ({ id: c._id, title: c.title, coordinates: c.geometry.coordinates }));
}

// The marker data embedded in a campground page's script.
async function pageMarker(request, id) {
    const html = await (await request.get(`/campgrounds/${id}`)).text();
    return JSON.parse(html.match(/const campground = (\{[\s\S]*?\});\s*<\/script>/)[1]).geometry.coordinates;
}

test.beforeEach(async ({ request }) => {
    await login(request, 'owner');
});

test('META-1 editing only the title leaves the coordinates unchanged', async ({ request, seed }) => {
    const id = seed.campgrounds.one._id;
    const before = await geometryOf(id);
    const camp = await Campground.findById(id).lean();
    await update(request, id, editForm(camp, { 'campground[title]': 'Only The Title Changed' }));
    expect((await Campground.findById(id).lean()).title).toBe('Only The Title Changed');
    expect(await geometryOf(id)).toEqual(before);
});

test('META-2 changing the location changes the coordinates, changing it back restores them', async ({ request, seed }) => {
    const id = seed.campgrounds.two._id;
    const camp = await Campground.findById(id).lean();
    const original = await geometryOf(id);

    await update(request, id, editForm(camp, { 'campground[location]': 'Portland, Oregon' }));
    const moved = await geometryOf(id);
    expect(moved, 'coordinates after moving').not.toEqual(original);

    await update(request, id, editForm(camp));
    expect(await geometryOf(id), 'coordinates after moving back').toEqual(original);
});

test('META-3 the list map has one point per campground, before and after a create and a delete', async ({ request, seed }) => {
    const count = async () => [(await listMapPoints(request)).length, await Campground.countDocuments()];
    const [mapBefore, dbBefore] = await count();
    expect(mapBefore).toBe(dbBefore);

    await postCampground(request, { 'campground[title]': 'Map Count Camp' });
    expect(await count(), 'after a create').toEqual([mapBefore + 1, dbBefore + 1]);

    await request.post(`/campgrounds/${seed.campgrounds.one._id}?_method=DELETE`, { maxRedirects: 0 });
    expect(await count(), 'after a delete').toEqual([mapBefore, dbBefore]);
});

test('META-4 saving the edit form without changes leaves the campground unchanged', async ({ request, seed }) => {
    const id = seed.campgrounds.one._id;
    const before = await Campground.findById(id).lean();
    await update(request, id, editForm(before));
    const after = await Campground.findById(id).lean();
    const comparable = c => ({ ...c, __v: undefined });
    expect(comparable(after)).toEqual(comparable(before));
});

test('META-5 each campground has the same coordinates on the list map and on its own page', async ({ request }) => {
    await postCampground(request, { 'campground[title]': 'Consistency Camp', 'campground[location]': 'Madison, Wisconsin' });
    for (const point of await listMapPoints(request)) {
        expect(await pageMarker(request, point.id), `marker of ${point.title}`).toEqual(point.coordinates);
    }
});
