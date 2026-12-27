# AGENTS.md: Meet Emoji Plus

Context for AI coding agents (and humans) working on this repo. Read this before changing
anything. `CLAUDE.md` points here; the skills in `.claude/skills/` hold step-by-step procedures.

## What this is

A Chrome extension (Manifest V3) that lets anyone, including free Google accounts, send
**any emoji as a real Google Meet reaction** (the kind that floats up for everyone in the
call). Meet's own picker only offers ~9 emojis unless the account is on certain paid
Workspace plans.

UI: a **+ button** right after Meet's own reaction buttons opens a picker (1,900+ emojis,
search, categories, skin tones, recents, an ✨ "Animated in Meet" tab). `Alt+E` also opens it.

## How it works (the important, non-obvious part)

All of this was found by reverse-engineering Meet in live calls (Dec 2026). Meet is
undocumented and can change at any time; re-verify with the `meet-internals` skill.

### Sending reactions
- Meet sends reactions over a **WebRTC data channel labelled `reactions`**.
- The message is a small protobuf. For 👍 (`f09f918d` in UTF-8) the bytes are
  `0a 0e 0a 0c 08 01 12 08 0a 06 0a 04 f0 9f 91 8d`, i.e. nested length-delimited fields:
  `0a{ 0a{ 08 01, 12{ 0a{ 0a{ <utf8 emoji> } } } } }`.
  `reactions-main.js` → `encodeReaction()` builds this for any string (varint lengths).
- The server acks every message with `0a 08 12 06 08 01 12 00 1a 00`, also for emojis
  outside Meet's set, and **passes any emoji through to other participants**, even from
  free accounts (verified with a second person in the call).
- Plain text also goes through and is shown to others as **dark text on Meet's grey bubble**.
  Up to **6 characters** is readable ("thanks" was the longest readable test); longer text
  breaks. The picker's message box sends text reactions up to 6 characters (since v2.2.0).
- Your own reaction sent this way is **not** echoed back to your screen. Meet draws your own
  reactions locally on click, so the extension draws its own float (see below).
- Meet does **not** read `button[data-emoji]` at click time (it's bound at render), so
  editing that attribute can't be used to send custom emojis.

### Finding the channel
`reactions-main.js` runs in the page's **MAIN world at `document_start`** and patches
`RTCPeerConnection.prototype.createDataChannel`, wraps the `RTCPeerConnection` constructor
(to catch `datachannel` events), and patches `RTCDataChannel.prototype.send` as a fallback,
remembering the channel whose `label === 'reactions'`. `content.js` (isolated world) talks
to it with `window.postMessage` (`source: 'mep-content'` → `'mep-main'`).
If no channel is found, the emoji is sent in **chat** instead (with a toast).

### How Meet draws a reaction (and how we copy it)
- Floating reactions live in `div.hcgJqc` (jsname `YQuObe`). Each one is
  `<span class="lm96bb" style="left: N%">` → `div.sc3hwc.MAAm8b.tz4VPc` (font-size 1.35em) →
  `<html-blob><div><img class="RGrnrd"></div></html-blob>` + `div.qP0XIc.eZl2wd.P1f6X.oANfwd`
  ("You" / name label).
- Animation is JS (`element.animate`), not CSS: keyframes
  `translate(0%,100%)` → `{offset:.75, opacity:1}` → `translate(0,0) + opacity 0`,
  duration random **~2.2–3.0 s**, easing `steps(round(duration*30/1000), jump-none)` (30 fps),
  random `left` 0–100%.
- Images: `https://fonts.gstatic.com/s/e/notoemoji/<version>/<codepoints>/512.webp` when the
  emoji is in Google's **Noto Animated Emoji** set (~880; list at
  `googlefonts.github.io/noto-emoji-animation/data/api.json`), otherwise a still `128.png`.
  Version (e.g. `17.0`) is read from Meet's own `img[src*="/notoemoji/"]`. Codepoints are hex
  joined by `_` with `fe0f` removed. No image exists for plain text, so the receiver shows text.
- Because the URL is always built from the emoji on Google's server, **custom stickers/GIFs
  are impossible** through reactions.
- `content.js` → `meetFloat()` recreates that exact DOM inside Meet's layer (so Meet's CSS
  applies) and preloads the image first. Class names are obfuscated and may change; if
  `div.hcgJqc` isn't found it falls back to `simpleFloat()`.

### The + button
- Meet's reaction row is `div.kHVWGc` (sized to its 9 emojis, overflow hidden), each emoji
  `button[data-emoji]` wrapped in its own span/divs. Meet re-renders this row with
  incremental DOM and **deletes any element it didn't create**, so nothing can be injected
  inside it.
- The + is therefore drawn in the extension's **own shadow-DOM layer**, `position: fixed`,
  placed at `row.right + 4px` and matched to the last emoji button's size, tracked with
  `requestAnimationFrame` while the bar is visible (polled every 250 ms otherwise).

