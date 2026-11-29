// Serves the browser-side MapTiler stand-in (maptiler-sdk-stub.js) in place
// of the real SDK, and blocks MapTiler's tile and style servers.
//
//   await useMapStub(page);
//   ...
//   const map = await mapStubRecord(page);   // what the page gave the map

const fs = require('node:fs');
const path = require('node:path');

const STUB_SOURCE = fs.readFileSync(path.join(__dirname, 'maptiler-sdk-stub.js'), 'utf8');

async function useMapStub(page) {
    await page.route('https://cdn.maptiler.com/**', route => {
        const isScript = new URL(route.request().url()).pathname.endsWith('.js');
        return route.fulfill({
            contentType: isScript ? 'application/javascript' : 'text/css',
            body: isScript ? STUB_SOURCE : ''
        });
    });
    await page.route(/api\.maptiler\.com/, route => route.abort());
}

const mapStubRecord = page => page.evaluate(() => {
    const r = window.__maptilerStub;
    return r && {
        maps: r.maps,
        markers: r.markers.map(m => ({ lngLat: m.lngLat, popup: m.popup && m.popup.html })),
        sources: Object.fromEntries(Object.entries(r.sources).map(([id, s]) => [id, s.data])),
        layers: r.layers
    };
});

module.exports = { useMapStub, mapStubRecord };
