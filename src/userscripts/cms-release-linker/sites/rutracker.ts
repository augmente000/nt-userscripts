import { showReleaseLookups } from '../release-lookups';
import { findTopic } from './topic';

export function runRuTracker(): void {
    const topic = findTopic('h1.maintitle a#topic-title');
    if (!topic) {
        return;
    }

    showReleaseLookups([
        {
            url: `https://rutracker.org/forum/viewtopic.php?t=${topic.id}`,
            mount: indicator => topic.title.after(indicator),
        },
    ]);
}
