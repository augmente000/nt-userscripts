// ==UserScript==
// @name         New-Team Radikal Wayback
// @description  Finds archived Radikal and broken Photobucket images on topic pages with cached lookups and image download controls.
// @version      2026.12.26.2
// @author       987982598734
// @namespace    https://update.greasyfork.org/scripts/610605
// @downloadURL  https://update.greasyfork.org/scripts/610605/New-Team%20Radikal%20Wayback.user.js
// @updateURL    https://update.greasyfork.org/scripts/610605/New-Team%20Radikal%20Wayback.user.js
// @match        *://new-team.org/viewtopic.php*
// @match        *://www.new-team.org/viewtopic.php*
// @match        *://new-team.org/post-*
// @match        *://www.new-team.org/post-*
// @connect      archive.org
// @connect      web.archive.org
// @connect      photobucket.com
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const PREFIX = 'radikal-wayback:v1:';
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    function recoverableImageUrl(value, base) {
      if (!value) return null;
      try {
        const url = new URL(value, base);
        if (!['http:', 'https:'].includes(url.protocol)) return null;
        if (!/(^|\.)(?:radikal\.(?:ru|cc)|photobucket\.com)$/i.test(url.hostname)) return null;
        if (!/\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(url.pathname)) return null;
        url.hash = '';
        return url.href;
      } catch {
        return null;
      }
    }

    /** An unavailable or ambiguous probe is skipped unless it confirms a missing image. */
    async function isBrokenPhotobucketImage(url) {
      const requestUrl = url.href.replace(/^http:/, 'https:');
      try {
        const response = await new Promise((resolve, reject) => {
          GM_xmlhttpRequest({
            method: 'GET',
            url: requestUrl,
            responseType: 'arraybuffer',
            anonymous: true,
            timeout: 15000,
            onload: resolve,
            onerror: reject,
            ontimeout: reject,
            onabort: reject
          });
        });
        if (response.status === 404 || response.status === 410) return true;

        // The known “still moving in” PNG is served even when the response can be rendered as an image.
        const body = response.response;
        if (!(body instanceof ArrayBuffer) || body.byteLength !== 94178) return false;
        const digest = await crypto.subtle.digest('SHA-256', body);
        const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        return fingerprint === '9290e2e3f46994b9d80ba9da92b667842899cebe941ebba52de140cd3a699339';
      } catch {
        return false;
      }
    }
    function parseSnapshot(text) {
      const data = JSON.parse(text);
      const snapshots = data?.archived_snapshots;
      if (!snapshots || typeof snapshots !== 'object' || Array.isArray(snapshots)) {
        throw new Error('Invalid Wayback response');
      }
      if (Object.keys(snapshots).length === 0) return null;
      const closest = snapshots.closest;
      if (closest?.available !== true || String(closest.status) !== '200') {
        throw new Error('Wayback did not return a successful capture');
      }
      const url = new URL(closest.url);
      if (url.hostname !== 'web.archive.org' || !/^\/web\/\d{14}\//.test(url.pathname)) {
        throw new Error('Invalid archive URL');
      }
      url.protocol = 'https:';
      return {
        url: url.href,
        downloadUrl: url.href.replace(/(\/web\/\d{14})\//, '$1id_/')
      };
    }
    function imageType(buffer) {
      const bytes = new Uint8Array(buffer);
      const matches = signature => signature.every((byte, i) => bytes[i] === byte);
      const header = String.fromCharCode(...bytes.subarray(0, 12));
      if (matches([0xff, 0xd8, 0xff])) return 'image/jpeg';
      if (matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
      if (header.startsWith('GIF87a') || header.startsWith('GIF89a')) return 'image/gif';
      if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') return 'image/webp';
      if (header.startsWith('BM') && bytes.length >= 14) return 'image/bmp';
      if (header.slice(4, 8) === 'ftyp') {
        if (header.slice(8, 12) === 'avif' || header.slice(8, 12) === 'avis') return 'image/avif';
        const end = Math.min(new DataView(buffer).getUint32(0), bytes.length);
        for (let offset = 16; offset + 4 <= end; offset += 4) {
          const brand = String.fromCharCode(...bytes.subarray(offset, offset + 4));
          if (brand === 'avif' || brand === 'avis') return 'image/avif';
        }
      }
      return undefined;
    }
    async function downloadArchivedImage(snapshot, name) {
      const image = await new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: 'GET',
          url: snapshot.downloadUrl,
          responseType: 'arraybuffer',
          timeout: 30000,
          onload: response => {
            if (response.status !== 200) {
              reject(new Error(`Wayback returned HTTP ${response.status}. Try again later.`));
              return;
            }
            const body = response.response;
            if (body instanceof ArrayBuffer) {
              const type = imageType(body);
              if (type) {
                resolve(new Blob([body], {
                  type
                }));
                return;
              }
            }
            reject(new Error('Wayback did not return an image. It may be temporarily offline. Try again later.'));
          },
          onerror: () => reject(new Error('Wayback network error. Try again later.')),
          ontimeout: () => reject(new Error('Wayback request timed out. Try again later.')),
          onabort: () => reject(new Error('Wayback request aborted. Try again.'))
        });
      });

      // Verify that the browser can decode the received bytes before offering them as an image.
      try {
        const bitmap = await createImageBitmap(image);
        bitmap.close();
      } catch {
        throw new Error('Wayback returned an invalid image. Try again later.');
      }

      // Download the local, validated bytes without asking the userscript manager to fetch a URL.
      const url = URL.createObjectURL(image);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.style.display = 'none';
      try {
        document.body.append(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    }
    function requestSnapshot(url) {
      return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: 'GET',
          url: `https://archive.org/wayback/available?url=${encodeURIComponent(url)}`,
          timeout: 30000,
          onload: response => {
            try {
              if (response.status !== 200) throw new Error(`Wayback HTTP ${response.status}`);
              resolve(parseSnapshot(String(response.responseText)));
            } catch (error) {
              reject(error);
            }
          },
          onerror: () => reject(new Error('Wayback network error')),
          ontimeout: () => reject(new Error('Wayback request timed out')),
          onabort: () => reject(new Error('Wayback request aborted'))
        });
      });
    }
    class WaybackQueue {
      tail = Promise.resolve();
      pending = new Map();
      lookup(url, state = () => {}) {
        const existing = this.pending.get(url);
        if (existing) return existing;
        const cached = GM_getValue(`${PREFIX}${url}`, '');
        if (cached) return Promise.resolve(JSON.parse(cached));
        state('queued');
        const run = async () => {
          // Recheck inside the lock: another topic tab may have just cached this URL.
          const stored = GM_getValue(`${PREFIX}${url}`, '');
          if (stored) return JSON.parse(stored);
          const lastFinished = Number(GM_getValue(`${PREFIX}last-finished`, '0'));
          await sleep(Math.max(0, lastFinished + 1000 - Date.now()));
          state('checking');
          try {
            const result = await requestSnapshot(url);
            GM_setValue(`${PREFIX}${url}`, JSON.stringify(result));
            return result;
          } finally {
            GM_setValue(`${PREFIX}last-finished`, String(Date.now()));
          }
        };
        const task = this.tail.then(() =>
        // Web Locks also serialize lookups across tabs on the same forum origin.
        navigator.locks ? navigator.locks.request('nt-radikal-wayback', run) : run());
        this.pending.set(url, task);
        this.tail = task.catch(() => {});
        void task.finally(() => this.pending.delete(url)).catch(() => {});
        return task;
      }
    }

    if (window.top === window.self) start();
    function start() {
      const queue = new WaybackQueue();
      const records = new Map();
      const photobucketChecks = new Map();
      let photobucketQueue = Promise.resolve();
      const controls = new Map();
      const imageUrls = new WeakMap();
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
      function attachUrlField(image, wrapper, urlField) {
        const link = image.closest('a');
        const postImage = image.closest('var.postImg');
        const container = link?.querySelectorAll('img').length === 1 ? link : postImage?.querySelectorAll('img').length === 1 ? postImage : image;
        if (container.parentElement === wrapper) {
          if (urlField.parentElement !== wrapper) wrapper.append(urlField);
          return;
        }

        // Transfer any float on the linked image or its inner markup to the combined image and URL box.
        let floating = 'none';
        for (let element = image; element; element = element.parentElement) {
          const value = getComputedStyle(element).cssFloat;
          if (value !== 'none') floating = value;
          if (element === container) break;
        }
        wrapper.replaceWith(...wrapper.childNodes);
        wrapper.style.cssFloat = floating;
        container.before(wrapper);
        wrapper.append(container, urlField);
      }
      function activate(url) {
        const record = records.get(url);
        if (record.state === 'error') check(url);else if (record.snapshot && (record.state === 'found' || record.state === 'download-error')) {
          download(record.snapshot, url);
        }
      }
      function download(snapshot, original) {
        const record = records.get(original);
        record.state = 'downloading';
        delete record.error;
        render(original);
        const name = new URL(original).pathname.split('/').pop() || 'archived-image';
        void downloadArchivedImage(snapshot, name).then(() => {
          record.state = 'found';
        }).catch(error => {
          record.state = 'download-error';
          record.error = error instanceof Error ? error.message : 'Download failed. Try again.';
        }).finally(() => render(original));
      }
      function createRow(original) {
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
        return {
          element,
          icon,
          thumbnail,
          status,
          link,
          action,
          label
        };
      }
      function render(url) {
        const record = records.get(url);
        const labels = {
          queued: 'Waiting for Wayback lookup',
          checking: 'Checking Wayback…',
          found: 'Download archived image',
          downloading: 'Downloading archived image…',
          missing: 'No archived image found',
          error: 'Wayback lookup failed. Click to retry.',
          'download-error': 'Download failed. Click to retry.'
        };
        const retry = record.state === 'error' || record.state === 'download-error';
        const canActivate = record.state === 'found' || retry;
        const downloading = record.state === 'downloading';
        for (const image of record.images) {
          if (imageUrls.get(image) !== url) continue;

          // Expose the raw capture URL to the forum's image replacement dialog.
          if (record.snapshot) image.dataset['radikalWaybackUrl'] = record.snapshot.downloadUrl;else delete image.dataset['radikalWaybackUrl'];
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
            control = {
              badge,
              wrapper,
              urlField
            };
            controls.set(image, control);
            resize.observe(image);
          }
          const {
            badge,
            urlField
          } = control;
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
            'download-error': '⚠'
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
        const {
          element,
          icon,
          thumbnail,
          status,
          link,
          action,
          label
        } = record.row;
        element.dataset['state'] = record.state;
        icon.textContent = {
          queued: '…',
          checking: '',
          found: '✓',
          missing: '×',
          error: '!',
          downloading: '↓',
          'download-error': '!'
        }[record.state];
        status.textContent = record.error ?? {
          queued: 'Queued',
          checking: 'Checking…',
          found: 'Found',
          missing: 'Not found',
          error: 'Lookup failed',
          downloading: 'Downloading…',
          'download-error': 'Download failed'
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
      function check(url) {
        const record = records.get(url);
        record.state = 'queued';
        delete record.error;
        render(url);
        void queue.lookup(url, state => {
          record.state = state;
          render(url);
        }).then(snapshot => {
          record.state = snapshot ? 'found' : 'missing';
          if (snapshot) record.snapshot = snapshot;
          render(url);
        }).catch(error => {
          record.state = 'error';
          record.error = error instanceof Error ? error.message : 'Wayback lookup failed';
          render(url);
        });
      }
      let positioning = false;
      function schedulePosition() {
        if (positioning) return;
        positioning = true;
        requestAnimationFrame(() => {
          positioning = false;
          for (const [image, {
            badge,
            wrapper,
            urlField
          }] of controls) {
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
      function shouldCheckWayback(url) {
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
      function scan() {
        for (const image of document.querySelectorAll('img:not(.nt-wb-thumbnail)')) {
          const source = recoverableImageUrl(image.getAttribute('src'), location.href);
          const url = source && shouldCheckWayback(source) ? source : null;
          const previous = imageUrls.get(image);
          if (url === previous || !url && !previous) continue;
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
            records.set(url, {
              images: new Set([image]),
              state: 'queued',
              row: createRow(url)
            });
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
      function scheduleScan() {
        if (scanning) return;
        scanning = true;
        requestAnimationFrame(() => {
          scanning = false;
          scan();
        });
      }
      new MutationObserver(mutations => {
        if (mutations.every(m => m.target.closest?.('.nt-wb-badge, .nt-wb-panel, .nt-wb-url'))) return;
        scheduleScan();
      }).observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'class', 'style', 'hidden', 'open']
      });
      window.addEventListener('resize', schedulePosition);
      document.addEventListener('scroll', schedulePosition, true);
      document.addEventListener('load', schedulePosition, true);
      scan();
    }

})();