### Controlling the presented tab's video (since v2.3.0, issue #14)
- Flow: `present-main.js` (MAIN world) wraps `getDisplayMedia` → `present.js` (bar, keys) →
  `background.js` → `media-tab.js` (injected only into the shared tab, all frames).
- **Finding the tab:** Chrome doesn't tell extensions which tab is shared, and the track label
  can't be mapped to a tab ID. `background.js` calls `setCaptureHandleConfig` with `mep-<tabId>`
  in open tabs (the active tab of each window first, the rest 700 ms later); the shared one's
  handle shows up in Meet via `track.getCaptureHandle()` / `capturehandlechange`. The others
  are cleared. A handle of `null` later means the tab navigated or was swapped: probe again.
- Google Docs/Sheets/Slides use capture handles themselves, so `docs.google.com` is never
  touched.
- **Netflix:** scripted seeking breaks its player, so `CAN_SEEK` is false there: no seek buttons,
  and the arrows go to Meet. Play/pause and its own buttons are fine.
- **Skip button (S, since v2.4.0):** `findSkip()` in `media-tab.js` looks for the site's own button.
  `KNOWN` has Netflix (`data-uia`) and YouTube (`ytp-…`) selectors, which work in any language;
  other sites are matched by exact English text on a visible button on top of the video. "Next
  Episode" by text only counts in the last 15%, because some players always show it. It only ever
  presses a button on the user's key press or click, never by itself.
- **Website access is optional** (`optional_host_permissions`), requested by a click in Meet.
  Never move it to `host_permissions`: Chrome would disable the extension for every existing
  user until they accept.
- **Local files** (`file://`) need the optional `file:///*` origin *and* Chrome's "Allow access to
  file URLs" switch, which only the user can turn on (off for store installs, on for unpacked).
  Requesting `file:///*` while it is off makes the whole `permissions.request` fail, so it is only
  added when `isAllowedFileSchemeAccess()` is true. Without access the tab's URL is hidden, so
  `checkFiles()` guesses: nothing matched and some tab can't be read. Turning the switch on
  restarts the extension, so Meet must be refreshed.
- State is in `chrome.storage.session` (service workers get stopped); messages are handled in
  order per Meet tab (`inOrder`).
- `track.stop()` fires no event, so the end of a share is polled; clones count as the same share.
- Keys: ←/→, K and S, only while the bar is shown and there is something to do (S needs a skip
  button on screen). `busy()` lists when they are ignored. K, not
  Space, because Meet can use Space for push-to-talk.

### Other gotchas
- Meet enforces **Trusted Types**: `innerHTML` throws in the page's main world. The content
  script's isolated world is exempt, but build anything added to Meet's DOM with DOM APIs
  (`createElement`, `createElementNS` for SVG).
- Picker section titles are `position: sticky`; a stuck element's `offsetTop` reports its
  stuck position. Scroll/highlight logic measures the **grid after the title** instead
  (`sectionTop()`). This caused "tabs to the left of the selected tab don't work".
- Meet's keyboard shortcuts would fire while typing in the picker, so key events are
  stopped at the panel.
- The picker is compact (`PANEL_W`×`PANEL_H` = 300×384, 7-wide grid) so it covers less
  of a shared screen. Quick text chips sit above the message box; settings are behind
  the ⚙ (`.gear` → `.settings`). Hovering an animated emoji swaps in Meet's `512.webp`
  animation (`notoUrl`) once it loads; `glyph(b)` reads the emoji while it shows.
- Chat fallback finds Meet's chat by aria-labels (`Chat with everyone`, `Send a message`…),
  restores any draft, and closes chat again if it opened it ("Auto-close chat").

## Repo layout
| Path | Purpose |
|---|---|
| `manifest.json` | MV3 manifest. Content scripts on `https://meet.google.com/*`: `reactions-main.js` + `present-main.js` (MAIN world, `document_start`) and `emoji-data.js` + `content.js` + `present.js` (isolated, `document_idle`). Permissions: `storage`, `scripting`; optional: all websites and local files. |
| `reactions-main.js` | Finds the `reactions` channel, encodes and sends reaction messages. |
| `content.js` | Picker UI (shadow DOM), + button, Meet-style float, chat fallback, settings in `chrome.storage.local`. |
| `present-main.js`, `present.js`, `background.js`, `media-tab.js` | Controls for the presented tab's video (see above). |
| `emoji-data.js` | Generated from npm `unicode-emoji-json` (MIT): groups of `[emoji, name, skinToneSupport]`. |
| `icons/` | 16/48/128 extension icons (rendered by `scripts/store-assets/render.py`). |
| `tests/` | Mock Meet pages + `run_tests.py` (Playwright end-to-end suite); `test_present.py` loads the real extension and really shares a tab. |
| `scripts/build.sh` | Builds `dist/meet-emoji-plus-<version>.zip` (runtime files only). |
| `scripts/publish_cws.py` | Uploads a zip to the Chrome Web Store API v2 and submits for review. |
| `scripts/store-assets/` | Renders store images and icons (one command). |
| `store-assets/` | Store icon, promo tiles, screenshots. |
| `.github/workflows/` | `ci.yml` (every push/PR), `release.yml` (version tags → GitHub Release) and `publish.yml` (manual: store upload). |
| `PRIVACY.md` | Privacy policy used by the store listing and the OAuth consent screen. |
| `STORE_LISTING.md` | All Chrome Web Store dashboard fields (description, privacy answers, test instructions). |

