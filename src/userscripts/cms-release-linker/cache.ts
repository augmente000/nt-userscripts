const CACHE_KEY = 'cms-release-linker-v1';
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

interface CacheEntry {
    id: string;
    timestamp: number;
}

export function readReleaseCache(): Record<string, CacheEntry> {
    try {
        const stored = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as unknown;
        if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) {
            return {};
        }

        const cutoff = Date.now() - MAX_AGE_MS;
        return Object.fromEntries(
            Object.entries(stored as Record<string, Partial<CacheEntry> | null>).filter(
                (entry): entry is [string, CacheEntry] => {
                    const value = entry[1];
                    return (
                        typeof value?.id === 'string' &&
                        value.id.length > 0 &&
                        typeof value.timestamp === 'number' &&
                        value.timestamp > cutoff
                    );
                },
            ),
        );
    } catch {
        return {};
    }
}

export function cacheRelease(url: string, id: string): void {
    // Read the latest snapshot so lookups in another tab can also populate the cache.
    const cache = readReleaseCache();
    cache[url] = { id, timestamp: Date.now() };
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch {
        // Lookups and links still work when local storage is unavailable or full.
    }
}
