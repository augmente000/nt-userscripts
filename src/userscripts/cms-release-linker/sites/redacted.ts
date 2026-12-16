import { showTorrentLookups } from './gazelle';

export function runRedacted(): void {
    showTorrentLookups('td .torrent_action_buttons');
}
