# Meet Emoji Plus

Send any of 1,900+ emojis as a real Google Meet reaction, the kind that floats up
for everyone in the call, even on a free Google account.

## Install
**[Get it on the Chrome Web Store](https://chromewebstore.google.com/detail/meet-emoji-plus/mhgapnbdladkacekbpgholepbkpbmajc)**
(works in Chrome, Edge and Brave). Refresh any open Google Meet tab after installing.

### From source
1. Clone this repo (or download it as a ZIP and unzip it).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the repo folder.
4. Refresh any open Google Meet tab (it must load after the extension).

To update after pulling changes, click the reload icon on the extension in
`chrome://extensions`, then refresh Meet.

## Use
- Open Meet's reactions bar (the smiley button in the bottom toolbar). A **+** now sits
  right after Meet's own emojis. Click it to open the picker, or press **Alt+E** anytime.
- **Click** an emoji to send it as a reaction.
- **Shift+click** several, then Send, to fire them one after another.
- **Text reactions:** type up to 6 characters (e.g. "lol", "brb", "+1", "thanks")
  in the box at the bottom and press Send, or tap a quick chip (lol, +1, gg, brb, wow,
  nice). It floats up like a reaction.
  Longer text won't fit Meet's reaction bubble, so the button switches to "To chat".
  Others see text reactions as dark text on Meet's grey bubble; Meet picks that
  styling and it can't be changed from here.
- Search by name ("rocket", "fire", "heart eyes"); Enter sends the top result.
- The ✋ button sets skin tone. Recently used emojis appear at the top.
- The ✨ tab lists every emoji that **animates** in Meet. Hovering one plays Meet's own
  animation for it, like Meet's built-in reactions do.
- The picker is compact (300×384) so it covers little of a shared screen.

### Control the video you are presenting
Present a Chrome tab with a video, go back to the Meet tab, and control it from there:
- **← / →** go 5 seconds back or forward, **K** plays or pauses.
- **S** presses the site's own skip button while it's on screen: Skip Intro, Skip Recap, Skip
  Credits, Next Episode or Skip Ad. The bar shows that button too.
- A small bar has the same controls and shows the time. Drag it anywhere; it stays there.
- The keys are left alone while you type, or while the picker or a Meet menu is open.
- The first time, a small bar in Meet asks for access to websites, which is needed to find
  and control the shared tab. It's optional: reactions work without it. You can take it back
  in `chrome://extensions` > Meet Emoji Plus > Details.

**Video files from your computer** (tabs starting with `file://`) also work, but Chrome keeps
them hidden from extensions until you turn on **Allow access to file URLs** in
`chrome://extensions` > Meet Emoji Plus > Details. Refresh Meet afterwards. If you share a
video file without it, a small bar in Meet takes you to that page.

It only works for a shared **Chrome tab** (not a window or the whole screen), and not on
Google Docs, Sheets and Slides. On Netflix, play/pause and skip buttons work but the arrow keys
don't, because its player breaks when an extension seeks. YouTube may ignore the Skip Ad click.
On sites other than Netflix and YouTube, skip buttons are recognised in English only.

Settings, behind the ⚙ button at the bottom of the picker:
- **Send as a real reaction**: on = real reaction; off = send in chat instead.
- **Show my own reactions**: Meet doesn't show you your own reactions sent this way, so the
  extension plays one on your screen using Meet's own reaction layer, styles and
  animation (same keyframes, 2.2–3s random duration, 30fps steps, random position,
  "You" label). Others see Meet's real reaction.
- **Close chat after sending**: for chat mode, closes the chat panel after sending.
- **Control the video I present**: the keys and bar described above.

## How it works
Meet sends reactions over a WebRTC data channel named "reactions" with a small
protobuf message containing the emoji. The extension catches that channel when
Meet creates it (`reactions-main.js`) and sends the same message with the emoji
you pick. Google's servers pass any emoji through to other participants.

If the channel can't be found (e.g. the Meet tab was open before you installed
the extension), it falls back to sending the emoji in chat, then refresh Meet.

For the presented video, Chrome doesn't say which tab is being shared. So when you share one,
the extension gives your open tabs a temporary ID (a
[capture handle](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/setCaptureHandleConfig)),
sees which ID turns up on Meet's side, and clears the rest. Only that tab then gets the small
script that plays, pauses and seeks its video.

## Which emojis animate
Meet draws each reaction from Google's Noto emoji images, at
fonts.gstatic.com/s/e/notoemoji/<version>/<emoji code>/512.webp. Emojis in Google's
Noto Animated Emoji set (about 880) play an animation; all others show a still image.
The extension downloads that list from googlefonts.github.io/noto-emoji-animation
(cached for a week) for the ✨ tab. Meet's own list can differ slightly.

