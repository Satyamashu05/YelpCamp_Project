// LINK: testing the site as a graph of pages and links (the lecture's
// "testing static hypertext web sites").
//
// Starting from the home page, a breadth-first crawl follows every link to a
// page on this site, once as a guest and once logged in as the owner. Nodes
// are pages, edges are links. The criterion is edge coverage: every link is
// followed at least once and must lead to a working page (no 4xx or 5xx).
// /logout is requested last, after the crawl, so the crawl stays logged in.
// LINK-3 checks for placeholder links (href="#") that go nowhere.

const { test, expect } = require('../support/fixtures');
const { BASE_URL } = require('../support/env');
const { login } = require('../support/http');

const LINK = /<a\s[^>]*?href="([^"]*)"/g;

async function crawl(client) {
    const pages = new Map();          // path -> status
    const edges = [];                 // { from, to, href, status }
    const placeholders = [];          // { page, href }
    const queue = ['/'];
    pages.set('/', null);

    while (queue.length) {
        const from = queue.shift();
        const response = await client.get(from, { maxRedirects: 0 });
        pages.set(from, response.status());
        if (response.status() >= 300) continue;

        const html = await response.text();
        for (const [, href] of html.matchAll(LINK)) {
            if (href === '#' || href === '') {
                placeholders.push({ page: from, href: href || '(empty)' });
                continue;
            }
            if (href.startsWith('#')) {
                // A link within the page: its target id must exist.
                if (!html.includes(`id="${href.slice(1)}"`)) placeholders.push({ page: from, href });
                continue;
            }
            const url = new URL(href, BASE_URL + from);
            if (url.origin !== BASE_URL) continue;
            const to = url.pathname + url.search;
            edges.push({ from, to });
            if (to === '/logout') continue;
            if (!pages.has(to)) {
                pages.set(to, null);
                queue.push(to);
            }
        }
    }
    if (edges.some(e => e.to === '/logout')) {
        pages.set('/logout', (await client.get('/logout', { maxRedirects: 0 })).status());
    }
    return { pages, edges, placeholders };
}

function report(result, label) {
    const broken = [...result.pages].filter(([, status]) => status >= 400).map(([path, status]) => `${path} -> ${status}`);
    test.info().annotations.push({
        type: 'result',
        description: `${label}: ${result.pages.size} pages, ${result.edges.length} links followed, ${broken.length} broken`
    });
    return broken;
}

test('LINK-1 as a guest, every link leads to a working page', async ({ request }) => {
    const result = await crawl(request);
    const broken = report(result, 'guest');
    expect(broken, 'pages answering with an error').toEqual([]);
    expect(result.pages.size, 'pages reached').toBeGreaterThanOrEqual(6);
});

test('LINK-2 logged in, every link leads to a working page', async ({ request }) => {
    await login(request, 'owner');
    const result = await crawl(request);
    const broken = report(result, 'owner');
    expect(broken, 'pages answering with an error').toEqual([]);
    expect([...result.pages.keys()], 'owner-only pages reached').toEqual(expect.arrayContaining(['/campgrounds/new']));
    expect([...result.pages.keys()].some(p => p.endsWith('/edit')), 'an edit page reached').toBe(true);
});

test('LINK-3 no placeholder links that go nowhere',
    { annotation: { type: 'defect', description: 'D24 footer and home-page links point to "#"' } },
    async ({ request }) => {
        await login(request, 'owner');
        const { placeholders } = await crawl(request);
        const unique = [...new Set(placeholders.map(p => `${p.href} on ${p.page.replace(/[0-9a-f]{24}/g, ':id')}`))];
        expect(unique, 'placeholder links').toEqual([]);
    });
