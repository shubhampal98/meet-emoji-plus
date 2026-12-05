---
name: meet-internals
description: Inspect or re-verify how Google Meet sends and draws reactions in a live test call. Use when reactions stop working, Meet's DOM or class names change, the + button or float disappears, or to explore a new Meet capability.
---

# Investigating Google Meet internals

Meet is undocumented and changes without notice. This is the procedure that produced the
facts in AGENTS.md ("How it works"). Re-run the relevant part whenever something breaks.

## Ground rules
- Use a **new Chrome tab** with a **new meeting** (`https://meet.google.com/new`). Turn the
  mic and camera off on the pre-join screen, then click "Join now". Never script a tab where
  the owner is in a real call.
- To see what *other* people receive, you need a second participant (the owner joins from a
  phone or another account and reports what they see). Your own screen never shows
  reactions you send through the channel.
- Page scripts run in Meet's MAIN world via the browser tool's JavaScript execution. Meet
  enforces Trusted Types: no `innerHTML`; build nodes with DOM APIs.
- Tool output filters may block long hex or URL-ish strings: return short summaries
  (counts, booleans, `slice()`d hex) instead of raw dumps.

## 1. Capture outgoing reaction messages
Install hooks **before joining** (or at least before clicking a reaction):

```js
window.__rx = [];
const hex = (d) => { const u = d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null;
  return u ? [...u.slice(0, 400)].map(x => x.toString(16).padStart(2, '0')).join('') : String(d).slice(0, 200); };
const send = RTCDataChannel.prototype.send;
RTCDataChannel.prototype.send = function (d) {
  window.__rx.push({ label: this.label, hex: hex(d) });
  if (this.label === 'reactions') window.__reactCh = this;
  return send.call(this, d);
};
```
Click a native reaction (e.g. 👍), then look for entries whose hex contains the emoji's
UTF-8 (`f09f918d` for 👍). Expected label: `reactions`.

## 2. Send a custom reaction
```js
const enc = (s) => { const e = [...new TextEncoder().encode(s)]; const f = (t, b) => [t, b.length, ...b];
  return new Uint8Array(f(0x0a, f(0x0a, [0x08, 0x01, ...f(0x12, f(0x0a, f(0x0a, e)))]))); };
window.__reactCh.send(enc('🦄'));
```
Listen for the server reply with `__reactCh.addEventListener('message', …)`. An ack looks
like `0a 08 12 06 08 01 12 00 1a 00`. Then ask the second participant what appeared.
Send a **control** (a native emoji like 👍) next to the test value so you can tell "filtered"
from "my sending is broken".

## 3. Capture how Meet draws a reaction
```js
const cont = document.querySelector('div.hcgJqc');  // reaction layer (may be renamed)
let cap = null;
const mo = new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes)
  if (n.nodeType === 1 && !cap) cap = n; });
mo.observe(cont, { childList: true });
document.querySelector('button[data-emoji="🎉"]').click();
await new Promise(r => setTimeout(r, 150)); mo.disconnect();
const a = cap.getAnimations({ subtree: true }).map(x => ({ t: x.effect.getTiming(), k: x.effect.getKeyframes() }));
```
Record: outer element classes and inline `left`, inner structure, `duration`, `easing`,
keyframes. Click several emojis to see which values are randomized.
If `div.hcgJqc` is gone, find the new layer by observing `document.body` for added nodes
containing `img[src*="notoemoji"]` and walking up the parents.

## 4. Inspect the reaction bar
```js
const btns = [...document.querySelectorAll('button[data-emoji]')];
let row = btns[0].parentElement; while (!row.contains(btns.at(-1))) row = row.parentElement;
// row rect, overflow, children; also find the skin-tone button: aria-label contains "Skin tone"
```
Anything appended inside Meet's row gets removed on re-render (incremental DOM); that's why
the + button is an overlay positioned from `row.getBoundingClientRect()`.

## 5. Check emoji image availability
`fetch('https://fonts.gstatic.com/s/e/notoemoji/<version>/<code>/512.webp', {method:'HEAD'})`
(and `128.png`). 200 = image exists; 404 for plain text and many symbols.

## After investigating
- Update the selectors and constants in `content.js` (`MEET` object, `reactionRow()`,
  `findChatInput()` …) or `reactions-main.js` (`LABEL`, `encodeReaction()`).
- Update the mock pages in `tests/` to mirror the new structure, and AGENTS.md.
- Close the test meeting tab when done.
