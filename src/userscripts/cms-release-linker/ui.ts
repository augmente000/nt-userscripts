export const INDICATOR_CLASS = 'cms-release-linker-indicator';

const CMS_RELEASE_URL = 'https://cms.new-team.me/releases';
const CMS_LOGO_URL = 'https://raw.githubusercontent.com/augmente000/nt-userscripts/master/src/assets/cms-logo.svg';

export function createIndicator(): HTMLSpanElement {
    const indicator = document.createElement('span');
    indicator.className = INDICATOR_CLASS;
    return indicator;
}

function resetIndicator(indicator: HTMLElement): void {
    indicator.replaceChildren();
    indicator.removeAttribute('data-status');
    indicator.removeAttribute('role');
    indicator.removeAttribute('aria-label');
    indicator.removeAttribute('title');
}

export function showLookupStatus(indicator: HTMLElement, error?: string): void {
    resetIndicator(indicator);
    const message = error ?? 'Looking up this release in the CMS';
    indicator.dataset['status'] = error ? 'error' : 'loading';
    indicator.setAttribute('role', error ? 'img' : 'status');
    indicator.setAttribute('aria-label', message);
    indicator.title = message;
}

export function showSearchButton(indicator: HTMLElement): void {
    resetIndicator(indicator);
    const button = document.createElement('button');
    button.type = 'button';
    button.title = 'Search for this release in the CMS';
    button.setAttribute('aria-label', button.title);

    const mark = document.createElement('small');
    mark.textContent = 'R';
    button.append(mark, '?');
    indicator.append(button);
}

export function showReleaseLink(indicator: HTMLElement, id: string): void {
    resetIndicator(indicator);
    const link = document.createElement('a');
    link.href = `${CMS_RELEASE_URL}/${encodeURIComponent(id)}`;
    link.title = 'See this release in the CMS';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';

    const image = document.createElement('img');
    image.src = CMS_LOGO_URL;
    image.alt = link.title;
    image.width = 16;
    image.height = 16;
    link.append(image);
    indicator.append(link);
}

export function installStyles(): void {
    const style = document.createElement('style');
    style.textContent = `
        .${INDICATOR_CLASS} {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 16px;
            height: 16px;
            margin-inline: 3px;
            vertical-align: middle;
            font: normal 11px/16px Arial, sans-serif;
        }
        .${INDICATOR_CLASS} > a,
        .${INDICATOR_CLASS} img {
            display: block;
            width: 16px;
            height: 16px;
        }
        .${INDICATOR_CLASS} > button {
            all: unset;
            width: 100%;
            height: 100%;
            background-color: #fff7be;
            color: #888;
            text-align: center;
            cursor: pointer;
            user-select: none;
        }
        .${INDICATOR_CLASS} > button:hover {
            color: darkblue;
        }
        .${INDICATOR_CLASS} > button:focus-visible {
            outline: 1px solid currentColor;
        }
        .${INDICATOR_CLASS} small {
            font-size: 8px;
        }
        .${INDICATOR_CLASS}[data-status] {
            background-color: #fff7be;
        }
        .${INDICATOR_CLASS}[data-status="loading"]::before {
            content: '';
            width: 11px;
            height: 11px;
            box-sizing: border-box;
            border: 2px solid #d7ca75;
            border-top-color: #ba478f;
            border-radius: 50%;
            animation: cms-release-linker-spin 1.2s linear infinite;
        }
        .${INDICATOR_CLASS}[data-status="error"]::before {
            content: '⚠';
            color: #c62828;
            font-size: 13px;
        }
        @keyframes cms-release-linker-spin {
            to { transform: rotate(360deg); }
        }
    `;
    document.head.append(style);
}
