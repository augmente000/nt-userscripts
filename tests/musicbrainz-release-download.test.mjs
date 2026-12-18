import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';

const script = stripTypeScriptTypes(
    readFileSync(new URL('../src/userscripts/musicbrainz-release-download/index.ts', import.meta.url), 'utf8'),
);

function downloadUrl(value, query = null) {
    const context = vm.createContext({ URL, location: { pathname: '/' } });
    vm.runInContext(script, context);
    context.album = new URL(value);
    context.query = query;
    return vm.runInContext('getDownloadUrl(album, query)', context);
}

test('creates direct Qobuz album links from player and store URLs', () => {
    for (const value of [
        'https://open.qobuz.com/album/rnelwg6afivbz',
        'https://play.qobuz.com/album/rnelwg6afivbz',
        'https://www.qobuz.com/gb-en/album/graceful-voyager/rnelwg6afivbz/',
    ]) {
        assert.equal(downloadUrl(value), 'https://flacdownloader.com/en/album?id=rnelwg6afivbz');
    }
});

test('keeps the existing Deezer destination', () => {
    const value = 'https://www.deezer.com/album/123';
    assert.equal(downloadUrl(value), `https://flacdownloader.com/?url=${encodeURIComponent(value)}`);
});

test('searches Tidal using artist and release title instead of the album URL', () => {
    const query = 'Dotlights Embargo (Winter Silhouette rework)';
    for (const host of ['tidal.com', 'www.tidal.com', 'listen.tidal.com', 'store.tidal.com']) {
        assert.equal(
            downloadUrl(`https://${host}/browse/album/123`, query),
            `https://flacdownloader.com/en/tidal/?q=${encodeURIComponent(query)}`,
        );
    }
    assert.equal(downloadUrl('https://tidal.com/browse/album/123'), null);
    assert.equal(downloadUrl('https://tidal.com/browse/track/123', query), null);
});

test('reads the release title link and artist credit without header comments or action text', () => {
    const header = {
        querySelector: selector =>
            ({
                'h1 a[href^="/release/"]': { textContent: ' Slow Lid Close ' },
                h1: { textContent: 'Slow Lid Close (Expanded & Remastered) Search Copy' },
                '.subheader > bdi': { textContent: ' Milieu ' },
                '.subheader': { textContent: '~ Release by Milieu (see all versions of this release)' },
            })[selector] ?? null,
    };
    const context = vm.createContext({
        URL,
        location: { pathname: '/' },
        document: { querySelector: selector => (selector === '.releaseheader' ? header : null) },
    });
    vm.runInContext(script, context);
    const query = vm.runInContext('getReleaseSearchQuery()', context);
    assert.equal(query, 'Milieu Slow Lid Close');
    assert.equal(
        downloadUrl('https://tidal.com/album/123', query),
        'https://flacdownloader.com/en/tidal/?q=Milieu%20Slow%20Lid%20Close',
    );
    context.document.querySelector = () => null;
    assert.equal(vm.runInContext('getReleaseSearchQuery()', context), null);
});

test('creates the Tidal button when the release title is wrapped in span.mp', () => {
    const buttons = [];
    const link = {
        href: 'https://tidal.com/album/576378936', // Browser resolves //tidal.com against the HTTPS page.
        textContent: 'Stream at Tidal',
        after: button => buttons.push(button),
    };
    const header = {
        querySelector: selector => {
            if (selector === 'h1 > a') return null;
            if (selector === 'h1 a[href^="/release/"]') return { textContent: 'Monsoon Coast' };
            if (selector === '.subheader > bdi') return { textContent: 'Innervisions' };
            return null;
        },
    };
    const context = vm.createContext({
        URL,
        location: { pathname: '/release/66eb51fb-67b8-4eac-98db-a164e08de2b3' },
        document: {
            querySelector: selector => (selector === '.releaseheader' ? header : null),
            querySelectorAll: () => [link],
            createElement: () => ({ setAttribute() {} }),
            head: { append() {} },
        },
    });
    vm.runInContext(script, context);
    assert.equal(buttons.length, 1);
    assert.equal(buttons[0].href, 'https://flacdownloader.com/en/tidal/?q=Innervisions%20Monsoon%20Coast');
    assert.equal(buttons[0].title, 'Search Tidal for Innervisions Monsoon Coast');
});

