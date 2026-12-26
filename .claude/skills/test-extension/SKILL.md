---
name: test-extension
description: Run or extend the end-to-end test suite for Meet Emoji Plus (Playwright against mock Meet pages with a real WebRTC loopback). Use before every commit and whenever behaviour changes.
---

# Testing Meet Emoji Plus

## Run
```
pip install playwright && python -m playwright install chromium
python tests/run_tests.py            # CHROME_PATH=/path/to/chrome to pick a browser
```
`python tests/test_present.py` covers the presented-tab controls. It loads the real extension
in Chromium and really shares a tab; most tests use a copy with website access already granted,
because a test can't click Chrome's own permission prompt.

CI (`.github/workflows/ci.yml`) runs the same suite plus `node --check` and a manifest check
on every push and PR. All checks must pass before committing.

## How the suite works
- `tests/mock-meet.html` copies what the extension touches in Meet: a reaction row of
  `button[data-emoji]` and the reaction layer `div.hcgJqc`.
  `tests/mock-chat.html` has a fake chat panel ("Chat with everyone", "Send a message").
- The extension is injected with `add_script_tag` in manifest order:
  a `chrome.storage` stub → `reactions-main.js` → `emoji-data.js` → `content.js`.
- Reactions are tested over a **real WebRTC data channel**: two local `RTCPeerConnection`s
  (kept on `window` so they aren't garbage-collected) joined by a `reactions` channel. Both ends
  listen, because the extension may grab either end in a single page. Received bytes are
  decoded by skipping the 12 wrapper bytes (single-byte lengths).
- `fonts.gstatic.com` is routed to 404 and the animated-emoji list to a tiny fixture, so tests
  run offline (floats fall back to text, which is expected).

## Gotchas
- `file://` pages have origin `"null"`: postMessage between the two scripts uses `'*'` and
  checks `ev.source === window`.
- Sticky section titles report their stuck position via `offsetTop`; measure the following
  grid element (see `sectionTop()`).
- Search uses word-start matching; pick test terms whose first result is predictable
  ("rocket" → 🚀, "unicorn" → 🦄). "fire" returns ❤️‍🔥 first.

## Adding a test
Use `check(name, condition, detail)` inside the relevant `test_*` coroutine. Each new
behaviour gets a check; keep the suite under ~1 minute. The message box has its own
checks (`.compose`, `.count`, text payloads).

## Visual checks
For layout work, screenshot the picker in the mock page (clip to `.panel` bounding box) and
look at it; e.g. the footer must fit on one line with the "☕ Support" link.
