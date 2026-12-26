import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    downloadArchivedImage,
    isBrokenPhotobucketImage,
    parseSnapshot,
    recoverableImageUrl,
    WaybackQueue,
} from '../src/userscripts/new-team-radikal-wayback/wayback.ts';

const original = 'http://s020.radikal.ru/i723/1701/bd/760bbf5a3e8e.png';
const capture = JSON.stringify({
    archived_snapshots: {
        closest: {
            available: true,
            status: '200',
            url: `http://web.archive.org/web/20170102030405/${original}`,
        },
    },
});

test('only confirms Photobucket URLs with missing responses or the known placeholder', async t => {
    const url = new URL('http://i214.photobucket.com/image.jpg');
    let response = { status: 200, response: new ArrayBuffer(300) };
    t.mock.method(crypto.subtle, 'digest', async () => {
        const digest = Buffer.from('9290e2e3f46994b9d80ba9da92b667842899cebe941ebba52de140cd3a699339', 'hex');
        return Uint8Array.from(digest).buffer;
    });
    globalThis.GM_xmlhttpRequest = options => {
        assert.equal(options.url, 'https://i214.photobucket.com/image.jpg');
        assert.equal(options.anonymous, true);
        if (response) options.onload(response);
        else options.ontimeout();
    };

    assert.equal(await isBrokenPhotobucketImage(url), false);
    for (const status of [404, 410]) {
        response = { status };
        assert.equal(await isBrokenPhotobucketImage(url), true);
    }

    for (const status of [403, 200]) {
        response = { status, response: new ArrayBuffer(94178) };
        assert.equal(await isBrokenPhotobucketImage(url), true);
    }

    for (const status of [403, 429, 503]) {
        response = { status };
        assert.equal(await isBrokenPhotobucketImage(url), false);
    }

    response = null;
    assert.equal(await isBrokenPhotobucketImage(url), false);
});

test('accepts Radikal and Photobucket image URLs and rejects unrelated domains and viewer pages', () => {
    assert.equal(recoverableImageUrl(`${original}#fragment`, 'https://new-team.org'), original);
    assert.equal(recoverableImageUrl('//a.radikal.cc/image.jpg', 'https://new-team.org'), 'https://a.radikal.cc/image.jpg');
    const photobucket = 'https://i214.photobucket.com/albums/cc16/hexonut/covers/clockdva/theact.jpg';
    assert.equal(recoverableImageUrl(photobucket, 'https://new-team.org'), photobucket);
    for (const value of ['https://photobucket.com.evil.org/a.jpg', 'https://radikal.ru.evil.org/a.jpg', 'https://radikal.ru/view.aspx', 'javascript:a.png']) {
        assert.equal(recoverableImageUrl(value, 'https://new-team.org'), null);
    }
});

test('distinguishes an empty archive result from failures and constructs raw downloads', () => {
    assert.equal(parseSnapshot('{"archived_snapshots":{}}'), null);
    assert.equal(parseSnapshot(capture).downloadUrl, `https://web.archive.org/web/20170102030405id_/${original}`);
    for (const body of [
        '{}',
        'not json',
        '{"archived_snapshots":{"closest":{"status":"503"}}}',
        capture.replace('web.archive.org', 'evil.org'),
    ]) {
        assert.throws(() => parseSnapshot(body));
    }
});

