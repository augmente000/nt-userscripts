# Scripts

## New-Team Radikal Wayback

Install [the built userscript](dist/new-team-radikal-wayback.user.js) in Tampermonkey to check Radikal image `src` URLs on New-Team topic pages. Each image gets a small control in its top-right corner: ⌛ queued, a spinning ring while checking or downloading, ↓ to download an archived image, ∅ for no capture, or ⚠ to retry a failed lookup or download. A collapsible, scrollable panel lists all detected Radikal image URLs and their current status, with archive links and download or retry buttons where available.

Matches and misses are stored persistently in userscript storage with no expiry. Duplicate URLs share one lookup and one panel entry; requests run sequentially with at least one second after each response. On browsers with Web Locks, tabs on the same forum origin share the queue lock. Network errors are not cached. Downloads validate and decode the response from Wayback's raw capture URL, then save the local image bytes using the browser's download settings. Download failures appear in the same panel entry, which provides a retry button and an archive link for manual saving.

Run the lookup regression tests with `node --test tests/radikal-wayback.test.mjs`.

## Flac Downloader — Unblock

A userscript for `flacdownloader.com` that stops the saved site's WM-Shield anti-adblock checks before they start. It blocks the recurring popup's restoration observer, timer, and focus trap, and prevents the interaction-triggered Google ad loader from starting. A fallback removes recognized closed-shadow popup hosts and releases their scroll/visibility locks.

The hooks target the captured detector's callback signatures and leave ordinary app timers, observers, focus events, and verification widgets working. Tests run the captured detector in a simulated DOM, including its popup recreation and body-hiding behavior. This is verified against the saved November 1, 2026 code; site changes may require updates. Server availability and download verification still apply.

Run its regression tests with:

```sh
node --test --test-isolation=none tests/flacdownloader-unblock.test.mjs
```

## RuTracker New-Team Logchecker

A userscript for RuTracker topic pages that checks EAC, XLD, dBpoweramp, and whippy/whipper CD rip logs with the New-Team logchecker when their spoilers are expanded.

## Bandcamp Collection Downloader

A userscript for saving free or purchased Bandcamp releases in lossless FLAC format.

The script adds **Download All** to artist root and `/music` pages, and **Download** to individual album and track pages. It supports:

- direct free downloads;
- downloads previously authorized by email for the artist or label;
- email-gated free/name-your-price downloads, using a temporary Guerrilla Mail inbox with automatic [Mail.tm](https://mail.tm/) fallback;
- releases in the logged-in Bandcamp user's collection.

If a temporary mail provider fails to create or read the inbox, Bandcamp rejects the address, or receives no download email within three minutes, the script tries the next provider and requests the email again. Failed providers are skipped for the rest of that download queue. No API key setup is required.

The script reuses Bandcamp's existing `payments` browser cookie, including authorization from manual downloads. After following a temporary-mail download link, it saves Bandcamp's signed cookie with the original domain and expiration. Queued releases from the same artist wait for the first confirmation and check for authorization again before requesting another email. Bandcamp currently sets this cookie to expire after about 60 hours; a new email may be needed after expiration. See [download authorization troubleshooting](docs/bandcamp-download-authorization.md).

Albums use Bandcamp's zipped FLAC download. Standalone tracks are saved as a ZIP containing the FLAC and cover artwork. Discography downloads run with at most three active releases, and a compact floating panel shows progress and can stop the active queue. Paid releases outside the user's collection are skipped.

### Screenshots

| Floating panel                                                                      | Release download                                                                 |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| ![Bandcamp Collection Downloader floating panel](docs/bcd-img1-floating-bubble.png) | ![Download button on a Bandcamp release page](docs/bcd-img2-download-button.png) |

| Download in progress                                                             | Download finished                                                          |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| ![Bandcamp release download in progress](docs/bcd-img3-download-in-progress.png) | ![Bandcamp release download finished](docs/bcd-img4-download-finished.png) |

| Collection download                                                                    | Collection in progress                                                                         | Collection stopped                                                                           |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| ![Download All button on a Bandcamp music page](docs/bcd-img5-download-collection.png) | ![Bandcamp collection download in progress](docs/bcd-img6-download-collection-in-progress.png) | ![Stopped Bandcamp collection download queue](docs/bcd-img7-download-collection-stopped.png) |

---

# Development

Install dependencies:

```sh
pnpm install
```

Build the userscript:

```sh
pnpm run build
```

Watch and rebuild while developing:

```sh
pnpm start
```

The built userscript is written to:

```text
dist/collection_downloader.user.js
```

## Checks

```sh
pnpm run type-check
pnpm run format:check
```
