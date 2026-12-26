export interface Snapshot {
    url: string;
    downloadUrl: string;
}

export type LookupState = 'queued' | 'checking';
const PREFIX = 'radikal-wayback:v1:';
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export function recoverableImageUrl(value: string | null, base: string): string | null {
    if (!value) return null;
    try {
        const url = new URL(value, base);
        if (!['http:', 'https:'].includes(url.protocol)) return null;
        if (!/(^|\.)(?:radikal\.(?:ru|cc)|photobucket\.com)$/i.test(url.hostname)) return null;
        if (!/\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(url.pathname)) return null;
        url.hash = '';
        return url.href;
    } catch {
        return null;
    }
}

/** An unavailable or ambiguous probe is skipped unless it confirms a missing image. */
export async function isBrokenPhotobucketImage(url: URL): Promise<boolean> {
    const requestUrl = url.href.replace(/^http:/, 'https:');
    try {
        const response = await new Promise<GmRequestResponse>((resolve, reject) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: requestUrl,
                responseType: 'arraybuffer',
                anonymous: true,
                timeout: 15000,
                onload: resolve,
                onerror: reject,
                ontimeout: reject,
                onabort: reject,
            });
        });

        if (response.status === 404 || response.status === 410) return true;

        // The known “still moving in” PNG is served even when the response can be rendered as an image.
        const body = response.response;
        if (!(body instanceof ArrayBuffer) || body.byteLength !== 94178) return false;

        const digest = await crypto.subtle.digest('SHA-256', body);
        const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        return fingerprint === '9290e2e3f46994b9d80ba9da92b667842899cebe941ebba52de140cd3a699339';
    } catch {
        return false;
    }
}

export function parseSnapshot(text: string): Snapshot | null {
    const data = JSON.parse(text);
    const snapshots = data?.archived_snapshots;
    if (!snapshots || typeof snapshots !== 'object' || Array.isArray(snapshots)) {
        throw new Error('Invalid Wayback response');
    }
    if (Object.keys(snapshots).length === 0) return null;
    const closest = snapshots.closest;
    if (closest?.available !== true || String(closest.status) !== '200') {
        throw new Error('Wayback did not return a successful capture');
    }
    const url = new URL(closest.url);
    if (url.hostname !== 'web.archive.org' || !/^\/web\/\d{14}\//.test(url.pathname)) {
        throw new Error('Invalid archive URL');
    }
    url.protocol = 'https:';
    return { url: url.href, downloadUrl: url.href.replace(/(\/web\/\d{14})\//, '$1id_/') };
}

function imageType(buffer: ArrayBuffer): string | undefined {
    const bytes = new Uint8Array(buffer);
    const matches = (signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
    const header = String.fromCharCode(...bytes.subarray(0, 12));

    if (matches([0xff, 0xd8, 0xff])) return 'image/jpeg';
    if (matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
    if (header.startsWith('GIF87a') || header.startsWith('GIF89a')) return 'image/gif';
    if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') return 'image/webp';
    if (header.startsWith('BM') && bytes.length >= 14) return 'image/bmp';
    if (header.slice(4, 8) === 'ftyp') {
        if (header.slice(8, 12) === 'avif' || header.slice(8, 12) === 'avis') return 'image/avif';
        const end = Math.min(new DataView(buffer).getUint32(0), bytes.length);
        for (let offset = 16; offset + 4 <= end; offset += 4) {
            const brand = String.fromCharCode(...bytes.subarray(offset, offset + 4));
            if (brand === 'avif' || brand === 'avis') return 'image/avif';
        }
    }
    return undefined;
}

export async function downloadArchivedImage(snapshot: Snapshot, name: string): Promise<void> {
    const image = await new Promise<Blob>((resolve, reject) => {
        GM_xmlhttpRequest({
            method: 'GET',
            url: snapshot.downloadUrl,
            responseType: 'arraybuffer',
            timeout: 30000,
            onload: response => {
                if (response.status !== 200) {
                    reject(new Error(`Wayback returned HTTP ${response.status}. Try again later.`));
                    return;
                }
                const body = response.response;
                if (body instanceof ArrayBuffer) {
                    const type = imageType(body);
                    if (type) {
                        resolve(new Blob([body], { type }));
                        return;
                    }
                }
                reject(new Error('Wayback did not return an image. It may be temporarily offline. Try again later.'));
            },
            onerror: () => reject(new Error('Wayback network error. Try again later.')),
            ontimeout: () => reject(new Error('Wayback request timed out. Try again later.')),
            onabort: () => reject(new Error('Wayback request aborted. Try again.')),
        });
    });

    // Verify that the browser can decode the received bytes before offering them as an image.
    try {
        const bitmap = await createImageBitmap(image);
        bitmap.close();
    } catch {
        throw new Error('Wayback returned an invalid image. Try again later.');
    }

    // Download the local, validated bytes without asking the userscript manager to fetch a URL.
    const url = URL.createObjectURL(image);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.style.display = 'none';
    try {
        document.body.append(anchor);
        anchor.click();
    } finally {
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
}

function requestSnapshot(url: string): Promise<Snapshot | null> {
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: 'GET',
            url: `https://archive.org/wayback/available?url=${encodeURIComponent(url)}`,
            timeout: 30000,
            onload: response => {
                try {
                    if (response.status !== 200) throw new Error(`Wayback HTTP ${response.status}`);
                    resolve(parseSnapshot(String(response.responseText)));
                } catch (error) {
                    reject(error);
                }
            },
            onerror: () => reject(new Error('Wayback network error')),
            ontimeout: () => reject(new Error('Wayback request timed out')),
            onabort: () => reject(new Error('Wayback request aborted')),
        });
    });
}

export class WaybackQueue {
    private tail: Promise<unknown> = Promise.resolve();
    private readonly pending = new Map<string, Promise<Snapshot | null>>();

    lookup(url: string, state: (state: LookupState) => void = () => {}): Promise<Snapshot | null> {
        const existing = this.pending.get(url);
        if (existing) return existing;
        const cached = GM_getValue<string>(`${PREFIX}${url}`, '');
        if (cached) return Promise.resolve(JSON.parse(cached) as Snapshot | null);
        state('queued');
        const run = async () => {
            // Recheck inside the lock: another topic tab may have just cached this URL.
            const stored = GM_getValue<string>(`${PREFIX}${url}`, '');
            if (stored) return JSON.parse(stored) as Snapshot | null;
            const lastFinished = Number(GM_getValue(`${PREFIX}last-finished`, '0'));
            await sleep(Math.max(0, lastFinished + 1000 - Date.now()));
            state('checking');
            try {
                const result = await requestSnapshot(url);
                GM_setValue(`${PREFIX}${url}`, JSON.stringify(result));
                return result;
            } finally {
                GM_setValue(`${PREFIX}last-finished`, String(Date.now()));
            }
        };
        const task = this.tail.then(() =>
            // Web Locks also serialize lookups across tabs on the same forum origin.
            navigator.locks ? navigator.locks.request('nt-radikal-wayback', run) : run(),
        );
        this.pending.set(url, task);
        this.tail = task.catch(() => {});
        void task.finally(() => this.pending.delete(url)).catch(() => {});
        return task;
    }
}