test('saves only decoded local image bytes and rejects archive error pages even with HTTP 200', async t => {
    const snapshot = parseSnapshot(capture);
    const maintenance = new TextEncoder().encode('<html><title>Internet Archive: Temporarily Offline</title></html>');
    const notFound = new TextEncoder().encode('<html>\r\n<head><title>404 Not Found</title></head>\r\n</html>');
    const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
        'base64',
    );
    const image = Uint8Array.from(png);
    const requests = [];
    const downloads = [];
    const decoded = [];
    const cleanup = [];
    let response = { status: 200, response: maintenance.buffer, responseHeaders: 'Content-Type: image/png' };
    globalThis.GM_xmlhttpRequest = options => {
        requests.push(options);
        options.onload(response);
    };
    globalThis.GM_download = () => assert.fail('The userscript manager must never download a remote URL');
    globalThis.createImageBitmap = async blob => {
        decoded.push(blob);
        if (blob.size !== image.byteLength) throw new Error('Invalid image');
        return { close() {} };
    };
    globalThis.document = {
        createElement(tag) {
            assert.equal(tag, 'a');
            return {
                style: {},
                click() {
                    downloads.push({ href: this.href, name: this.download });
                },
                remove() {},
            };
        },
        body: { append() {} },
    };
    t.mock.method(globalThis, 'setTimeout', callback => cleanup.push(callback));

    await assert.rejects(downloadArchivedImage(snapshot, 'image.png'), /did not return an image/);
    response = { ...response, response: notFound.buffer };
    await assert.rejects(downloadArchivedImage(snapshot, 'image.png'), /did not return an image/);
    response = { ...response, status: 404 };
    await assert.rejects(downloadArchivedImage(snapshot, 'image.png'), /HTTP 404/);
    response = { ...response, status: 503 };
    await assert.rejects(downloadArchivedImage(snapshot, 'image.png'), /HTTP 503/);
    assert.equal(decoded.length, 0);
    response = { status: 200, response: image.slice(0, 8).buffer };
    await assert.rejects(downloadArchivedImage(snapshot, 'image.png'), /invalid image/);
    assert.equal(downloads.length, 0);

    response = { status: 200, response: image.buffer, responseHeaders: 'Content-Type: application/octet-stream' };
    await downloadArchivedImage(snapshot, 'image.png');
    assert.equal(requests.length, 6);
    assert.ok(
        requests.every(request => request.url === snapshot.downloadUrl && request.responseType === 'arraybuffer'),
    );
    assert.equal(downloads.length, 1);
    assert.equal(downloads[0].name, 'image.png');
    assert.match(downloads[0].href, /^blob:/);
    const saved = await fetch(downloads[0].href);
    assert.equal(saved.headers.get('content-type'), 'image/png');
    assert.deepEqual(new Uint8Array(await saved.arrayBuffer()), image);
    assert.equal(decoded.length, 2);
    assert.equal(cleanup.length, 1);
    cleanup[0]();
});

test('deduplicates in-flight requests, persists hits and misses, spaces requests, and retries errors', async t => {
    const storage = new Map();
    globalThis.GM_getValue = (key, fallback) => storage.get(key) ?? fallback;
    globalThis.GM_setValue = (key, value) => storage.set(key, value);
    let now = 10000;
    const starts = [];
    t.mock.method(Date, 'now', () => now);
    t.mock.method(globalThis, 'setTimeout', callback => {
        now += 1000;
        queueMicrotask(callback);
    });
    const bodies = [capture, '{"archived_snapshots":{}}', null, '{"archived_snapshots":{}}'];
    globalThis.GM_xmlhttpRequest = options => {
        starts.push(now);
        const body = bodies.shift();
        queueMicrotask(() =>
            body === null ? options.onerror({}) : options.onload({ status: 200, responseText: body }),
        );
        return { abort() {} };
    };
    const queue = new WaybackQueue();
    const hit = queue.lookup(original);
    assert.equal(queue.lookup(original), hit);
    const miss = queue.lookup(`${original}?missing`);
    assert.ok(await hit);
    assert.equal(await miss, null);
    assert.ok(await new WaybackQueue().lookup(original));
    assert.equal(await new WaybackQueue().lookup(`${original}?missing`), null);
    assert.equal(starts.length, 2);
    await assert.rejects(queue.lookup(`${original}?error`), /network/);
    assert.equal(await queue.lookup(`${original}?error`), null);
    assert.equal(starts.length, 4);
    assert.ok(starts.every((start, index) => !index || start - starts[index - 1] >= 1000));
});
