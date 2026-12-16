import { ApiAuthenticationError, lookupCmsRelease } from '~/shared/cms-releases';

import { cacheRelease, readReleaseCache } from './cache';
import { createIndicator, installStyles, showLookupStatus, showReleaseLink, showSearchButton } from './ui';

const TOKEN_KEY = 'cmsReleaseLinkerApiToken';

export interface ReleaseLookupTarget {
    url: string;
    mount: (indicator: HTMLElement) => void;
}

export function showReleaseLookups(targets: readonly ReleaseLookupTarget[]): void {
    if (targets.length === 0) {
        return;
    }

    installStyles();
    const lookups = targets.map(({ url, mount }) => {
        const indicator = createIndicator();
        mount(indicator);
        return { url, indicator };
    });
    let generation = 0;

    function editToken(): string {
        const token = window.prompt('Enter your CMS API token:')?.trim() ?? '';
        if (token) {
            GM_setValue(TOKEN_KEY, token);
        }
        return token;
    }

    async function update(token: string): Promise<void> {
        const activeGeneration = ++generation;
        const cache = readReleaseCache();
        const pending = lookups.filter(({ url, indicator }) => {
            const cached = cache[url];
            if (cached) {
                showReleaseLink(indicator, cached.id);
                return false;
            }
            showLookupStatus(indicator);
            return true;
        });

        if (!pending.length) {
            return;
        }

        const apiToken = token || editToken();
        let unavailable = apiToken ? '' : 'Set a CMS API token in the userscript menu to look up this release.';
        for (const { url, indicator } of pending) {
            if (unavailable) {
                showLookupStatus(indicator, unavailable);
                continue;
            }

            try {
                const release = await lookupCmsRelease(url, apiToken);
                if (activeGeneration !== generation) {
                    return;
                }
                if (release) {
                    cacheRelease(url, release.id);
                    showReleaseLink(indicator, release.id);
                } else {
                    showSearchButton(indicator);
                }
            } catch (error) {
                if (activeGeneration !== generation) {
                    return;
                }
                if (error instanceof ApiAuthenticationError) {
                    unavailable = 'The CMS API rejected the token. Use the userscript menu to update it.';
                }
                showLookupStatus(indicator, unavailable || 'CMS release lookup failed.');
            }
        }
    }

    GM_registerMenuCommand('Edit CMS API token', () => {
        const token = editToken();
        if (token) {
            void update(token);
        }
    });

    void update(GM_getValue(TOKEN_KEY, '').trim());
}
