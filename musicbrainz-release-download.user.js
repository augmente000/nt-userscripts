// ==UserScript==
// @name         MusicBrainz Release Download
// @description  Adds download buttons on MusicBrainz release pages for Qobuz, Deezer and Tidal searches using FlacDownloader.
// @version      2026.12.18.10
// @author       
// @namespace    https://github.com/augmente000/nt-userscripts
// @downloadURL  https://raw.githubusercontent.com/augmente000/nt-userscripts/dist/musicbrainz-release-download.user.js
// @updateURL    https://raw.githubusercontent.com/augmente000/nt-userscripts/dist/musicbrainz-release-download.user.js
// @match        https://*.musicbrainz.org/release/*
// @match        https://flacdownloader.com/*
// @grant        none
// @run-at       document-idle
// @icon         https://musicbrainz.org/static/images/favicons/favicon-32x32.png
// ==/UserScript==

(function () {
    'use strict';

    function isDeezerAlbumUrl(url) {
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
      return ['deezer.com', 'www.deezer.com'].includes(url.hostname) && /^\/(?:[a-z]{2}\/)?album\/\d+\/?$/i.test(url.pathname) || url.hostname === 'link.deezer.com' && /^\/s\/[a-z0-9]+\/?$/i.test(url.pathname);
    }
    function getReleaseSearchQuery() {
      const header = document.querySelector('.releaseheader');
      // The title link may be wrapped in span.mp. Exclude disambiguation comments and actions.
      const title = header?.querySelector('h1 a[href^="/release/"]')?.textContent?.trim();
      const artist = header?.querySelector('.subheader > bdi')?.textContent?.trim();
      return title && artist ? `${artist} ${title}`.replace(/\s+/g, ' ') : null;
    }
    function getDownloadUrl(url, releaseSearchQuery = null) {
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      if (['www.qobuz.com', 'qobuz.com', 'open.qobuz.com', 'play.qobuz.com'].includes(url.hostname)) {
        const id = url.pathname.match(/^\/(?:[a-z]{2}-[a-z]{2}\/)?album\/(?:[^/]+\/){0,2}([a-z0-9]+)\/?$/i)?.[1];
        return id ? `https://flacdownloader.com/en/album?id=${id}` : null;
      }
      if (isDeezerAlbumUrl(url)) {
        return `https://flacdownloader.com/?url=${encodeURIComponent(url.href)}`;
      }
      if (['tidal.com', 'www.tidal.com', 'listen.tidal.com', 'store.tidal.com'].includes(url.hostname)) {
        return releaseSearchQuery && /^\/(?:[a-z]{2}\/)?(?:browse\/|store\/)?album\/\d+\/?$/i.test(url.pathname) ? `https://flacdownloader.com/en/tidal/?q=${encodeURIComponent(releaseSearchQuery)}` : null;
      }
      return null;
    }
    function addDownloadLinks() {
      if (!/^\/release\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:\/|$)/i.test(location.pathname)) return;
      const links = document.querySelectorAll('#sidebar ul.external_links li a[href]');
      const releaseSearchQuery = getReleaseSearchQuery();
      const style = document.createElement('style');
      style.textContent = `
        #sidebar a.release-download {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            vertical-align: middle;
            margin-inline-start: 5px;
            padding: 2px;
            border-radius: 3px;
            color: inherit;
            opacity: 0.65;
        }
        #sidebar a.release-download:hover,
        #sidebar a.release-download:focus-visible {
            background: color-mix(in srgb, currentColor 12%, transparent);
            opacity: 1;
        }
    `;
      document.head.append(style);
      links.forEach(link => {
        const destination = getDownloadUrl(new URL(link.href), releaseSearchQuery);
        if (!destination || link.nextElementSibling?.classList.contains('release-download')) return;
        const download = document.createElement('a');
        download.className = 'release-download';
        download.href = destination;
        download.target = '_blank';
        download.rel = 'noopener noreferrer';
        download.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
        </svg>`;
        download.title = destination.startsWith('https://flacdownloader.com/en/tidal/') ? `Search Tidal for ${releaseSearchQuery}` : `Download release from ${link.textContent?.trim() || 'this album'}`;
        download.setAttribute('aria-label', download.title);
        link.after(download);
      });
    }
    async function handleDeezerLink() {
      const incoming = new URLSearchParams(location.search).get('url');
      if (!incoming || /\/download\/?$/.test(location.pathname)) return;
      let album;
      try {
        album = new URL(incoming);
      } catch {
        return;
      }
      if (!isDeezerAlbumUrl(album)) return;
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      status.style.cssText = 'position:fixed;top:12px;left:12px;right:12px;z-index:2147483647;padding:12px;background:#18181b;color:white;border:1px solid #52525b;border-radius:8px;';
      status.textContent = 'Opening Deezer album…';
      document.body.append(status);
      try {
        const response = await fetch(`/resolve?url=${encodeURIComponent(album.href)}`);
        const track = await response.json();
        if (!response.ok || !track || track.error || track.type !== 'album' || typeof track.link !== 'string' || !isDeezerAlbumUrl(new URL(track.link))) {
          throw new Error('Could not resolve a Deezer album.');
        }

        // Match the site's own link form: /download reads this record on mount.
        const lang = location.pathname.match(/^\/(en|pt|fr|de|zh|ja|ru|ar|ko|it)(?:\/|$)/)?.[1] || 'en';
        localStorage.setItem('dl_track', JSON.stringify({
          track,
          source: 'deezer',
          lang
        }));
        location.replace(`/${lang}/download`);
      } catch (error) {
        console.error('[MusicBrainz Album Download] Deezer handoff failed:', error);
        status.textContent = 'Could not open the Deezer album. Reload to retry, or use the site’s link form.';
      }
    }
    if (location.hostname === 'flacdownloader.com') {
      void handleDeezerLink();
    } else {
      addDownloadLinks();
    }

})();
