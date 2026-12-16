import { showReleaseLookups } from '../release-lookups';
import { INDICATOR_CLASS } from '../ui';
import { findTopic } from './topic';

const TITLE_SELECTOR = 'a#title.tt-text';

export function runNewTeam(): void {
    const topic = findTopic(`h1.maintitle ${TITLE_SELECTOR}`);
    const heading = topic?.title.parentElement;
    if (!topic || !heading) {
        return;
    }

    showReleaseLookups([
        {
            url: `https://new-team.org/viewtopic.php?t=${topic.id}`,
            mount(indicator) {
                topic.title.after(indicator);

                // The title editor saves and restores the contents of the heading as HTML.
                new MutationObserver(() => {
                    const title = heading.querySelector(TITLE_SELECTOR);
                    if (title && title.nextElementSibling !== indicator) {
                        heading.querySelector(`.${INDICATOR_CLASS}`)?.remove();
                        title.after(indicator);
                    }
                }).observe(heading, { childList: true });
            },
        },
    ]);
}
