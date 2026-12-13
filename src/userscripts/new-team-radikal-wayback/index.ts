import { radikalUrl, WaybackQueue, type Snapshot } from './wayback.ts';

if (window.top === window.self) start();

function start(): void {
    const queue = new WaybackQueue();
    const records = new Map<string, { images: Set<HTMLImageElement>; state: string; snapshot?: Snapshot }>();
    const badges = new Map<HTMLImageElement, HTMLButtonElement>();
    const imageUrls = new WeakMap<HTMLImageElement, string>();
    const style = document.createElement('style');
    style.textContent = `
        img.nt-wb-image { min-width:24px; min-height:24px; }
        button.nt-wb-badge { position:absolute; z-index:10000; box-sizing:border-box;
            width:22px; height:22px; padding:0; margin:0; appearance:none;
            border:2px solid white; border-radius:50%; background:#6d28d9; color:white;
            display:grid; place-items:center; font:bold 17px/1 sans-serif; cursor:pointer;
            text-shadow:none; opacity:1; box-shadow:0 0 0 1px #0008, 0 2px 6px #0009; }
        button.nt-wb-badge:disabled { cursor:default; opacity:1; color:white; }
        button.nt-wb-badge[data-state="queued"] { background:#7c3aed; }
        button.nt-wb-badge[data-state="checking"] { background:#0369a1; box-shadow:0 0 0 1px #0008, 0 0 8px #38bdf8; }
        button.nt-wb-badge[data-state="found"] { background:#15803d; box-shadow:0 0 0 1px #0008, 0 0 8px #4ade80; }
        button.nt-wb-badge[data-state="missing"] { background:#be123c; }
        button.nt-wb-badge[data-state="error"] { background:#fbbf24; color:#422006; }
        button.nt-wb-badge:enabled:hover { filter:brightness(1.2); }
        button.nt-wb-badge:focus-visible { outline:2px solid #38bdf8; outline-offset:2px; }
        button.nt-wb-badge[data-state="checking"]::before { content:''; width:10px; height:10px;
            border:2px solid #7dd3fc; border-top-color:white; border-radius:50%; animation:nt-wb-spin .8s linear infinite; }
        @keyframes nt-wb-spin { to { transform:rotate(360deg); } }
        .nt-wb-toasts { position:fixed; right:16px; bottom:16px; z-index:10001; display:grid;
            gap:8px; max-height:50vh; overflow:auto; max-width:min(360px, calc(100vw - 32px)); }
        .nt-wb-toast { background:#17212ef5; color:white; padding:12px; border-radius:8px;
            box-shadow:0 2px 10px #0006; font:13px/1.5 sans-serif; overflow-wrap:anywhere; }
        .nt-wb-toast a { color:#9bd5ff; margin-right:12px; }
        .nt-wb-toasts .nt-wb-toast button { appearance:none; margin:4px 0 0 8px; padding:4px 8px;
            background:#33475b; background-image:none; color:#fff; border:1px solid #71869b;
            border-radius:4px; font:inherit; line-height:1.4; text-shadow:none; box-shadow:none;
            opacity:1; cursor:pointer; }
        .nt-wb-toasts .nt-wb-toast button:hover { background:#47627d; color:#fff; }
        .nt-wb-toasts .nt-wb-toast button:focus-visible { outline:2px solid #9bd5ff; outline-offset:2px; }
    `;
    document.head.append(style);
    const toasts = document.createElement('div');
    toasts.className = 'nt-wb-toasts';
    toasts.setAttribute('aria-live', 'polite');
    document.body.append(toasts);

    function download(snapshot: Snapshot, original: string): void {
        const name = new URL(original).pathname.split('/').pop() || 'radikal-image';
        try {
            GM_download({
                url: snapshot.downloadUrl,
                name,
                saveAs: true,
                onerror: () =>
                    toast(original, snapshot, 'Download failed. Open the archived image to save it manually.'),
            });
        } catch {
            toast(original, snapshot, 'Download unavailable. Open the archived image to save it manually.');
        }
    }

    function toast(original: string, snapshot: Snapshot, message = 'Archived Radikal image found'): void {
        const box = document.createElement('div');
        box.className = 'nt-wb-toast';
        const text = document.createElement('div');
        text.textContent = `${message}: ${new URL(original).pathname.split('/').pop()}`;
        const link = document.createElement('a');
        link.href = snapshot.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Open archived image';
        const save = document.createElement('button');
        save.type = 'button';
        save.textContent = 'Download';
        save.onclick = () => download(snapshot, original);
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '×';
        close.setAttribute('aria-label', 'Dismiss notification');
        close.onclick = () => box.remove();
        box.append(text, link, save, close);
        toasts.append(box);
        while (toasts.childElementCount > 5) toasts.firstElementChild?.remove();
        setTimeout(() => box.remove(), 20000);
    }

    function render(url: string): void {
        const record = records.get(url)!;
        const labels: Record<string, string> = {
            queued: 'Waiting for Wayback lookup',
            checking: 'Checking Wayback…',
            found: 'Download archived image',
            missing: 'No archived image found',
            error: 'Wayback lookup failed. Click to retry.',
        };
        for (const image of record.images) {
            if (imageUrls.get(image) !== url) continue;
            let badge = badges.get(image);
            if (!badge) {
                badge = document.createElement('button');
                badge.type = 'button';
                badge.className = 'nt-wb-badge';
                document.body.append(badge);
                badges.set(image, badge);
                resize.observe(image);
            }
            badge.dataset['state'] = record.state;
            badge.textContent =
                { queued: '⌛', checking: '', found: '↓', missing: '∅', error: '⚠' }[record.state] ?? '';
            badge.title = labels[record.state] ?? '';
            badge.setAttribute('aria-label', badge.title);
            badge.disabled = record.state !== 'found' && record.state !== 'error';
            badge.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                if (record.snapshot) download(record.snapshot, url);
                else if (record.state === 'error') check(url);
            };
        }
        schedulePosition();
    }

    function check(url: string): void {
        const record = records.get(url)!;
        record.state = 'queued';
        render(url);
        void queue
            .lookup(url, state => {
                record.state = state;
                render(url);
            })
            .then(snapshot => {
                record.state = snapshot ? 'found' : 'missing';
                if (snapshot) {
                    record.snapshot = snapshot;
                    toast(url, snapshot);
                }
                render(url);
            })
            .catch(() => {
                record.state = 'error';
                render(url);
            });
    }

    let positioning = false;
    function schedulePosition(): void {
        if (positioning) return;
        positioning = true;
        requestAnimationFrame(() => {
            positioning = false;
            for (const [image, badge] of badges) {
                if (!image.isConnected || !imageUrls.has(image)) {
                    badge.remove();
                    badges.delete(image);
                    resize.unobserve(image);
                    continue;
                }
                const rect = image.getBoundingClientRect();
                const visible = image.checkVisibility() && rect.width >= 22 && rect.height >= 22;
                badge.style.display = visible ? 'grid' : 'none';
                badge.style.left = `${rect.right + window.scrollX - 22}px`;
                badge.style.top = `${rect.top + window.scrollY}px`;
            }
        });
    }
    const resize = new ResizeObserver(schedulePosition);

    function scan(): void {
        for (const image of document.querySelectorAll('img')) {
            const url = radikalUrl(image.getAttribute('src'), location.href);
            const previous = imageUrls.get(image);
            if (url === previous || (!url && !previous)) continue;
            if (previous) records.get(previous)?.images.delete(image);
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
                records.set(url, { images: new Set([image]), state: 'queued' });
                check(url);
            }
        }
        schedulePosition();
    }
    let scanning = false;
    new MutationObserver(mutations => {
        if (mutations.every(m => (m.target as Element).closest?.('.nt-wb-badge, .nt-wb-toasts'))) return;
        if (scanning) return;
        scanning = true;
        requestAnimationFrame(() => {
            scanning = false;
            scan();
        });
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
