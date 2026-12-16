import { showReleaseLookups, type ReleaseLookupTarget } from '../release-lookups';

export function showTorrentLookups(actionSelector: string): void {
    const targets: ReleaseLookupTarget[] = [];
    const rows = document.querySelectorAll<HTMLTableRowElement>('#torrent_details tr.torrent_row');
    for (const row of rows) {
        const actions = row.querySelector(actionSelector);
        const permalink = Array.from(actions?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? []).find(
            link => link.textContent.trim() === 'PL',
        );
        if (!actions || !permalink) {
            continue;
        }

        const torrentId = new URL(permalink.href).searchParams.get('torrentid');
        if (torrentId && /^[1-9]\d*$/.test(torrentId)) {
            targets.push({
                url: `${window.location.origin}/torrents.php?torrentid=${torrentId}`,
                mount: indicator => actions.before(indicator),
            });
        }
    }

    showReleaseLookups(targets);
}
