import { downloadArchivedImage, radikalUrl, WaybackQueue, type Snapshot } from './wayback.ts';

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
        button.nt-wb-badge:is([data-state="found"], [data-state="downloading"]) { background:#15803d; box-shadow:0 0 0 1px #0008, 0 0 8px #4ade80; }
        button.nt-wb-badge[data-state="missing"] { background:#be123c; }
        button.nt-wb-badge[data-state="error"] { background:#fbbf24; color:#422006; }
        button.nt-wb-badge:enabled:hover { filter:brightness(1.2); }
        button.nt-wb-badge:focus-visible { outline:2px solid #38bdf8; outline-offset:2px; }
        button.nt-wb-badge:is([data-state="checking"], [data-state="downloading"])::before,
        .nt-wb-download:disabled::before { content:''; width:10px; height:10px; box-sizing:content-box;
            border:2px solid #7dd3fc; border-top-color:white; border-radius:50%; animation:nt-wb-spin .8s linear infinite; }
        button.nt-wb-badge[data-state="downloading"]::before, .nt-wb-download:disabled::before {
            border-color:#86efac; border-top-color:white; }
        button.nt-wb-badge[data-state="downloading"] { cursor:wait; }
        @keyframes nt-wb-spin { to { transform:rotate(360deg); } }
        .nt-wb-toasts { position:fixed; right:16px; bottom:16px; z-index:10001; display:grid;
            justify-items:end; gap:8px; max-height:50vh; overflow:auto; max-width:min(360px, calc(100vw - 32px)); }
        .nt-wb-toast { background:#17212ef5; color:white; padding:12px; border-radius:8px;
            box-sizing:border-box; width:max-content; max-width:100%; min-width:0;
            box-shadow:0 2px 10px #0006; font:13px/1.5 sans-serif; overflow-wrap:anywhere; }
        .nt-wb-toast a { color:#9bd5ff; }
        .nt-wb-toast-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:6px; }
        .nt-wb-toasts .nt-wb-toast button { appearance:none; margin:0; padding:4px 8px;
            background:#33475b; background-image:none; color:#fff; border:1px solid #71869b;
            border-radius:4px; font:inherit; line-height:1.4; text-shadow:none; box-shadow:none;
            opacity:1; cursor:pointer; }
        .nt-wb-toasts .nt-wb-toast button:enabled:hover { background:#47627d; color:#fff; }
        .nt-wb-toasts .nt-wb-toast .nt-wb-download { position:relative; margin-inline-start:auto; }
        .nt-wb-toasts .nt-wb-toast .nt-wb-download:disabled { cursor:wait; }
        .nt-wb-download:disabled span { visibility:hidden; }
        .nt-wb-download:disabled::before { position:absolute; inset:0; margin:auto; }
        .nt-wb-toasts .nt-wb-toast button:focus-visible { outline:2px solid #9bd5ff; outline-offset:2px; }
    `;
    document.head.append(style);
    const toasts = document.createElement('div');
    toasts.className = 'nt-wb-toasts';
    toasts.setAttribute('aria-live', 'polite');
    document.body.append(toasts);

    function download(snapshot: Snapshot, original: string): void {
        const record = records.get(original)!;
        if (record.state === 'downloading') return;
        record.state = 'downloading';
        render(original);
        const name = new URL(original).pathname.split('/').pop() || 'radikal-image';
        void downloadArchivedImage(snapshot, name)
            .catch(error => {
                toast(original, snapshot, error instanceof Error ? error.message : 'Download failed. Try again.');
            })
            .finally(() => {
                record.state = 'found';
                render(original);
            });
    }

    function toast(original: string, snapshot: Snapshot, message = 'Archived Radikal image found'): void {
        const box = document.createElement('div');
        box.className = 'nt-wb-toast';
        const text = document.createElement('div');
        text.textContent = message;
        const filename = document.createElement('div');
        filename.textContent = new URL(original).pathname.split('/').pop() || 'radikal-image';
        const actions = document.createElement('div');
        actions.className = 'nt-wb-toast-actions';
        const link = document.createElement('a');
        link.href = snapshot.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'Open archived image';
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'nt-wb-download';
        save.dataset['url'] = original;
        const label = document.createElement('span');
        label.textContent = 'Download';
        save.append(label);
        save.onclick = () => download(snapshot, original);
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '×';
        close.setAttribute('aria-label', 'Dismiss notification');
        close.onclick = () => box.remove();
        actions.append(link, save, close);
        box.append(text, filename, actions);
        toasts.append(box);
        while (toasts.childElementCount > 5) toasts.firstElementChild?.remove();
        const dismiss = () => {
            if (!box.isConnected) return;
            if (records.get(original)?.state === 'downloading') setTimeout(dismiss, 20000);
            else box.remove();
        };
        setTimeout(dismiss, 20000);
    }

    function render(url: string): void {
        const record = records.get(url)!;
        const labels: Record<string, string> = {
            queued: 'Waiting for Wayback lookup',
            checking: 'Checking Wayback…',
            found: 'Download archived image',
            downloading: 'Downloading archived image…',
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
            badge.setAttribute('aria-busy', String(record.state === 'checking' || record.state === 'downloading'));
            badge.disabled = record.state !== 'found' && record.state !== 'error';
            badge.onclick = event => {
                event.preventDefault();
                event.stopPropagation();
                if (record.snapshot) download(record.snapshot, url);
                else if (record.state === 'error') check(url);
            };
        }
        for (const button of toasts.querySelectorAll<HTMLButtonElement>('.nt-wb-download')) {
            if (button.dataset['url'] !== url) continue;
            button.disabled = record.state === 'downloading';
            button.setAttribute(
                'aria-label',
                button.disabled ? 'Downloading archived image…' : 'Download archived image',
            );
            button.setAttribute('aria-busy', String(button.disabled));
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
