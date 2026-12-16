// ==UserScript==
// @name         CMS Release Linker
// @description  Shows CMS release links on RuTracker, New-Team, Orpheus, and Redacted.
// @version      2026.12.16.1
// @author       
// @namespace    https://github.com/augmente000/nt-userscripts
// @downloadURL  https://raw.githubusercontent.com/augmente000/nt-userscripts/dist/cms-release-linker.user.js
// @updateURL    https://raw.githubusercontent.com/augmente000/nt-userscripts/dist/cms-release-linker.user.js
// @match        https://rutracker.org/forum/viewtopic.php*
// @match        https://new-team.org/viewtopic.php*
// @match        https://new-team.me/viewtopic.php*
// @match        https://orpheus.network/torrents.php*
// @match        https://redacted.sh/torrents.php*
// @connect      api.new-team.me
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @run-at       document-idle
// @icon         https://raw.githubusercontent.com/augmente000/nt-userscripts/master/src/assets/cms-logo.svg
// ==/UserScript==

(function () {
    'use strict';

    const API_URL = 'https://api.new-team.me/api/v1/releases';
    function isRecord(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    }
    class ApiAuthenticationError extends Error {}
    function lookupCmsRelease(externalUrl, token) {
      const url = new URL(API_URL);
      url.searchParams.set('externalUrl', externalUrl);
      return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: 'GET',
          url: url.href,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json'
          },
          responseType: 'text',
          timeout: 30_000,
          onload: response => {
            if (response.status === 401 || response.status === 403) {
              reject(new ApiAuthenticationError('The CMS API rejected the saved token.'));
              return;
            }
            if (response.status < 200 || response.status >= 300) {
              reject(new Error(`CMS API request failed with HTTP ${response.status}.`));
              return;
            }
            try {
              const responseText = typeof response.responseText === 'string' ? response.responseText : '';
              const payload = JSON.parse(responseText);
              if (!isRecord(payload) || !Array.isArray(payload['data'])) {
                throw new Error('The CMS API returned an unexpected response.');
              }
              const firstRelease = payload['data'][0];
              if (firstRelease === undefined) {
                resolve(null);
                return;
              }
              if (!isRecord(firstRelease) || typeof firstRelease['id'] !== 'string') {
                throw new Error('The CMS API returned a release without an id.');
              }
              resolve({
                id: firstRelease['id']
              });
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

    const CACHE_KEY = 'cms-release-linker-v1';
    const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
    function readReleaseCache() {
      try {
        const stored = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
        if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) {
          return {};
        }
        const cutoff = Date.now() - MAX_AGE_MS;
        return Object.fromEntries(Object.entries(stored).filter(entry => {
          const value = entry[1];
          return typeof value?.id === 'string' && value.id.length > 0 && typeof value.timestamp === 'number' && value.timestamp > cutoff;
        }));
      } catch {
        return {};
      }
    }
    function cacheRelease(url, id) {
      // Read the latest snapshot so lookups in another tab can also populate the cache.
      const cache = readReleaseCache();
      cache[url] = {
        id,
        timestamp: Date.now()
      };
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
      } catch {
        // Lookups and links still work when local storage is unavailable or full.
      }
    }

    const INDICATOR_CLASS = 'cms-release-linker-indicator';
    const CMS_RELEASE_URL = 'https://cms.new-team.me/releases';
    const CMS_LOGO_URL = 'https://raw.githubusercontent.com/augmente000/nt-userscripts/master/src/assets/cms-logo.svg';
    function createIndicator() {
      const indicator = document.createElement('span');
      indicator.className = INDICATOR_CLASS;
      return indicator;
    }
    function resetIndicator(indicator) {
      indicator.replaceChildren();
      indicator.removeAttribute('data-status');
      indicator.removeAttribute('role');
      indicator.removeAttribute('aria-label');
      indicator.removeAttribute('title');
    }
    function showLookupStatus(indicator, error) {
      resetIndicator(indicator);
      const message = error ?? 'Looking up this release in the CMS';
      indicator.dataset['status'] = error ? 'error' : 'loading';
      indicator.setAttribute('role', error ? 'img' : 'status');
      indicator.setAttribute('aria-label', message);
      indicator.title = message;
    }
    function showSearchButton(indicator) {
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
    function showReleaseLink(indicator, id) {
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
    function installStyles() {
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

    const TOKEN_KEY = 'cmsReleaseLinkerApiToken';
    function showReleaseLookups(targets) {
      if (targets.length === 0) {
        return;
      }
      installStyles();
      const lookups = targets.map(({
        url,
        mount
      }) => {
        const indicator = createIndicator();
        mount(indicator);
        return {
          url,
          indicator
        };
      });
      let generation = 0;
      function editToken() {
        const token = window.prompt('Enter your CMS API token:')?.trim() ?? '';
        if (token) {
          GM_setValue(TOKEN_KEY, token);
        }
        return token;
      }
      async function update(token) {
        const activeGeneration = ++generation;
        const cache = readReleaseCache();
        const pending = lookups.filter(({
          url,
          indicator
        }) => {
          const cached = cache[url];
          if (cached) {
            showReleaseLink(indicator, cached.id);
            return false;
          }
          showLookupStatus(indicator);
          return true;
        });
        if (!pending.length) {
          return;
        }
        const apiToken = token || editToken();
        let unavailable = apiToken ? '' : 'Set a CMS API token in the userscript menu to look up this release.';
        for (const {
          url,
          indicator
        } of pending) {
          if (unavailable) {
            showLookupStatus(indicator, unavailable);
            continue;
          }
          try {
            const release = await lookupCmsRelease(url, apiToken);
            if (activeGeneration !== generation) {
              return;
            }
            if (release) {
              cacheRelease(url, release.id);
              showReleaseLink(indicator, release.id);
            } else {
              showSearchButton(indicator);
            }
          } catch (error) {
            if (activeGeneration !== generation) {
              return;
            }
            if (error instanceof ApiAuthenticationError) {
              unavailable = 'The CMS API rejected the token. Use the userscript menu to update it.';
            }
            showLookupStatus(indicator, unavailable || 'CMS release lookup failed.');
          }
        }
      }
      GM_registerMenuCommand('Edit CMS API token', () => {
        const token = editToken();
        if (token) {
          void update(token);
        }
      });
      void update(GM_getValue(TOKEN_KEY, '').trim());
    }

    function findTopic(selector) {
      const title = document.querySelector(`${selector}[href]`);
      if (!title) {
        return undefined;
      }
      const id = new URL(title.href).searchParams.get('t');
      if (id && /^[1-9]\d*$/.test(id)) {
        return {
          title,
          id
        };
      }
      return undefined;
    }

    const TITLE_SELECTOR = 'a#title.tt-text';
    function runNewTeam() {
      const topic = findTopic(`h1.maintitle ${TITLE_SELECTOR}`);
      const heading = topic?.title.parentElement;
      if (!topic || !heading) {
        return;
      }
      showReleaseLookups([{
        url: `https://new-team.org/viewtopic.php?t=${topic.id}`,
        mount(indicator) {
          topic.title.after(indicator);

          // The title editor saves and restores the contents of the heading as HTML.
          new MutationObserver(() => {
            const title = heading.querySelector(TITLE_SELECTOR);
            if (title && title.nextElementSibling !== indicator) {
              heading.querySelector(`.${INDICATOR_CLASS}`)?.remove();
              title.after(indicator);
            }
          }).observe(heading, {
            childList: true
          });
        }
      }]);
    }

    function showTorrentLookups(actionSelector) {
      const targets = [];
      const rows = document.querySelectorAll('#torrent_details tr.torrent_row');
      for (const row of rows) {
        const actions = row.querySelector(actionSelector);
        const permalink = Array.from(actions?.querySelectorAll('a[href]') ?? []).find(link => link.textContent.trim() === 'PL');
        if (!actions || !permalink) {
          continue;
        }
        const torrentId = new URL(permalink.href).searchParams.get('torrentid');
        if (torrentId && /^[1-9]\d*$/.test(torrentId)) {
          targets.push({
            url: `${window.location.origin}/torrents.php?torrentid=${torrentId}`,
            mount: indicator => actions.before(indicator)
          });
        }
      }
      showReleaseLookups(targets);
    }

    function runOrpheus() {
      showTorrentLookups('td.td_info .torrent_links_block');
    }

    function runRedacted() {
      showTorrentLookups('td .torrent_action_buttons');
    }

    function runRuTracker() {
      const topic = findTopic('h1.maintitle a#topic-title');
      if (!topic) {
        return;
      }
      showReleaseLookups([{
        url: `https://rutracker.org/forum/viewtopic.php?t=${topic.id}`,
        mount: indicator => topic.title.after(indicator)
      }]);
    }

    switch (window.location.hostname) {
      case 'rutracker.org':
        runRuTracker();
        break;
      case 'new-team.org':
      case 'new-team.me':
        runNewTeam();
        break;
      case 'orpheus.network':
        runOrpheus();
        break;
      case 'redacted.sh':
        runRedacted();
        break;
    }

})();