test('ignores unsupported links', () => {
    for (const value of [
        'javascript:alert(1)',
        'https://open.qobuz.com.evil.org/album/rnelwg6afivbz',
        'https://open.qobuz.com/track/445827178',
    ]) {
        assert.equal(downloadUrl(value), null);
    }
});

const deezerAlbum = {
    artist: 'The American Dollar',
    cover: 'https://cdn-images.dzcdn.net/cover.jpg',
    link: 'https://www.deezer.com/us/album/1059798862?utm_source=user_sharing',
    title: 'Graceful Voyager (Teemu Nätynki Rework)',
    type: 'album',
};

async function handoff(incoming, { path = '/', response = deezerAlbum, ok = true, failure } = {}) {
    const events = [];
    const notices = [];
    const context = vm.createContext({
        URL,
        URLSearchParams,
        location: {
            pathname: '/',
            search: '',
            replace: url => events.push(['redirect', url]),
        },
        document: {
            createElement: () => ({ style: {}, setAttribute() {} }),
            body: { append: element => notices.push(element) },
        },
        fetch: async url => {
            events.push(['fetch', url]);
            if (failure === 'network') throw new Error('Offline');
            return { ok, json: async () => response };
        },
        localStorage: {
            setItem: (key, value) => {
                if (failure === 'storage') throw new Error('Storage unavailable');
                events.push(['store', key, JSON.parse(value)]);
            },
        },
        console: { error() {} },
    });
    vm.runInContext(script, context);
    context.location.pathname = path;
    context.location.search = incoming === undefined ? '' : `?url=${encodeURIComponent(incoming)}`;
    await vm.runInContext('handleDeezerLink()', context);
    return { events, notices };
}

test('resolves Deezer album and share links, stores metadata, then opens the native download page', async () => {
    for (const incoming of [deezerAlbum.link, 'https://link.deezer.com/s/35gWJbWrcj6vn1RUfu8CO']) {
        assert.equal(downloadUrl(incoming), `https://flacdownloader.com/?url=${encodeURIComponent(incoming)}`);
        const { events } = await handoff(incoming);
        assert.deepEqual(events, [
            ['fetch', `/resolve?url=${encodeURIComponent(incoming)}`],
            ['store', 'dl_track', { track: deezerAlbum, source: 'deezer', lang: 'en' }],
            ['redirect', '/en/download'],
        ]);
    }
    const { events } = await handoff(deezerAlbum.link, { path: '/fr' });
    assert.equal(events[1][2].lang, 'fr');
    assert.deepEqual(events[2], ['redirect', '/fr/download']);
});

test('ignores unrelated visits and avoids running on the download page', async () => {
    for (const incoming of [
        undefined,
        'not a URL',
        'https://tidal.com/album/123',
        'https://deezer.com.evil.org/album/123',
    ]) {
        assert.deepEqual((await handoff(incoming)).events, []);
    }
    assert.deepEqual((await handoff(deezerAlbum.link, { path: '/en/download' })).events, []);
});

test('keeps failures on the page with a visible message instead of opening stale metadata', async () => {
    for (const options of [
        { ok: false },
        { response: { error: 'invalid' } },
        { response: { ...deezerAlbum, type: 'track' } },
        { response: { ...deezerAlbum, link: 'https://example.com/album/123' } },
        { failure: 'network' },
        { failure: 'storage' },
    ]) {
        const { events, notices } = await handoff(deezerAlbum.link, options);
        assert.equal(events.length, 1);
        assert.match(notices[0].textContent, /Could not open the Deezer album/);
    }
});
