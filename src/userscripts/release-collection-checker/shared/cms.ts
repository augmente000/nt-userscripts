import { lookupCmsRelease, type CmsRelease } from '~/shared/cms-releases';

const CMS_URL = 'https://cms.new-team.me/releases';
const API_TOKEN_STORAGE_KEY = 'releaseCollectionCheckerApiToken';

export class CmsClient {
    private setupDismissed = false;

    configureToken(): string | null {
        const hasSavedToken = Boolean(GM_getValue(API_TOKEN_STORAGE_KEY, '').trim());
        const promptMessage = hasSavedToken
            ? 'Enter a new CMS API token. Cancel to keep the saved token.'
            : 'Enter the CMS API token used to check your collection:';
        const enteredToken = window.prompt(promptMessage);
        if (enteredToken === null) {
            return null;
        }

        const token = enteredToken.trim();
        if (!token) {
            window.alert('An API token is required. The saved token was not changed.');
            return null;
        }

        GM_setValue(API_TOKEN_STORAGE_KEY, token);
        this.setupDismissed = false;
        return token;
    }

    async findRelease(externalUrl: string): Promise<CmsRelease | null> {
        const token = this.getToken();
        if (!token) {
            return null;
        }

        return lookupCmsRelease(externalUrl, token);
    }

    getEditUrl(release: CmsRelease): string {
        return `${CMS_URL}/${encodeURIComponent(release.id)}/edit`;
    }

    private getToken(): string | null {
        const storedToken = GM_getValue(API_TOKEN_STORAGE_KEY, '').trim();
        if (storedToken) {
            return storedToken;
        }

        if (this.setupDismissed) {
            return null;
        }

        const token = this.configureToken();
        this.setupDismissed = token === null;
        return token;
    }
}
