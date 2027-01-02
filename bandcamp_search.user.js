// ==UserScript==
// @name         Search Bandcamp releases on trackers
// @description  Search trackers from Bandcamp release pages and open releases linked in the New Team CMS.
// @version      2027.01.02.3
// @author       987982598734
// @namespace    https://update.greasyfork.org/scripts/584978
// @downloadURL  https://update.greasyfork.org/scripts/584978/Search%20Bandcamp%20releases%20on%20trackers.user.js
// @updateURL    https://update.greasyfork.org/scripts/584978/Search%20Bandcamp%20releases%20on%20trackers.user.js
// @match        https://*.bandcamp.com/album/*
// @match        https://*.bandcamp.com/track/*
// @match        https://*/album/*
// @match        https://*/track/*
// @connect      api.new-team.me
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @run-at       document-end
// @icon         https://www.google.com/s2/favicons?sz=64&domain=bandcamp.com
// ==/UserScript==

(function () {
    'use strict';

    const TRACKERS = [{
      id: 'rutracker',
      releaseHosts: ['rutracker.org'],
      name: 'RuTracker',
      label: 'RTO',
      icon: 'https://rutracker.org/favicon.ico',
      color: '#408294',
      hoverColor: '#2f6573',
      method: 'get',
      buildUrl: query => `https://rutracker.org/forum/tracker.php?${new URLSearchParams({
    nm: query
  }).toString()}`
    }, {
      id: 'red',
      releaseHosts: ['redacted.sh', 'redacted.ch'],
      name: 'RED',
      label: 'RED',
      icon: 'https://redacted.sh/favicon.ico',
      color: '#c0392b',
      hoverColor: '#962d22',
      method: 'get',
      buildUrl: (query, mode) => mode === 'artist' ? `https://redacted.sh/artist.php?${new URLSearchParams({
    artistname: query
  }).toString()}` : `https://redacted.sh/torrents.php?${new URLSearchParams({
    searchstr: query
  }).toString()}`
    }, {
      id: 'orpheus',
      releaseHosts: ['orpheus.network'],
      name: 'Orpheus',
      label: 'OPS',
      icon: 'https://orpheus.network/favicon.ico',
      color: '#d35400',
      hoverColor: '#a84300',
      method: 'get',
      buildUrl: (query, mode) => mode === 'artist' ? `https://orpheus.network/artist.php?${new URLSearchParams({
    artistname: query
  }).toString()}` : `https://orpheus.network/torrents.php?${new URLSearchParams({
    searchstr: query
  }).toString()}`
    }, {
      id: 'newteam',
      releaseHosts: ['new-team.org', 'new-team.me'],
      name: 'New-Team',
      label: 'NT',
      icon: 'https://new-team.org/favicon.ico',
      color: '#8e44ad',
      hoverColor: '#6c3483',
      method: 'get',
      buildUrl: query => `https://new-team.org/search?${new URLSearchParams({
    q: query
  }).toString()}`
    }, {
      id: 'nnm',
      name: 'NNM-Club',
      label: 'NNM',
      icon: 'https://nnmclub.to/favicon.ico',
      color: '#5b7a1c',
      hoverColor: '#445a15',
      method: 'post',
      action: 'https://nnmclub.to/forum/tracker.php',
      acceptCharset: 'windows-1251',
      fields: query => ({
        f: '-1',
        nm: query,
        search_submit: 'Искать'
      })
    }];
    const GROUPS = [{
      idSuffix: 'release',
      caption: 'Artist + Release',
      buildQuery: release => `${release.artist} ${release.title}`
    }, {
      idSuffix: 'artist',
      caption: 'Artist',
      buildQuery: release => release.artist
    }];

    const OPEN_BUTTON_COLORS = {
      color: '#a4ce63',
      hoverColor: '#92bf50',
      borderColor: '#527828',
      boxShadow: '0 2px 6px rgba(100, 146, 40, 0.35)',
      textColor: '#23340f'
    };
    function applyButtonStyle(element, {
      color,
      hoverColor,
      borderColor,
      boxShadow,
      textColor
    }) {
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
        transition: 'background 0.15s ease, border-color 0.15s ease'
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
    function setButtonContent(element, tracker, text = tracker.label) {
      if (tracker.icon) {
        const img = document.createElement('img');
        img.src = tracker.icon;
        img.alt = '';
        Object.assign(img.style, {
          width: '14px',
          height: '14px',
          marginRight: '5px',
          verticalAlign: 'middle'
        });
        element.appendChild(img);
      }
      const label = document.createElement('span');
      label.textContent = text;
      label.style.verticalAlign = 'middle';
      element.appendChild(label);
    }
    function buildLink(tracker, idSuffix, href, title, opensRelease = false) {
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
    function buildButton(tracker, query, idSuffix) {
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
    function updateReleaseButtons(container, links) {
      for (const tracker of TRACKERS) {
        const href = links.get(tracker.id);
        if (!href) {
          continue;
        }
        const button = container.querySelector(`#${tracker.id}_release`);
        button?.replaceWith(buildLink(tracker, 'release', href, `Open release on ${tracker.name} (opens in a new tab)`, true));
      }
    }
    function buildGroup(group, release) {
      const container = document.createElement('div');
      Object.assign(container.style, {
        border: '1px solid rgba(0, 0, 0, 0.15)',
        borderRadius: '4px',
        padding: '6px 8px'
      });
      const caption = document.createElement('div');
      caption.textContent = group.caption;
      Object.assign(caption.style, {
        fontSize: '10px',
        fontWeight: 'bold',
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
        opacity: '0.6',
        marginBottom: '5px'
      });
      container.appendChild(caption);
      const query = group.buildQuery(release);
      for (const tracker of TRACKERS) {
        container.appendChild(buildButton(tracker, query, group.idSuffix));
      }
      return container;
    }
    function buildSearchGroups(release) {
      const groupsRow = document.createElement('div');
      Object.assign(groupsRow.style, {
        display: 'flex',
        flexWrap: 'wrap',
        gap: '6px',
        alignItems: 'flex-start'
      });
      for (const group of GROUPS) {
        groupsRow.appendChild(buildGroup(group, release));
      }
      return groupsRow;
    }

    const API_URL = 'https://api.new-team.me/api/v1/bandcamp/release-links';
    const CACHE_PREFIX = 'bandcamp-search:cms-links:v1:';
    const LINKS_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
    const EMPTY_CACHE_TTL_MS = 5 * 60 * 1000;
    function isLinkList(value) {
      return Array.isArray(value) && value.every(link => typeof link === 'string');
    }
    function readCachedLinks(key, storageName) {
      try {
        const raw = window[storageName].getItem(key);
        if (raw === null) {
          return undefined;
        }
        const cached = JSON.parse(raw);
        if (typeof cached === 'object' && cached !== null && 'expiresAt' in cached && typeof cached.expiresAt === 'number' && cached.expiresAt > Date.now() && 'links' in cached && isLinkList(cached.links)) {
          return cached.links;
        }
      } catch {
        // A storage error or invalid entry can fall back to a live lookup.
      }
      return undefined;
    }
    function cacheLinks(key, links) {
      const ttl = links.length ? LINKS_CACHE_TTL_MS : EMPTY_CACHE_TTL_MS;
      try {
        const storage = links.length ? window.localStorage : window.sessionStorage;
        storage.setItem(key, JSON.stringify({
          links,
          expiresAt: Date.now() + ttl
        }));
      } catch {
        // The current page can use the result even when storage is unavailable.
      }
      return links;
    }
    function requestReleaseLinks(externalUrl) {
      const url = new URL(API_URL);
      url.searchParams.set('externalUrl', externalUrl);
      return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: 'GET',
          url: url.href,
          anonymous: true,
          headers: {
            Accept: 'application/json'
          },
          timeout: 15_000,
          onload: response => {
            if (response.status < 200 || response.status >= 300) {
              reject(new Error(`CMS API request failed with HTTP ${response.status}.`));
              return;
            }
            try {
              const responseText = typeof response.responseText === 'string' ? response.responseText : '';
              const payload = JSON.parse(responseText);
              if (typeof payload !== 'object' || payload === null || !('data' in payload)) {
                throw new Error('The CMS API returned an unexpected response.');
              }
              const links = payload.data;
              if (links === null || isLinkList(links)) {
                resolve(links);
              } else {
                reject(new Error('The CMS API returned invalid release links.'));
              }
            } catch (error) {
              reject(error);
            }
          },
          onerror: () => reject(new Error('The CMS API request failed.')),
          onabort: () => reject(new Error('The CMS API request was aborted.')),
          ontimeout: () => reject(new Error('The CMS API request timed out.'))
        });
      });
    }
    function cleanReleaseUrl(url) {
      url.search = '';
      url.hash = '';
      return url.href;
    }
    async function lookupBandcampRelease() {
      const page = new URL(window.location.href);
      const canonical = document.querySelector('link[rel="canonical"]')?.href;
      const canonicalUrl = canonical ? URL.parse(canonical) : null;
      const pageUrl = cleanReleaseUrl(page);
      const urls = new Set([pageUrl]);
      if (canonicalUrl && ['https:', 'http:'].includes(canonicalUrl.protocol) && /^\/(album|track)\/[^/]+/u.test(canonicalUrl.pathname) && canonicalUrl.pathname.split('/')[1] === page.pathname.split('/')[1]) {
        urls.add(cleanReleaseUrl(canonicalUrl));
      }
      const cacheKey = CACHE_PREFIX + pageUrl;
      const cached = readCachedLinks(cacheKey, 'localStorage') ?? readCachedLinks(cacheKey, 'sessionStorage');
      if (cached) {
        return cached;
      }
      for (const url of urls) {
        const links = await requestReleaseLinks(url);
        if (links) {
          return cacheLinks(cacheKey, links);
        }
      }
      return cacheLinks(cacheKey, []);
    }
    function getTrackerReleaseLinks(externalLinks) {
      const links = new Map();
      for (const link of externalLinks) {
        const url = URL.parse(link);
        if (!url || !['https:', 'http:'].includes(url.protocol)) {
          continue;
        }
        const host = url.hostname.replace(/^www\./u, '');
        const tracker = TRACKERS.find(({
          releaseHosts
        }) => releaseHosts?.includes(host));
        if (tracker && !links.has(tracker.id)) {
          links.set(tracker.id, url.href);
        }
      }
      return links;
    }

    function getBandcampWindow() {
      /* oxlint-disable-next-line no-global-assign */
      if (typeof unsafeWindow === 'undefined') {
        return window;
      }
      return unsafeWindow;
    }
    function getReleaseData() {
      const pageWindow = getBandcampWindow();
      const tralbum = pageWindow.TralbumData;
      const mobile = pageWindow.TralbumJSONLD;
      const artist = tralbum?.artist ?? mobile?.byArtist?.name ?? '';
      const title = tralbum?.current?.title ?? mobile?.name ?? '';
      if (!artist || !title) {
        return null;
      }
      return {
        artist: artist.trim(),
        title: title.trim()
      };
    }

    const CONTAINER_ID = 'bc_tracker_search';
    function insertButton(release) {
      // don't insert on non-release pages
      const anchor = document.querySelector('div.trackView');
      if (!anchor) {
        return null;
      }

      // if the our UI already exists, return early
      if (document.getElementById(CONTAINER_ID)) {
        return null;
      }

      // Prepare our UI element
      const wrapper = document.createElement('div');
      wrapper.id = CONTAINER_ID;
      wrapper.style.marginBlock = '24px';
      const header = document.createElement('div');
      header.textContent = 'Search';
      Object.assign(header.style, {
        fontSize: '16px',
        fontWeight: 'bold',
        marginBottom: '6px'
      });
      wrapper.appendChild(header);
      wrapper.appendChild(buildSearchGroups(release));

      // Insert it
      anchor.insertAdjacentElement('beforebegin', wrapper);
      return wrapper;
    }

    function init() {
      const release = getReleaseData();
      if (!release) {
        return;
      }
      const buttons = insertButton(release);
      if (!buttons) {
        return;
      }
      void lookupBandcampRelease().then(links => updateReleaseButtons(buttons, getTrackerReleaseLinks(links))).catch(error => console.warn('Bandcamp Search CMS lookup failed.', error));
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }

})();
