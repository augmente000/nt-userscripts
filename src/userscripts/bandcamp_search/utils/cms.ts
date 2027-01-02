import { TRACKERS } from './trackers.ts';

const API_URL = 'https://api.new-team.me/api/v1/bandcamp/release-links';
const CACHE_PREFIX = 'bandcamp-search:cms-links:v1:';
const LINKS_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const EMPTY_CACHE_TTL_MS = 5 * 60 * 1000;

function isLinkList(value: unknown): value is string[] {
    return Array.isArray(value) && value.every(link => typeof link === 'string');
}

function readCachedLinks(key: string, storageName: 'localStorage' | 'sessionStorage'): string[] | undefined {
    try {
        const raw = window[storageName].getItem(key);
        if (raw === null) {
            return undefined;
        }

        const cached: unknown = JSON.parse(raw);
        if (
            typeof cached === 'object' &&
            cached !== null &&
            'expiresAt' in cached &&
            typeof cached.expiresAt === 'number' &&
            cached.expiresAt > Date.now() &&
            'links' in cached &&
            isLinkList(cached.links)
        ) {
            return cached.links;
        }
    } catch {
        // A storage error or invalid entry can fall back to a live lookup.
    }
    return undefined;
}

function cacheLinks(key: string, links: string[]): string[] {
    const ttl = links.length ? LINKS_CACHE_TTL_MS : EMPTY_CACHE_TTL_MS;
    try {
        const storage = links.length ? window.localStorage : window.sessionStorage;
        storage.setItem(key, JSON.stringify({ links, expiresAt: Date.now() + ttl }));
    } catch {
        // The current page can use the result even when storage is unavailable.
    }
    return links;
}

function requestReleaseLinks(externalUrl: string): Promise<string[] | null> {
    const url = new URL(API_URL);
    url.searchParams.set('externalUrl', externalUrl);

    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: 'GET',
            url: url.href,
            anonymous: true,
            headers: { Accept: 'application/json' },
            timeout: 15_000,
            onload: response => {
                if (response.status < 200 || response.status >= 300) {
                    reject(new Error(`CMS API request failed with HTTP ${response.status}.`));
                    return;
                }

                try {
                    const responseText = typeof response.responseText === 'string' ? response.responseText : '';
                    const payload: unknown = JSON.parse(responseText);
                    if (typeof payload !== 'object' || payload === null || !('data' in payload)) {
                        throw new Error('The CMS API returned an unexpected response.');
                    }

                    const links = payload.data;
                    if (links === null || isLinkList(links)) {
                        resolve(links);
                    } else {
                        reject(new Error('The CMS API returned invalid release links.'));
                    }
                } catch (error) {
                    reject(error);
                }
            },
            onerror: () => reject(new Error('The CMS API request failed.')),
            onabort: () => reject(new Error('The CMS API request was aborted.')),
            ontimeout: () => reject(new Error('The CMS API request timed out.')),
        });
    });
}

function cleanReleaseUrl(url: URL): string {
    url.search = '';
    url.hash = '';
    return url.href;
}

export async function lookupBandcampRelease(): Promise<string[]> {
    const page = new URL(window.location.href);
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
    const canonicalUrl = canonical ? URL.parse(canonical) : null;
    const pageUrl = cleanReleaseUrl(page);
    const urls = new Set([pageUrl]);
    if (
        canonicalUrl &&
        ['https:', 'http:'].includes(canonicalUrl.protocol) &&
        /^\/(album|track)\/[^/]+/u.test(canonicalUrl.pathname) &&
        canonicalUrl.pathname.split('/')[1] === page.pathname.split('/')[1]
    ) {
        urls.add(cleanReleaseUrl(canonicalUrl));
    }

    const cacheKey = CACHE_PREFIX + pageUrl;
    const cached = readCachedLinks(cacheKey, 'localStorage') ?? readCachedLinks(cacheKey, 'sessionStorage');
    if (cached) {
        return cached;
    }

    for (const url of urls) {
        const links = await requestReleaseLinks(url);
        if (links) {
            return cacheLinks(cacheKey, links);
        }
    }

    return cacheLinks(cacheKey, []);
}

export function getTrackerReleaseLinks(externalLinks: readonly string[]): ReadonlyMap<string, string> {
    const links = new Map<string, string>();
    for (const link of externalLinks) {
        const url = URL.parse(link);
        if (!url || !['https:', 'http:'].includes(url.protocol)) {
            continue;
        }

        const host = url.hostname.replace(/^www\./u, '');
        const tracker = TRACKERS.find(({ releaseHosts }) => releaseHosts?.includes(host));
        if (tracker && !links.has(tracker.id)) {
            links.set(tracker.id, url.href);
        }
    }
    return links;
}
