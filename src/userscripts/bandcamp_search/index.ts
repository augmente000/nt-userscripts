import { updateReleaseButtons } from './utils/buttons.ts';
import { getTrackerReleaseLinks, lookupBandcampRelease } from './utils/cms.ts';
import { getReleaseData } from './utils/release.ts';
import { insertButton } from './utils/ui.ts';

function init(): void {
    const release = getReleaseData();
    if (!release) {
        return;
    }
    const buttons = insertButton(release);
    if (!buttons) {
        return;
    }

    void lookupBandcampRelease()
        .then(links => updateReleaseButtons(buttons, getTrackerReleaseLinks(links)))
        .catch(error => console.warn('Bandcamp Search CMS lookup failed.', error));
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
