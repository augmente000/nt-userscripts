import { showTorrentLookups } from './gazelle';

export function runOrpheus(): void {
    showTorrentLookups('td.td_info .torrent_links_block');
}
