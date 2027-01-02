import { GROUPS, TRACKERS } from './trackers.ts';
import type { Release, SearchGroup, Tracker } from './types.ts';

interface ButtonColors {
    color: string;
    hoverColor: string;
    borderColor?: string;
    boxShadow?: string;
    textColor?: string;
}

const OPEN_BUTTON_COLORS: ButtonColors = {
    color: '#a4ce63',
    hoverColor: '#92bf50',
    borderColor: '#527828',
    boxShadow: '0 2px 6px rgba(100, 146, 40, 0.35)',
    textColor: '#23340f',
};

function applyButtonStyle(
    element: HTMLElement,
    { color, hoverColor, borderColor, boxShadow, textColor }: ButtonColors,
): void {
    Object.assign(element.style, {
        display: 'inline-block',
        marginRight: '6px',
        padding: '3px 8px',
        border: `1px solid ${borderColor ?? color}`,
        borderRadius: '3px',
        background: color,
        boxShadow: boxShadow ?? '',
        color: textColor ?? '#fff',
        fontSize: '11px',
        fontWeight: 'bold',
        textDecoration: 'none',
        lineHeight: 'normal',
        fontFamily: 'inherit',
        cursor: 'pointer',
        transition: 'background 0.15s ease, border-color 0.15s ease',
    });
    element.addEventListener('mouseenter', () => {
        element.style.background = hoverColor;
        element.style.borderColor = borderColor ?? hoverColor;
    });
    element.addEventListener('mouseleave', () => {
        element.style.background = color;
        element.style.borderColor = borderColor ?? color;
    });
}

function setButtonContent(element: HTMLElement, tracker: Tracker, text = tracker.label): void {
    if (tracker.icon) {
        const img = document.createElement('img');
        img.src = tracker.icon;
        img.alt = '';
        Object.assign(img.style, {
            width: '14px',
            height: '14px',
            marginRight: '5px',
            verticalAlign: 'middle',
        });
        element.appendChild(img);
    }
    const label = document.createElement('span');
    label.textContent = text;
    label.style.verticalAlign = 'middle';
    element.appendChild(label);
}

function buildLink(
    tracker: Tracker,
    idSuffix: string,
    href: string,
    title: string,
    opensRelease = false,
): HTMLAnchorElement {
    const link = document.createElement('a');
    link.id = `${tracker.id}_${idSuffix}`;
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = title;
    if (opensRelease) {
        link.setAttribute('aria-label', `Open release on ${tracker.name}`);
    }
    applyButtonStyle(link, opensRelease ? OPEN_BUTTON_COLORS : tracker);
    setButtonContent(link, tracker, opensRelease ? 'Open' : tracker.label);
    return link;
}

function buildButton(tracker: Tracker, query: string, idSuffix: string): HTMLElement {
    const titleText = `Search "${query}" on ${tracker.name} (opens in a new tab)`;

    if (tracker.method === 'post') {
        const form = document.createElement('form');
        form.id = `${tracker.id}_${idSuffix}`;
        form.method = 'post';
        form.action = tracker.action;
        form.target = '_blank';
        form.style.display = 'inline-block';
        form.style.margin = '0';
        if (tracker.acceptCharset) {
            form.acceptCharset = tracker.acceptCharset;
        }

        const fields = tracker.fields(query);
        for (const [fieldName, fieldValue] of Object.entries(fields)) {
            const input = document.createElement('input');
            input.type = 'hidden';
            input.name = fieldName;
            input.value = fieldValue;
            form.appendChild(input);
        }

        const button = document.createElement('button');
        button.type = 'submit';
        button.title = titleText;
        applyButtonStyle(button, tracker);
        setButtonContent(button, tracker);
        form.appendChild(button);
        return form;
    }

    return buildLink(tracker, idSuffix, tracker.buildUrl(query, idSuffix), titleText);
}

export function updateReleaseButtons(container: HTMLElement, links: ReadonlyMap<string, string>): void {
    for (const tracker of TRACKERS) {
        const href = links.get(tracker.id);
        if (!href) {
            continue;
        }

        const button = container.querySelector(`#${tracker.id}_release`);
        button?.replaceWith(
            buildLink(tracker, 'release', href, `Open release on ${tracker.name} (opens in a new tab)`, true),
        );
    }
}

function buildGroup(group: SearchGroup, release: Release): HTMLDivElement {
    const container = document.createElement('div');
    Object.assign(container.style, {
        border: '1px solid rgba(0, 0, 0, 0.15)',
        borderRadius: '4px',
        padding: '6px 8px',
    });

    const caption = document.createElement('div');
    caption.textContent = group.caption;
    Object.assign(caption.style, {
        fontSize: '10px',
        fontWeight: 'bold',
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
        opacity: '0.6',
        marginBottom: '5px',
    });
    container.appendChild(caption);

    const query = group.buildQuery(release);
    for (const tracker of TRACKERS) {
        container.appendChild(buildButton(tracker, query, group.idSuffix));
    }
    return container;
}

export function buildSearchGroups(release: Release): HTMLDivElement {
    const groupsRow = document.createElement('div');
    Object.assign(groupsRow.style, {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '6px',
        alignItems: 'flex-start',
    });
    for (const group of GROUPS) {
        groupsRow.appendChild(buildGroup(group, release));
    }
    return groupsRow;
}
