import { TRACKERS } from './trackers.ts';

const API_URL = 'https://api.new-team.me/api/v1/bandcamp/release-links';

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
                    if (links === null || (Array.isArray(links) && links.every(link => typeof link === 'string'))) {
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
    const urls = new Set([cleanReleaseUrl(page)]);
    if (
        canonicalUrl &&
        ['https:', 'http:'].includes(canonicalUrl.protocol) &&
        /^\/(album|track)\/[^/]+/u.test(canonicalUrl.pathname) &&
        canonicalUrl.pathname.split('/')[1] === page.pathname.split('/')[1]
    ) {
        urls.add(cleanReleaseUrl(canonicalUrl));
    }

    for (const url of urls) {
        const links = await requestReleaseLinks(url);
        if (links) {
            return links;
        }
    }

    return [];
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