Custom stickers or GIFs can't be sent as reactions: everyone's Meet builds the image
address from the emoji itself, always on Google's server, so there's no way to point
it at your own image.

## If Meet changes its page
The + button is drawn by the extension (Meet deletes anything added inside its own
reaction row) and placed right after Meet's last reaction button (`button[data-emoji]`).
The local animation uses Meet's class names (see `MEET` in `content.js`). If Google renames them,
the + button won't appear (Alt+E still works) and your own animation falls back to
a simple float. Sending reactions is unaffected.

## Project layout
| File | What it does |
|---|---|
| `manifest.json` | Chrome extension manifest (Manifest V3) |
| `reactions-main.js` | Runs in Meet's page context at load; finds the `reactions` data channel and encodes/sends reaction messages |
| `content.js` | Picker UI, + button, Meet-style local float, chat fallback |
| `present-main.js` | Runs in Meet's page context; notices when a Chrome tab is shared |
| `present.js` | Bar and keys for the presented tab's video |
| `background.js` | Finds the shared tab and passes messages between it and Meet |
| `media-tab.js` | Runs only in the shared tab; plays, pauses and seeks its video |
| `emoji-data.js` | Emoji list (generated from `unicode-emoji-json`) |
| `tests/` | Mock Meet pages and an end-to-end Playwright test suite |
| `store-assets/` | Chrome Web Store icon, promo tiles and screenshots |
| `scripts/store-assets/` | Renders the store images and extension icons (`python scripts/store-assets/render.py`) |
| `scripts/build.sh` | Builds `dist/meet-emoji-plus-<version>.zip` for the store |
| `scripts/publish_cws.py` | Uploads a zip to the Chrome Web Store and submits it for review |
| `.github/workflows/` | CI and release pipelines |
| `STORE_LISTING.md` | Everything to fill in on the Chrome Web Store dashboard |

## Tests
```
pip install playwright && playwright install chromium
python tests/run_tests.py       # picker and reactions
python tests/test_present.py    # presented-tab controls, with the real extension
```
The mock pages copy the parts of Meet the extension relies on (reaction bar, reaction
layer, chat panel). Reactions go over a real WebRTC data channel between two local
peers, so the exact bytes sent are checked. Set `CHROME_PATH` to use a specific browser.

## CI and releasing
**CI** (`.github/workflows/ci.yml`) runs on every push and pull request: JavaScript
syntax check, manifest check, the Playwright test suite, then builds the extension zip
(downloadable from the run's artifacts).

**Release** (`.github/workflows/release.yml`):
1. Bump `"version"` in `manifest.json` in a PR and merge it to `main`.
2. In GitHub > Actions > **Release**, click **Run workflow** on `main`. It reruns CI, tags
   the commit `v<version>` and creates a GitHub Release with the zip attached
   (`scripts/build.sh` builds it). It stops if that version was already released.

   Pushing the tag yourself (`git tag v2.1.1 && git push origin v2.1.1`) does the same;
   the tag must match the manifest.

**Publishing to the Chrome Web Store** only happens when you start it:
1. Run the Release workflow (above) and wait for the GitHub Release.
2. In GitHub > Actions > **Publish to Chrome Web Store**, click **Run workflow**, enter the
   tag (e.g. `v2.2.0`) and pick the publish type:
   - `DEFAULT_PUBLISH`: goes live as soon as Google approves it.
   - `STAGED_PUBLISH`: after approval, waits until you click Publish in the
     [Developer Dashboard](https://chrome.google.com/webstore/devconsole).
3. It uploads that release's zip and submits it for review (`scripts/publish_cws.py`,
   Chrome Web Store API v2). Listing text and screenshots are still edited in the dashboard.

One-time setup (already done for this repo): the first version was published by hand
(the API can't create new items), and the `chrome-web-store` environment holds the
secrets `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`, `CWS_PUBLISHER_ID` and
`CWS_EXTENSION_ID` ([API guide](https://developer.chrome.com/docs/webstore/using-api)).
The store step hasn't run against the real item yet, so watch the first run's log.

## Support
Meet Emoji Plus is free. If it made your calls more fun, you can
[buy me a coffee](https://buymeacoffee.com/shubhampal98) ☕. There's also a small
"☕ Support" link in the picker footer. It only opens the page when you click it.

## Privacy
Meet Emoji Plus collects no data. See the [privacy policy](PRIVACY.md).

## Caveats
- This uses Meet's private, undocumented setup. Google can change it at any time,
  which would break reactions until the extension is updated.
- It goes beyond what Google's interface allows for free accounts; using it is at
  your own risk with regard to Google's terms. Prefer a personal account.
- Your own screen doesn't show the real reaction badge, only the extension's animation.

Emoji data: unicode-emoji-json (MIT License).
