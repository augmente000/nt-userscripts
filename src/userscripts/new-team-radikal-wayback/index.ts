import {
    downloadArchivedImage,
    isBrokenPhotobucketImage,
    recoverableImageUrl,
    WaybackQueue,
    type LookupState,
    type Snapshot,
} from './wayback.ts';

if (window.top === window.self) start();

type ImageState = LookupState | 'found' | 'missing' | 'error' | 'downloading' | 'download-error';

interface ImageRow {
    element: HTMLDivElement;
    icon: HTMLSpanElement;
    thumbnail: HTMLImageElement;
    status: HTMLDivElement;
    link: HTMLAnchorElement;
    action: HTMLButtonElement;
    label: HTMLSpanElement;
}

interface ImageRecord {
    images: Set<HTMLImageElement>;
    state: ImageState;
    snapshot?: Snapshot;
    error?: string;
    row: ImageRow;
}

function start(): void {
    const queue = new WaybackQueue();
    const records = new Map<string, ImageRecord>();
    const photobucketChecks = new Map<string, boolean>();
    let photobucketQueue = Promise.resolve();
    const controls = new Map<
        HTMLImageElement,
        { badge: HTMLButtonElement; wrapper: HTMLSpanElement; urlField: HTMLInputElement }
    >();
    const imageUrls = new WeakMap<HTMLImageElement, string>();
    const style = document.createElement('style');
    style.textContent = `
        img.nt-wb-image { min-width:24px; min-height:24px; }
        .nt-wb-image-wrap { display:inline-flex; flex-direction:column; max-width:100%; vertical-align:top; }
        .nt-wb-image-wrap :is(a, var.postImg, img.nt-wb-image) { float:none !important; }
        .nt-wb-image-wrap:has(var.postImgAligned.img-right) { float:right !important; clear:right; }
        .nt-wb-image-wrap:has(var.postImgAligned.img-left) { float:left !important; clear:left; }
        .nt-wb-image-wrap input.nt-wb-url { display:block; box-sizing:border-box; width:0; min-width:100%;
            margin:4px 0 6px; padding:4px 8px; appearance:none; border:1px solid #ced4da;
            border-radius:4px; background:#f8f9fa; color:#212529; font:12px/1.5 monospace;
            text-align:left; box-shadow:inset 0 1px 2px #0001; cursor:text; }
        .nt-wb-image-wrap input.nt-wb-url:focus { outline:0; border-color:#86b7fe;
            box-shadow:0 0 0 3px #0d6efd40; }
        input.nt-wb-url[hidden] { display:none !important; }
        button.nt-wb-badge { position:absolute; z-index:10000; box-sizing:border-box;
            width:22px; height:22px; padding:0; margin:0; appearance:none;
            border:2px solid white; border-radius:50%; background:#6d28d9; color:white;
            display:grid; place-items:center; font:bold 17px/1 sans-serif; cursor:pointer;
            text-shadow:none; opacity:1; box-shadow:0 0 0 1px #0008, 0 2px 6px #0009; }
        button.nt-wb-badge:disabled { cursor:default; opacity:1; color:white; }
        button.nt-wb-badge[data-state="queued"] { background:#7c3aed; }
        button.nt-wb-badge[data-state="checking"] { background:#0369a1; box-shadow:0 0 0 1px #0008, 0 0 8px #38bdf8; }
        button.nt-wb-badge:is([data-state="found"], [data-state="downloading"]) { background:#15803d; box-shadow:0 0 0 1px #0008, 0 0 8px #4ade80; }
        button.nt-wb-badge[data-state="missing"] { background:#be123c; }
        button.nt-wb-badge:is([data-state="error"], [data-state="download-error"]) { background:#fbbf24; color:#422006; }
        button.nt-wb-badge:enabled:hover { filter:brightness(1.2); }
        button.nt-wb-badge:focus-visible { outline:2px solid #38bdf8; outline-offset:2px; }
        button.nt-wb-badge:is([data-state="checking"], [data-state="downloading"])::before,
        .nt-wb-row[data-state="checking"] .nt-wb-status-icon::before,
        .nt-wb-row[data-state="downloading"] .nt-wb-action::before { content:''; width:10px; height:10px; box-sizing:content-box;
            border:2px solid #7dd3fc; border-top-color:white; border-radius:50%; animation:nt-wb-spin .8s linear infinite; }
        button.nt-wb-badge[data-state="downloading"]::before, .nt-wb-row[data-state="downloading"] .nt-wb-action::before {
            border-color:#86efac; border-top-color:white; }
        button.nt-wb-badge[data-state="downloading"] { cursor:wait; }
        @keyframes nt-wb-spin { to { transform:rotate(360deg); } }
        .nt-wb-panel { position:fixed; right:16px; bottom:16px; z-index:10001;
            box-sizing:border-box; width:min(340px, calc(100vw - 32px)); max-height:50vh;
            display:flex; flex-direction:column; background:#17212ef5; color:white; border:1px solid #71869b;
            border-radius:8px; box-shadow:0 2px 10px #0006; font:13px/1.4 sans-serif; overflow:hidden; }
        .nt-wb-panel [hidden], .nt-wb-panel[hidden] { display:none !important; }
        .nt-wb-panel button { appearance:none; margin:0; background:#33475b; background-image:none;
            color:#fff; border:1px solid #71869b; border-radius:4px; font:inherit; line-height:1.4;
            text-shadow:none; box-shadow:none; opacity:1; cursor:pointer; }
        .nt-wb-panel button:enabled:hover { background:#47627d; color:#fff; }
        .nt-wb-panel button:focus-visible, .nt-wb-panel a:focus-visible { outline:2px solid #9bd5ff; outline-offset:2px; }
        .nt-wb-panel .nt-wb-header { display:flex; align-items:center; justify-content:space-between;
            box-sizing:border-box; flex-shrink:0; width:100%; padding:8px 10px; text-align:left; font-weight:bold;
            border:0; border-radius:0; background:#263647; }
        .nt-wb-header::after { content:'▾'; color:#b8c5d3; }
        .nt-wb-header[aria-expanded="false"]::after { content:'▸'; }
        .nt-wb-list { min-height:0; overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }
        .nt-wb-row { display:grid; grid-template-columns:33px minmax(0,1fr) 24px 68px; gap:7px;
            align-items:center; padding:7px 9px; border-top:1px solid #ffffff18; }
        .nt-wb-status-icon { position:relative; display:grid; place-items:center; width:33px; height:33px;
            font:bold 15px/1 sans-serif; color:#b8c5d3; }
        .nt-wb-status-icon > span, .nt-wb-status-icon::before { grid-area:1/1; }
        .nt-wb-thumbnail { position:absolute; inset:0; display:block; width:33px; height:33px;
            box-sizing:border-box; object-fit:contain; border-radius:3px; opacity:0; }
        .nt-wb-thumbnail[data-loaded="true"] { opacity:1; }
        .nt-wb-row[data-state="found"] .nt-wb-status-icon,
        .nt-wb-row[data-state="downloading"] .nt-wb-status-icon { color:#86efac; }
        .nt-wb-row[data-state="missing"] .nt-wb-status-icon { color:#fda4af; }
        .nt-wb-row:is([data-state="error"], [data-state="download-error"]) .nt-wb-status-icon { color:#fbbf24; }
        .nt-wb-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .nt-wb-status { font-size:11px; color:#b8c5d3; overflow-wrap:anywhere; }
        .nt-wb-row[data-state="found"] .nt-wb-status { color:#86efac; }
        .nt-wb-row[data-state="missing"] .nt-wb-status { color:#fda4af; }
        .nt-wb-row:is([data-state="error"], [data-state="download-error"]) .nt-wb-status { color:#fbbf24; }
        .nt-wb-panel .nt-wb-archive-link { grid-column:3; display:grid; place-items:center;
            color:#9bd5ff; text-decoration:none; font-size:17px; width:24px; height:28px; border-radius:4px; }
        .nt-wb-panel .nt-wb-archive-link:hover { background:#33475b; }
        .nt-wb-panel .nt-wb-action { grid-column:4; position:relative; width:68px; height:28px;
            box-sizing:border-box; padding:0 4px; font-size:12px; }
        .nt-wb-row[data-state="downloading"] .nt-wb-action { cursor:wait; }
        .nt-wb-row[data-state="downloading"] .nt-wb-action span { visibility:hidden; }
        .nt-wb-row[data-state="downloading"] .nt-wb-action::before { position:absolute; inset:0; margin:auto; }
    `;
    document.head.append(style);
    const panel = document.createElement('section');
    panel.className = 'nt-wb-panel';
    panel.setAttribute('aria-label', 'Archived images');
    panel.hidden = true;
    const header = document.createElement('button');
    header.type = 'button';
    header.className = 'nt-wb-header';
    header.setAttribute('aria-expanded', 'true');
    const list = document.createElement('div');
    list.className = 'nt-wb-list';
    list.id = 'nt-wb-image-list';
    list.setAttribute('role', 'list');
    header.setAttribute('aria-controls', list.id);
    header.onclick = () => {
        list.hidden = !list.hidden;
        header.setAttribute('aria-expanded', String(!list.hidden));
    };
    panel.append(header, list);
    document.body.append(panel);

    function attachUrlField(image: HTMLImageElement, wrapper: HTMLSpanElement, urlField: HTMLInputElement): void {
        const link = image.closest('a');
        const postImage = image.closest('var.postImg');
        const container =
            link?.querySelectorAll('img').length === 1
                ? link
                : postImage?.querySelectorAll('img').length === 1
                  ? postImage
                  : image;
        if (container.parentElement === wrapper) {
            if (urlField.parentElement !== wrapper) wrapper.append(urlField);
            return;
        }

        // Transfer any float on the linked image or its inner markup to the combined image and URL box.
        let floating = 'none';
        for (let element: Element | null = image; element; element = element.parentElement) {
            const value = getComputedStyle(element).cssFloat;
            if (value !== 'none') floating = value;
            if (element === container) break;
        }
        wrapper.replaceWith(...wrapper.childNodes);
        wrapper.style.cssFloat = floating;
        container.before(wrapper);
        wrapper.append(container, urlField);
    }

    function activate(url: string): void {
        const record = records.get(url)!;
        if (record.state === 'error') check(url);
        else if (record.snapshot && (record.state === 'found' || record.state === 'download-error')) {
            download(record.snapshot, url);
        }
    }

    function download(snapshot: Snapshot, original: string): void {
        const record = records.get(original)!;
        record.state = 'downloading';
        delete record.error;
        render(original);
        const name = new URL(original).pathname.split('/').pop() || 'archived-image';
        void downloadArchivedImage(snapshot, name)
            .then(() => {
                record.state = 'found';
            })
            .catch(error => {
                record.state = 'download-error';
                record.error = error instanceof Error ? error.message : 'Download failed. Try again.';
            })
            .finally(() => render(original));
    }

    function createRow(original: string): ImageRow {
        const element = document.createElement('div');
        element.className = 'nt-wb-row';
        element.setAttribute('role', 'listitem');
        const preview = document.createElement('span');
        preview.className = 'nt-wb-status-icon';
        preview.setAttribute('aria-hidden', 'true');
        const icon = document.createElement('span');
        const thumbnail = document.createElement('img');
        thumbnail.className = 'nt-wb-thumbnail';
        thumbnail.alt = '';
        thumbnail.loading = 'lazy';
        thumbnail.decoding = 'async';
        thumbnail.referrerPolicy = 'no-referrer';
        thumbnail.hidden = true;
        thumbnail.onload = () => {
            thumbnail.dataset['loaded'] = 'true';
            icon.hidden = true;
        };
        thumbnail.onerror = () => {
            thumbnail.hidden = true;
            icon.hidden = false;
        };
        preview.append(icon, thumbnail);
        const details = document.createElement('div');
        const filename = document.createElement('div');
        filename.className = 'nt-wb-name';
        filename.textContent = new URL(original).pathname.split('/').pop() || 'archived-image';
        filename.title = original;
        const status = document.createElement('div');
        status.className = 'nt-wb-status';
        details.append(filename, status);
        const link = document.createElement('a');
        link.className = 'nt-wb-archive-link';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = '↗';
        link.title = 'Open archived image';
        link.setAttribute('aria-label', link.title);
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'nt-wb-action';
        const label = document.createElement('span');
        action.append(label);
        action.onclick = () => activate(original);
        element.append(preview, details, link, action);
        list.append(element);
        return { element, icon, thumbnail, status, link, action, label };
    }

    function render(url: string): void {
        const record = records.get(url)!;
        const labels: Record<ImageState, string> = {
            queued: 'Waiting for Wayback lookup',
            checking: 'Checking Wayback…',
            found: 'Download archived image',
            downloading: 'Downloading archived image…',
            missing: 'No archived image found',
            error: 'Wayback lookup failed. Click to retry.',
            'download-error': 'Download failed. Click to retry.',
        };
        const retry = record.state === 'error' || record.state === 'download-error';
        const canActivate = record.state === 'found' || retry;
        const downloading = record.state === 'downloading';
        for (const image of record.images) {
            if (imageUrls.get(image) !== url) continue;

            // Expose the raw capture URL to the forum's image replacement dialog.
            if (record.snapshot) image.dataset['radikalWaybackUrl'] = record.snapshot.downloadUrl;
            else delete image.dataset['radikalWaybackUrl'];

            let control = controls.get(image);
            if (!control) {
                const badge = document.createElement('button');
                badge.type = 'button';
                badge.className = 'nt-wb-badge';
                document.body.append(badge);
                const wrapper = document.createElement('span');
                wrapper.className = 'nt-wb-image-wrap';
                const urlField = document.createElement('input');
                urlField.type = 'text';
                urlField.className = 'nt-wb-url';
                urlField.readOnly = true;
                urlField.setAttribute('aria-label', 'Original image URL');
                urlField.addEventListener('focus', () => urlField.select());
                urlField.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    urlField.focus();
                    urlField.select();
                });
                attachUrlField(image, wrapper, urlField);
                control = { badge, wrapper, urlField };
                controls.set(image, control);
                resize.observe(image);
            }
            const { badge, urlField } = control;
            if (urlField.value !== url) {
                urlField.value = url;
                urlField.title = url;
            }
            badge.dataset['state'] = record.state;
            badge.textContent = {
                queued: '⌛',
                checking: '',
                found: '↓',
                downloading: '',
                missing: '∅',
                error: '⚠',
                'download-error': '⚠',
            }[record.state];
            badge.title = labels[record.state];
            badge.setAttribute('aria-label', badge.title);
            badge.setAttribute('aria-busy', String(record.state === 'checking' || record.state === 'downloading'));
            badge.disabled = !canActivate;
            badge.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                activate(url);
            };
        }
        const { element, icon, thumbnail, status, link, action, label } = record.row;
        element.dataset['state'] = record.state;
        icon.textContent = {
            queued: '…',
            checking: '',
            found: '✓',
            missing: '×',
            error: '!',
            downloading: '↓',
            'download-error': '!',
        }[record.state];
        status.textContent =
            record.error ??
            {
                queued: 'Queued',
                checking: 'Checking…',
                found: 'Found',
                missing: 'Not found',
                error: 'Lookup failed',
                downloading: 'Downloading…',
                'download-error': 'Download failed',
            }[record.state];
        link.hidden = !record.snapshot;
        if (record.snapshot) {
            link.href = record.snapshot.url;
            if (thumbnail.getAttribute('src') !== record.snapshot.downloadUrl) {
                icon.hidden = false;
                delete thumbnail.dataset['loaded'];
                thumbnail.hidden = false;
                thumbnail.src = record.snapshot.downloadUrl;
            }
        }
        action.hidden = !canActivate && !downloading;
        action.disabled = !canActivate;
        label.textContent = retry ? 'Retry' : 'Download';
        action.setAttribute('aria-label', labels[record.state]);
        action.setAttribute('aria-busy', String(downloading));
        schedulePosition();
    }

    function check(url: string): void {
        const record = records.get(url)!;
        record.state = 'queued';
        delete record.error;
        render(url);
        void queue
            .lookup(url, state => {
                record.state = state;
                render(url);
            })
            .then(snapshot => {
                record.state = snapshot ? 'found' : 'missing';
                if (snapshot) record.snapshot = snapshot;
                render(url);
            })
            .catch(error => {
                record.state = 'error';
                record.error = error instanceof Error ? error.message : 'Wayback lookup failed';
                render(url);
            });
    }

    let positioning = false;
    function schedulePosition(): void {
        if (positioning) return;
        positioning = true;
        requestAnimationFrame(() => {
            positioning = false;
            for (const [image, { badge, wrapper, urlField }] of controls) {
                if (!image.isConnected || !imageUrls.has(image)) {
                    badge.remove();
                    urlField.remove();
                    wrapper.replaceWith(...wrapper.childNodes);
                    controls.delete(image);
                    resize.unobserve(image);
                    continue;
                }
                attachUrlField(image, wrapper, urlField);
                const rect = image.getBoundingClientRect();
                const imageVisible = image.checkVisibility();
                const visible = imageVisible && rect.width >= 22 && rect.height >= 22;
                urlField.hidden = !imageVisible;
                badge.style.display = visible ? 'grid' : 'none';
                badge.style.left = `${rect.right + window.scrollX - 22}px`;
                badge.style.top = `${rect.top + window.scrollY}px`;
            }
        });
    }
    const resize = new ResizeObserver(schedulePosition);

    function shouldCheckWayback(url: string): boolean {
        const source = new URL(url);
        if (!/(^|\.)photobucket\.com$/i.test(source.hostname)) return true;

        if (!photobucketChecks.has(url)) {
            photobucketChecks.set(url, false);
            photobucketQueue = photobucketQueue.then(async () => {
                const broken = await isBrokenPhotobucketImage(source);
                if (!broken) return;

                photobucketChecks.set(url, true);
                scheduleScan();
            });
        }

        return photobucketChecks.get(url) === true;
    }

    function scan(): void {
        for (const image of document.querySelectorAll<HTMLImageElement>('img:not(.nt-wb-thumbnail)')) {
            const source = recoverableImageUrl(image.getAttribute('src'), location.href);
            const url = source && shouldCheckWayback(source) ? source : null;
            const previous = imageUrls.get(image);
            if (url === previous || (!url && !previous)) continue;
            if (previous) records.get(previous)?.images.delete(image);
            delete image.dataset['radikalWaybackUrl'];
            if (!url) {
                imageUrls.delete(image);
                image.classList.remove('nt-wb-image');
                continue;
            }
            imageUrls.set(image, url);
            image.classList.add('nt-wb-image');
            const existing = records.get(url);
            if (existing) {
                existing.images.add(image);
                render(url);
            } else {
                records.set(url, { images: new Set([image]), state: 'queued', row: createRow(url) });
                check(url);
            }
        }
        let count = 0;
        for (const record of records.values()) {
            for (const image of record.images) {
                if (!image.isConnected) {
                    record.images.delete(image);
                    imageUrls.delete(image);
                }
            }
            record.row.element.hidden = record.images.size === 0;
            if (!record.row.element.hidden) count++;
        }
        panel.hidden = count === 0;
        header.textContent = `Archived images (${count})`;
        schedulePosition();
    }

    let scanning = false;
    function scheduleScan(): void {
        if (scanning) return;

        scanning = true;
        requestAnimationFrame(() => {
            scanning = false;
            scan();
        });
    }

    new MutationObserver(mutations => {
        if (mutations.every(m => (m.target as Element).closest?.('.nt-wb-badge, .nt-wb-panel, .nt-wb-url'))) return;

        scheduleScan();
    }).observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'class', 'style', 'hidden', 'open'],
    });
    window.addEventListener('resize', schedulePosition);
    document.addEventListener('scroll', schedulePosition, true);
    document.addEventListener('load', schedulePosition, true);
    scan();
}