## Commands
```
python tests/run_tests.py                 # e2e tests (pip install playwright; playwright install chromium)
python tests/test_present.py              # presented-tab controls (SCREENSHOTS=<folder> saves pictures)
bash scripts/build.sh                     # store zip in dist/
python scripts/store-assets/render.py     # re-render store images + icons (needs Noto Color Emoji + Inter fonts)
node --check content.js                   # quick syntax check
```
Set `CHROME_PATH` to use a specific Chromium for the Python scripts.

## Branches and releases
- **`main` = what ships** to the Chrome Web Store. Keep it releasable.
- **`feature/text-reactions`** held the message box (emoji queue with Shift+click, **text
  reactions up to 6 characters** with a counter, longer text sent to chat) until the owner
  rolled it out in v2.2.0. It is merged into `main` and no longer needs syncing.
- **Every change goes through a PR.** Never commit or push directly to `main`: work on a
  branch, open a PR to `main`, and let the owner review and merge.
- Bump `manifest.json` `version` for every user-visible change.
- Release: Actions > **Release** > Run workflow on `main` (tags `v<manifest version>` itself;
  agent sessions may not be able to push tags), or push tag `vX.Y.Z` matching the manifest →
  `release.yml` reruns CI, creates a GitHub
  Release with the zip. It never publishes. Publishing is a separate, manual workflow:
  Actions > **Publish to Chrome Web Store** (`publish.yml`, `workflow_dispatch` with the tag
  and `DEFAULT_PUBLISH`/`STAGED_PUBLISH`) uploads that release's zip. Secrets live in the
  **`chrome-web-store`** environment: `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`, `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`.
- The Chrome Web Store API can't create an item: the first version is uploaded by hand.
- Live on the Chrome Web Store since v2.1.5 (Dec 2026):
  https://chromewebstore.google.com/detail/meet-emoji-plus/mhgapnbdladkacekbpgholepbkpbmajc
- Store limits on `manifest.json`: `description` ≤ 132 characters, `name` ≤ 75. CI and
  `scripts/build.sh` enforce both (an upload with a longer description is rejected).
- OAuth for the store API comes from Google Cloud project **`meet-emoji-plus`** (OAuth client
  "GitHub Actions publisher", consent screen "Meet Emoji Plus Publisher", **In production** so
  refresh tokens don't expire after 7 days). Refresh tokens come from OAuth Playground.

## Product decisions (from the owner)
- Look and feel must match Meet's own reactions exactly (button placement, float, timing).
- No blue "animated" dot on emojis (removed); the ✨ tab stays.
- Text reactions: max 6 characters; dark-text-on-grey styling on receivers can't be changed.
- Monetization: a small optional "☕ Support" link to `buymeacoffee.com/shubhampal98` in the
  picker footer, README and `.github/FUNDING.yml`. Never pop up, nag or gate features.
- Publisher declared **non-trader** in the Chrome Web Store (free hobby extension).
- The store name stays **Meet Emoji Plus**. A rename to "Emoji Plus for Google Meet" (to stay
  clearer of Google's trademark guidelines) was offered and declined; don't propose it again
  unless the store rejects the name.
- Repo is public on GitHub (`shubhampal98/meet-emoji-plus`).

## Rules for agents
- Run `python tests/run_tests.py` and `python tests/test_present.py` before every commit; all checks must pass. Add a test for
  each behaviour change.
- Never publish to the Chrome Web Store, run the publish workflow, push tags or merge PRs unless
  the owner explicitly asks.
- Never put real credentials in the repo, commits, logs or chat. Secrets are entered by the
  owner in GitHub's UI.
- When testing in Meet, use a **new tab with a new test meeting** (mic and camera off); never
  run scripts in a tab where the owner is in a real call.
- Chrome blocks extensions (including browser-automation extensions) from Chrome Web Store
  pages: the owner has to do store dashboard steps; ask for screenshots.
- Store images: no Google logos or branding, no copyrighted stills, no trademarked game
  names; screenshots must show the real extension UI (render with `scripts/store-assets`).
- Commit messages end with the co-author/session attribution lines the environment provides.
