/* Meet Emoji Plus — content script for meet.google.com */
(() => {
  'use strict';
  if (window.__meetEmojiPlusLoaded) return;
  window.__meetEmojiPlusLoaded = true;

  const DATA = window.__MEET_EMOJI_DATA__ || [];
  const GROUP_ICONS = ['😀', '👋', '🐶', '🍕', '✈️', '⚽', '💡', '❤️', '🏁'];
  const TONES = ['', '\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];
  const TONE_SWATCH = ['✋', '✋🏻', '✋🏼', '✋🏽', '✋🏾', '✋🏿'];
  const MAX_RECENTS = 32;

  const state = {
    open: false,
    tone: 0,
    recents: [],
    closeChatAfter: true,
    burst: true,
    asReaction: true,
    sending: false,
  };

  // ---------- storage ----------
  const store = {
    get(keys) {
      return new Promise((res) => {
        try { chrome.storage.local.get(keys, (v) => res(v || {})); } catch { res({}); }
      });
    },
    set(obj) { try { chrome.storage.local.set(obj); } catch { /* ignore */ } },
  };

  // ---------- animated emoji list (Google's Noto Animated Emoji, used by Meet) ----------
  const ANIM_URL = 'https://googlefonts.github.io/noto-emoji-animation/data/api.json';
  let animated = new Set();
  const cpKey = (emoji) => [...emoji].map((c) => c.codePointAt(0).toString(16)).filter((h) => h !== 'fe0f').join('_');
  const isAnimated = (emoji) => animated.has(cpKey(emoji));

  async function loadAnimated() {
    const cached = await store.get(['animList', 'animAt']);
    if (Array.isArray(cached.animList) && Date.now() - (cached.animAt || 0) < 7 * 864e5) {
      animated = new Set(cached.animList);
      return;
    }
    try {
      const r = await fetch(ANIM_URL);
      const j = await r.json();
      const list = (j.icons || []).map((i) => String(i.codepoint).split('_').filter((h) => h !== 'fe0f').join('_'));
      if (list.length) {
        animated = new Set(list);
        store.set({ animList: list, animAt: Date.now() });
      }
    } catch {
      if (Array.isArray(cached.animList)) animated = new Set(cached.animList);
    }
  }

  // ---------- helpers ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const isVisible = (el) => !!el && el.isConnected && el.getClientRects().length > 0;

  function applyTone(emoji, supports) {
    const tone = TONES[state.tone];
    if (!tone || !supports) return emoji;
    const cps = [...emoji];
    let rest = cps.slice(1);
    if (rest[0] === '️') rest = rest.slice(1);
    return cps[0] + tone + rest.join('');
  }

  async function waitFor(fn, timeout = 3000, step = 80) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  // ---------- Meet DOM integration ----------
  function findChatInput() {
    const selectors = [
      'textarea[aria-label*="message" i]',
      'textarea[placeholder*="message" i]',
      '[contenteditable="true"][aria-label*="message" i]',
      '[role="complementary"] textarea',
      'aside textarea',
    ];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (isVisible(el) && !el.disabled) return el;
      }
    }
    return null;
  }

  function findChatButton() {
    const candidates = [...document.querySelectorAll('button[aria-label], [role="button"][aria-label]')]
      .filter(isVisible);
    const label = (b) => b.getAttribute('aria-label') || '';
    return (
      candidates.find((b) => /chat with everyone/i.test(label(b))) ||
      candidates.find((b) => /in-call messages/i.test(label(b))) ||
      document.querySelector('[data-panel-id="2"]') ||
      candidates.find((b) => /\bchat\b/i.test(label(b)))
    );
  }

  function findSendButton(input) {
    let node = input;
    for (let i = 0; i < 8 && node; i++) {
      node = node.parentElement;
      if (!node) break;
      const btn = [...node.querySelectorAll('button[aria-label]')]
        .find((b) => /send/i.test(b.getAttribute('aria-label') || '') && isVisible(b));
      if (btn) return btn;
    }
    return null;
  }

  function readValue(el) {
    return 'value' in el ? el.value : el.textContent;
  }

  function writeValue(el, text) {
    el.focus();
    if ('value' in el) {
      el.select();
    } else {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    let ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch { ok = false; }
    if (!ok || readValue(el) !== text) {
      if ('value' in el) {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
      } else {
        el.textContent = text;
      }
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    }
  }

  function pressEnter(el) {
    const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    el.dispatchEvent(new KeyboardEvent('keydown', opts));
    el.dispatchEvent(new KeyboardEvent('keypress', opts));
    el.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  async function sendToChat(text) {
    if (state.sending) return false;
    state.sending = true;
    let openedChat = false;
    try {
      let input = findChatInput();
      if (!input) {
        const btn = findChatButton();
        if (!btn) {
          toast('Couldn’t find Meet’s chat. Join the call first.');
          return false;
        }
        btn.click();
        openedChat = true;
        input = await waitFor(findChatInput, 3500);
      }
      if (!input) {
        toast('Chat box not available — the host may have turned chat off.');
        return false;
      }

      const draft = readValue(input);
      writeValue(input, text);
      await sleep(60);

      const sendBtn = findSendButton(input);
      if (sendBtn && !sendBtn.disabled && sendBtn.getAttribute('aria-disabled') !== 'true') {
        sendBtn.click();
      } else {
        pressEnter(input);
      }

      await sleep(150);
      if (draft && draft.trim()) {
        // Put back whatever the user had been typing.
        writeValue(input, draft);
      }

      if (openedChat && state.closeChatAfter) {
        await sleep(250);
        const btn = findChatButton();
        if (btn) btn.click();
      }
      return true;
    } catch (err) {
      console.warn('[Meet Emoji Plus]', err);
      toast('Something went wrong sending that emoji.');
      return false;
    } finally {
      state.sending = false;
    }
  }

  // ---------- real reactions (via reactions-main.js in the page context) ----------
  let reqId = 0;
  const pending = new Map();
  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const m = ev.data;
    if (!m || m.source !== 'mep-main' || m.type !== 'result') return;
    const done = pending.get(m.id);
    if (done) { pending.delete(m.id); done(m); }
  });

  function askMain(type, extra = {}) {
    return new Promise((resolve) => {
      const id = ++reqId;
      pending.set(id, resolve);
      window.postMessage({ source: 'mep-content', type, id, ...extra }, '*');
      setTimeout(() => { if (pending.delete(id)) resolve({ ok: false, reason: 'timeout' }); }, 1500);
    });
  }

  async function sendReaction(emoji) {
    const res = await askMain('react', { emoji });
    if (res.ok) return true;
    if (res.reason === 'no-channel') {
      toast('Reactions not ready yet — sent to chat instead. Refresh Meet if this keeps happening.');
    } else {
      toast('Couldn’t send reaction — sent to chat instead.');
    }
    return sendToChat(emoji);
  }

  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const graphemes = (t) => segmenter ? [...segmenter.segment(t)].map((x) => x.segment) : [...t];
  const isEmojiGrapheme = (g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(g);
  const isAllEmoji = (t) => graphemes(t).filter((g) => g.trim()).every(isEmojiGrapheme);
  const TEXT_MAX = 6; // longest text that's still readable in a Meet reaction bubble

  // ---------- UI ----------
  const host = document.createElement('div');
  host.id = 'meet-emoji-plus-root';
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483646; inset: 0 auto auto 0; width: 0; height: 0;';
  const root = host.attachShadow({ mode: 'open' });

  root.innerHTML = `
  <style>
    :host { all: initial; }
    * { box-sizing: border-box; font-family: "Google Sans", Roboto, Arial, sans-serif; }
    .emo { font-family: "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Segoe UI Symbol",sans-serif; }
    .plus {
      position: fixed; display: none; align-items: center; justify-content: center;
      border: none; border-radius: 50%; background: transparent; color: #e8eaed;
      cursor: pointer; padding: 0; transition: background .15s;
    }
    .plus.show { display: inline-flex; }
    .plus:hover { background: rgba(232, 234, 237, .12); }
    .plus.active { background: rgba(138, 180, 248, .24); color: #8ab4f8; }
    .plus:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 1px; }
    .panel {
      position: fixed; width: 300px; height: 384px; background: #202124; color: #e8eaed;
      border-radius: 16px; box-shadow: 0 8px 28px rgba(0,0,0,.55); display: none;
      flex-direction: column; overflow: clip; border: 1px solid #3c4043;
    }
    .panel.open { display: flex; }
    .top { padding: 8px 8px 6px; display: flex; gap: 6px; align-items: center; }
    .search {
      flex: 1; min-width: 0; height: 32px; border-radius: 16px; border: 1px solid #5f6368; background: #2d2e31;
      color: #e8eaed; padding: 0 12px; font-size: 13px; outline: none;
    }
    .search:focus { border-color: #8ab4f8; }
    .tone-btn { width: 32px; height: 32px; flex: none; border-radius: 50%; border: none; background: #2d2e31; cursor: pointer; font-size: 16px; }
    .tone-btn:hover { background: #3c4043; }
    .tones { display: none; gap: 2px; padding: 0 8px 6px; }
    .tones.open { display: flex; }
    .tones button { flex: 1; height: 28px; border: none; border-radius: 8px; background: #2d2e31; cursor: pointer; font-size: 18px; }
    .tones button.sel { outline: 2px solid #8ab4f8; }
    .tabs { display: flex; padding: 0 4px; border-bottom: 1px solid #3c4043; }
    .tabs button {
      flex: 1; height: 30px; border: none; background: none; cursor: pointer; font-size: 15px;
      border-bottom: 2px solid transparent; opacity: .6; padding: 0;
    }
    .tabs button:hover { opacity: 1; }
    .tabs button.sel { border-bottom-color: #8ab4f8; opacity: 1; }
    .grid-wrap { flex: 1; overflow-y: auto; padding: 2px 6px 6px; scrollbar-width: thin; scrollbar-color: #5f6368 transparent; }
    .sec-title { font-size: 11px; color: #9aa0a6; padding: 6px 4px 3px; position: sticky; top: -2px; background: #202124; z-index: 1; }
    .grid { display: grid; grid-template-columns: repeat(7, 1fr); }
    .grid button {
      aspect-ratio: 1; border: none; background: none; cursor: pointer; font-size: 22px;
      border-radius: 8px; padding: 0; line-height: 1; display: flex; align-items: center; justify-content: center;
    }
    .grid button img.anim { width: 30px; height: 30px; pointer-events: none; }
    .grid button:hover, .grid button:focus-visible { background: #3c4043; outline: none; }
    .empty { color: #9aa0a6; text-align: center; padding: 40px 0; font-size: 14px; }
    .chips { display: flex; gap: 5px; padding: 6px 8px 0; border-top: 1px solid #3c4043; overflow: hidden; }
    .chip { height: 24px; padding: 0 9px; border-radius: 12px; border: 1px solid #5f6368; background: #2d2e31; color: #e8eaed; font-size: 12px; cursor: pointer; flex: none; }
    .chip:hover, .chip:focus-visible { background: #3c4043; outline: none; }
    .compose { display: flex; gap: 5px; padding: 6px 8px; align-items: center; }
    .compose input {
      flex: 1; min-width: 0; height: 30px; border-radius: 15px; border: 1px solid #5f6368; background: #2d2e31;
      color: #e8eaed; padding: 0 10px; font-size: 13px; outline: none;
    }
    .compose input:focus { border-color: #8ab4f8; }
    .count { font-size: 11px; color: #9aa0a6; min-width: 26px; text-align: right; }
    .count.over { color: #f28b82; }
    .send { height: 30px; padding: 0 12px; border-radius: 15px; border: none; background: #8ab4f8; color: #202124; font-weight: 500; cursor: pointer; font-size: 12px; flex: none; }
    .send:hover { background: #aecbfa; }
    .send.idle { background: #3c4043; color: #9aa0a6; }
    .foot { display: flex; align-items: center; padding: 0 6px 4px 10px; font-size: 11px; color: #9aa0a6; gap: 6px; min-width: 0; }
    .foot .hint { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .gear { width: 24px; height: 24px; flex: none; border-radius: 50%; border: none; background: transparent; color: #9aa0a6; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 0; }
    .gear:hover, .gear.on { background: rgba(138,180,248,.18); color: #8ab4f8; }
    .settings { display: none; position: absolute; right: 6px; bottom: 32px; width: 220px; background: #2d2e31; border: 1px solid #5f6368; border-radius: 12px; padding: 4px 0; box-shadow: 0 6px 20px rgba(0,0,0,.5); z-index: 2; }
    .settings.open { display: block; }
    .settings label { display: flex; align-items: center; gap: 8px; padding: 7px 12px; font-size: 12px; color: #e8eaed; cursor: pointer; }
    .settings input { accent-color: #8ab4f8; margin: 0; }
    .compose input { font-family: "Google Sans", Roboto, Arial, "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji", sans-serif; }
    .support { color: #fdd663; text-decoration: none; white-space: nowrap; }
    .support:hover { text-decoration: underline; }
    .toast {
      position: fixed; left: 50%; bottom: 110px; transform: translateX(-50%) translateY(20px);
      background: #e8eaed; color: #202124; padding: 10px 16px; border-radius: 8px; font-size: 14px;
      opacity: 0; transition: opacity .2s, transform .2s; pointer-events: none; max-width: 80vw;
    }
    .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
    .burst { position: fixed; pointer-events: none; font-size: 40px; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.8); white-space: nowrap; animation: rise 1.8s ease-out forwards; }
    @keyframes rise {
      0% { transform: translateY(0) scale(.6); opacity: 0; }
      15% { transform: translateY(-20px) scale(1.1); opacity: 1; }
      100% { transform: translateY(-260px) scale(1); opacity: 0; }
    }
  </style>
  <div class="panel" role="dialog" aria-label="Emoji picker">
    <div class="top">
      <input class="search" type="text" placeholder="Search emojis…" aria-label="Search emojis" />
      <button class="tone-btn emo" title="Skin tone" aria-label="Skin tone">✋</button>
    </div>
    <div class="tones"></div>
    <div class="tabs"></div>
    <div class="grid-wrap"></div>
    <div class="chips"></div>
    <div class="compose">
      <input type="text" placeholder="Type a reaction (max 6)" aria-label="Message" />
      <span class="count"></span>
      <button class="send">Send</button>
    </div>
    <div class="foot">
      <span class="hint">Click sends · Shift+click adds</span>
      <a class="support" href="https://buymeacoffee.com/shubhampal98" target="_blank" rel="noopener noreferrer" title="Support Meet Emoji Plus on Buy Me a Coffee">☕ Support</a>
      <button class="gear" title="Settings" aria-label="Settings" aria-expanded="false"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>
    </div>
    <div class="settings" role="group" aria-label="Settings">
      <label title="Off sends emojis to chat instead"><input type="checkbox" class="opt-react" /> Send as a real reaction</label>
      <label title="Meet doesn't show your own reactions to you"><input type="checkbox" class="opt-burst" /> Show my own reactions</label>
      <label title="When a message goes to chat"><input type="checkbox" class="opt-close" /> Close chat after sending</label>
      <label title="Left and right arrows seek 5 seconds, K plays or pauses, S presses the site's Skip button"><input type="checkbox" class="opt-present" /> Control the video I present</label>
    </div>
  </div>
  <div class="toast"></div>
  `;

  const $ = (s) => root.querySelector(s);
  const panel = $('.panel');
  const search = $('.search');
  const toneBtn = $('.tone-btn');
  const tonesRow = $('.tones');
  const tabs = $('.tabs');
  const gridWrap = $('.grid-wrap');
  const composeInput = $('.compose input');
  const countEl = $('.compose .count');
  const sendBtn = $('.send');
  const optClose = $('.opt-close');
  const optBurst = $('.opt-burst');
  const optReact = $('.opt-react');
  const optPresent = $('.opt-present'); // used by present.js, which follows the stored value
  const chipsRow = $('.chips');
  const gearBtn = $('.gear');
  const settingsEl = $('.settings');
  const toastEl = $('.toast');

  // Keep Meet's keyboard shortcuts from firing while typing inside the picker.
  for (const ev of ['keydown', 'keyup', 'keypress']) {
    panel.addEventListener(ev, (e) => {
      if (e.key === 'Escape' && ev === 'keydown') { togglePanel(false); }
      e.stopPropagation();
    });
  }

  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
  }

  // ---------- local float that matches Meet's own reaction animation ----------
  // Meet draws a reaction as <span class="lm96bb"> inside <div class="hcgJqc">, animated with
  // keyframes translate(0,100%) -> translate(0,0) + fade, ~2.2–3.0s, steps() at 30fps.
  const MEET = {
    container: 'div.hcgJqc',
    span: 'lm96bb',
    bubble: 'sc3hwc MAAm8b tz4VPc',
    img: 'RGrnrd',
    name: 'qP0XIc eZl2wd P1f6X oANfwd',
  };

  function notoVersion() {
    const img = document.querySelector('img[src*="/notoemoji/"]');
    const m = img && img.src.match(/\/notoemoji\/([^/]+)\//);
    return m ? m[1] : 'latest';
  }

  function notoUrl(emoji) {
    const file = isAnimated(emoji) ? '512.webp' : '128.png';
    return `https://fonts.gstatic.com/s/e/notoemoji/${notoVersion()}/${cpKey(emoji)}/${file}`;
  }

  function youLabel() {
    // Reuse Meet's own (localized) "You" label if one is on screen.
    const el = document.querySelector(`${MEET.container} .${MEET.name.split(' ')[0]}`);
    return (el && el.textContent.trim()) || 'You';
  }

  async function meetFloat(text, cont) {
    const span = document.createElement('span');
    span.className = MEET.span;
    span.style.left = `${Math.round(Math.random() * 100)}%`;
    const bubble = document.createElement('div');
    bubble.className = MEET.bubble;
    bubble.style.fontSize = '1.35em';

    const single = isAllEmoji(text) && graphemes(text).filter((g) => g.trim()).length === 1;
    let visual;
    const asText = () => {
      const t = document.createElement('span');
      t.textContent = text;
      t.className = 'mep-text';
      // Plain text gets a light bubble like the one other participants see (dark text on
      // Meet's grey bubble); without it Meet's dark text vanishes on a dark call.
      t.style.cssText = isAllEmoji(text)
        ? 'display:inline-block;white-space:nowrap;line-height:1.2;'
        : 'display:inline-block;white-space:nowrap;line-height:1.2;background:#e8eaed;color:#202124;'
          + 'border-radius:999px;padding:.15em .55em;font-weight:500;box-shadow:0 1px 3px rgba(0,0,0,.35);';
      return t;
    };
    if (single) {
      const img = document.createElement('img');
      img.className = MEET.img;
      img.alt = text;
      img.setAttribute('aria-label', text);
      img.src = notoUrl(text);
      // Load the image first (as Meet does) so it doesn't pop in mid-animation.
      const loaded = await Promise.race([
        img.decode().then(() => true, () => false),
        new Promise((r) => setTimeout(() => r(null), 800)),
      ]);
      // Same wrapping as Meet: <html-blob><div><img></div></html-blob>
      visual = document.createElement('html-blob');
      const inner = document.createElement('div');
      inner.append(loaded === false ? asText() : img);
      visual.append(inner);
    } else {
      visual = asText();
    }
    const name = document.createElement('div');
    name.className = MEET.name;
    name.textContent = youLabel();
    bubble.append(visual, name);
    span.append(bubble);
    cont.append(span);

    const duration = 2200 + Math.random() * 800;
    const anim = span.animate(
      [
        { transform: 'translate(0%, 100%)' },
        { offset: 0.75, opacity: 1 },
        { transform: 'translate(0px, 0px)', opacity: 0 },
      ],
      { duration, easing: `steps(${Math.round((duration * 30) / 1000)}, jump-none)` },
    );
    const cleanup = () => span.remove();
    anim.addEventListener('finish', cleanup);
    setTimeout(cleanup, duration + 500);
    return true;
  }

  // Fallback if Meet's reaction layer can't be found (e.g. Meet changed its page).
  function simpleFloat(text) {
    const a = anchorRect();
    const el = document.createElement('div');
    el.className = 'burst emo';
    el.textContent = text;
    if (!isAllEmoji(text)) el.style.fontSize = '22px';
    el.style.left = `${a.left + Math.random() * 30 - 5}px`;
    el.style.top = `${a.top - 40}px`;
    root.appendChild(el);
    setTimeout(() => el.remove(), 1900);
  }

  function burst(text) {
    if (!state.burst) return;
    const cont = document.querySelector(MEET.container);
    if (cont) meetFloat(text, cont);
    else simpleFloat(text);
  }

  // ---------- rendering ----------
  function makeBtn(item) {
    const [emoji, name, supports] = item;
    const b = document.createElement('button');
    b.className = 'emo';
    const shown = applyTone(emoji, supports);
    b.textContent = shown;
    b.title = name;
    b.dataset.emoji = emoji;
    b.dataset.tone = supports ? '1' : '';
    return b;
  }

  function section(title, items, id) {
    const frag = document.createDocumentFragment();
    const t = document.createElement('div');
    t.className = 'sec-title';
    t.textContent = title;
    if (id != null) t.dataset.sec = id;
    const g = document.createElement('div');
    g.className = 'grid';
    for (const it of items) g.appendChild(makeBtn(it));
    frag.append(t, g);
    return frag;
  }

  const index = DATA.flatMap((g) => g.emojis);
  const byEmoji = new Map(index.map((e) => [e[0], e]));

  function renderAll() {
    gridWrap.replaceChildren();
    if (state.recents.length) {
      const items = state.recents.map((e) => byEmoji.get(e)).filter(Boolean);
      if (items.length) gridWrap.appendChild(section('Recently used', items, 'recent'));
    }
    const anim = index.filter((e) => isAnimated(e[0]));
    if (anim.length) gridWrap.appendChild(section(`Animated in Meet (${anim.length})`, anim, 'anim'));
    DATA.forEach((g, i) => gridWrap.appendChild(section(g.name, g.emojis, i)));
    gridWrap.scrollTop = 0;
    highlightTab();
  }

  function renderSearch(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    // Match the start of words in the emoji's name, so "cat" finds "cat face"
    // but not "identification card".
    const hits = index.filter((e) => {
      const parts = e[1].toLowerCase().split(/[\s\-:,]+/);
      return words.every((w) => parts.some((p) => p.startsWith(w)));
    });
    gridWrap.replaceChildren();
    if (!hits.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No emojis found';
      gridWrap.append(empty);
      return;
    }
    gridWrap.appendChild(section(`${hits.length} result${hits.length === 1 ? '' : 's'}`, hits.slice(0, 400)));
    gridWrap.scrollTop = 0;
  }

  function refreshTones() {
    for (const b of gridWrap.querySelectorAll('.grid button')) {
      b.textContent = applyTone(b.dataset.emoji, b.dataset.tone === '1');
    }
    toneBtn.textContent = TONE_SWATCH[state.tone];
  }

  // tabs
  const tabDefs = [{ sec: 'anim', icon: '✨', name: 'Animated in Meet' }]
    .concat(DATA.map((g, i) => ({ sec: String(i), icon: GROUP_ICONS[i] || g.icon, name: g.name })));
  for (const t of tabDefs) {
    const b = document.createElement('button');
    b.className = 'emo';
    b.textContent = t.icon;
    b.title = t.name;
    b.dataset.sec = t.sec;
    b.addEventListener('click', () => {
      if (search.value) { search.value = ''; renderAll(); }
      const target = gridWrap.querySelector(`.sec-title[data-sec="${t.sec}"]`);
      if (target) gridWrap.scrollTop = sectionTop(target);
    });
    tabs.appendChild(b);
  }

  // Where a section starts inside the scroll area. Section titles are sticky, so their own
  // offsetTop reports the stuck position once scrolled past; the grid below never sticks.
  function sectionTop(title) {
    const grid = title.nextElementSibling;
    return grid.offsetTop - gridWrap.offsetTop - title.offsetHeight;
  }

  function highlightTab() {
    const titles = [...gridWrap.querySelectorAll('.sec-title[data-sec]')];
    let current = null;
    for (const t of titles) {
      if (t.dataset.sec === 'recent') continue;
      if (current === null || sectionTop(t) <= gridWrap.scrollTop + 8) current = t.dataset.sec;
    }
    for (const b of tabs.children) b.classList.toggle('sel', b.dataset.sec === current);
  }
  gridWrap.addEventListener('scroll', () => { if (!search.value) highlightTab(); }, { passive: true });

  // tones
  TONE_SWATCH.forEach((sw, i) => {
    const b = document.createElement('button');
    b.className = 'emo';
    b.textContent = sw;
    b.addEventListener('click', () => {
      state.tone = i;
      store.set({ tone: i });
      [...tonesRow.children].forEach((c, j) => c.classList.toggle('sel', j === i));
      tonesRow.classList.remove('open');
      refreshTones();
    });
    tonesRow.appendChild(b);
  });
  toneBtn.addEventListener('click', () => tonesRow.classList.toggle('open'));

  // ---------- actions ----------
  function addRecent(base) {
    state.recents = [base, ...state.recents.filter((e) => e !== base)].slice(0, MAX_RECENTS);
    store.set({ recents: state.recents });
  }

  gridWrap.addEventListener('click', async (e) => {
    const b = e.target.closest('.grid button');
    if (!b) return;
    const out = glyph(b);
    addRecent(b.dataset.emoji);
    if (e.shiftKey) {
      composeInput.value += out;
      updateCompose();
      composeInput.focus({ preventScroll: true });
      panel.scrollLeft = 0;
      return;
    }
    burst(out);
    if (state.asReaction) await sendReaction(out);
    else await sendToChat(out);
  });

  // What the compose box will do with its current text.
  function composeMode() {
    const text = composeInput.value.trim();
    if (!text) return { kind: 'empty', text };
    if (!state.asReaction) return { kind: 'chat', text };
    if (isAllEmoji(text)) return { kind: 'emojis', text };
    const len = graphemes(text).length;
    return { kind: len <= TEXT_MAX ? 'text' : 'too-long', text, len };
  }

  function updateCompose() {
    const m = composeMode();
    if (m.kind === 'text' || m.kind === 'too-long') {
      countEl.textContent = `${m.len}/${TEXT_MAX}`;
      countEl.classList.toggle('over', m.kind === 'too-long');
    } else {
      countEl.textContent = '';
      countEl.classList.remove('over');
    }
    sendBtn.textContent = m.kind === 'too-long' || m.kind === 'chat' ? 'To chat' : 'Send';
    sendBtn.classList.toggle('idle', m.kind === 'empty');
    sendBtn.title = m.kind === 'too-long'
      ? `Text reactions are readable up to ${TEXT_MAX} characters, so this goes to chat`
      : '';
  }

  async function sendCompose() {
    const m = composeMode();
    if (m.kind === 'empty') return;
    if (m.kind === 'emojis') {
      composeInput.value = '';
      updateCompose();
      for (const g of graphemes(m.text).filter((x) => x.trim())) {
        burst(g);
        await sendReaction(g);
        await sleep(700);
      }
      return;
    }
    if (m.kind === 'text') {
      composeInput.value = '';
      updateCompose();
      burst(m.text);
      await sendReaction(m.text);
      return;
    }
    const ok = await sendToChat(m.text);
    if (ok) {
      burst([...m.text][0]);
      composeInput.value = '';
      updateCompose();
    }
  }
  composeInput.addEventListener('input', updateCompose);
  updateCompose(); // start greyed out while the box is empty

  // Quick text chips: one tap sends a short text reaction (or a chat message when
  // "Send as a real reaction" is off), through the same path as the box.
  const CHIPS = ['lol', '+1', 'gg', 'brb', 'wow', 'nice'];
  for (const label of CHIPS) {
    const c = document.createElement('button');
    c.className = 'chip';
    c.textContent = label;
    c.title = `Send "${label}"`;
    chipsRow.appendChild(c);
  }
  chipsRow.addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    composeInput.value = c.textContent;
    sendCompose();
  });

  // Settings live behind the gear so the footer stays one line.
  function setSettingsOpen(open) {
    settingsEl.classList.toggle('open', open);
    gearBtn.classList.toggle('on', open);
    gearBtn.setAttribute('aria-expanded', String(open));
  }
  gearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setSettingsOpen(!settingsEl.classList.contains('open'));
  });
  panel.addEventListener('click', (e) => {
    if (settingsEl.classList.contains('open') && !e.target.closest('.settings, .gear')) setSettingsOpen(false);
  });

  // Hovering an emoji plays Meet's own animation for it (the image Meet uses for its
  // built-in reactions), when Google has one. The image replaces the glyph only once it
  // has loaded, so a slow network never shows a blank cell.
  let hoverBtn = null;
  // The emoji a grid button stands for, even while its animation is showing.
  function glyph(b) { return b.querySelector('img.anim') ? b.dataset.shown : b.textContent; }
  function stopHover() {
    if (!hoverBtn) return;
    hoverBtn.querySelector('img.anim')?.remove();
    if (!hoverBtn.firstChild) hoverBtn.textContent = hoverBtn.dataset.shown || '';
    hoverBtn = null;
  }
  gridWrap.addEventListener('mouseover', (e) => {
    const b = e.target.closest('.grid button');
    if (b === hoverBtn) return;
    stopHover();
    if (!b) return;
    const shown = b.textContent;
    if (!isAnimated(shown)) return;
    hoverBtn = b;
    b.dataset.shown = shown;
    const img = document.createElement('img');
    img.className = 'anim';
    img.alt = '';
    img.addEventListener('load', () => {
      if (hoverBtn !== b) return;
      b.textContent = '';
      b.appendChild(img);
    }, { once: true });
    img.src = notoUrl(shown);
  });
  gridWrap.addEventListener('mouseleave', stopHover);
  gridWrap.addEventListener('scroll', stopHover, { passive: true });
  sendBtn.addEventListener('click', sendCompose);
  composeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); sendCompose(); }
  });

  let searchTimer;
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const q = search.value.trim();
      q ? renderSearch(q) : renderAll();
    }, 80);
  });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = gridWrap.querySelector('.grid button');
      if (first) first.click();
    }
  });

  optClose.addEventListener('change', () => { state.closeChatAfter = optClose.checked; store.set({ closeChatAfter: optClose.checked }); });
  optReact.addEventListener('change', () => { state.asReaction = optReact.checked; store.set({ asReaction: optReact.checked }); updateCompose(); });
  optBurst.addEventListener('change', () => { state.burst = optBurst.checked; store.set({ burst: optBurst.checked }); });

  optPresent.addEventListener('change', () => store.set({ presentControls: optPresent.checked }));

  // ---------- "+" button next to Meet's reaction bar ----------
  // Meet re-renders its reaction row and deletes any element it didn't create, and the
  // row clips anything past its 9 emojis. So the + lives in the extension's own layer
  // and is positioned right after Meet's last emoji, in the empty part of the bar.
  // Built with DOM APIs: Meet enforces Trusted Types, so no innerHTML on its page.
  function plusIcon() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.pointerEvents = 'none';
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('d', 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z');
    svg.append(path);
    return svg;
  }

  const plusBtn = document.createElement('button');
  plusBtn.className = 'plus';
  plusBtn.type = 'button';
  plusBtn.setAttribute('aria-label', 'More emojis');
  plusBtn.title = 'More emojis (Alt+E)';
  plusBtn.append(plusIcon());
  plusBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    togglePanel();
  });
  root.append(plusBtn);

  function reactionRow() {
    const btns = document.querySelectorAll('button[data-emoji]');
    if (!btns.length) return null;
    const first = btns[0], last = btns[btns.length - 1];
    let row = first.parentElement;
    while (row && !row.contains(last)) row = row.parentElement;
    return row ? { row, last } : null;
  }

  function positionPlus() {
    const found = reactionRow();
    const r = found && found.row.getBoundingClientRect();
    const b = found && found.last.getBoundingClientRect();
    if (!found || !r.width || !b.width || r.bottom < 0 || r.top > window.innerHeight) {
      plusBtn.classList.remove('show');
      return false;
    }
    plusBtn.style.left = `${Math.round(r.right + 4)}px`;
    plusBtn.style.top = `${Math.round(b.top)}px`;
    plusBtn.style.width = `${Math.round(b.width)}px`;
    plusBtn.style.height = `${Math.round(b.height)}px`;
    plusBtn.classList.add('show');
    return true;
  }

  // Follow the bar while it's on screen (it slides in/out), check cheaply otherwise.
  let tracking = false;
  function track() {
    if (positionPlus()) {
      requestAnimationFrame(track);
    } else {
      tracking = false;
      if (state.open && !isVisible(plusBtn)) placePanel();
    }
  }
  setInterval(() => {
    if (!tracking && reactionRow()) { tracking = true; track(); }
  }, 250);

  // ---------- positioning ----------
  function anchorRect() {
    if (plusBtn.classList.contains('show')) return plusBtn.getBoundingClientRect();
    const w = window.innerWidth, h = window.innerHeight;
    return { left: w / 2, right: w / 2, top: h - 100, bottom: h - 100, width: 0, height: 0 };
  }

  const PANEL_W = 300, PANEL_H = 384; // compact: covers less of a shared screen
  function placePanel() {
    const r = anchorRect();
    const pw = PANEL_W, ph = PANEL_H, w = window.innerWidth, h = window.innerHeight;
    let top = r.top - ph - 12;
    if (top < 8) top = Math.min(r.bottom + 12, h - ph - 8);
    const left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), w - pw - 8);
    panel.style.top = `${Math.max(8, top)}px`;
    panel.style.left = `${left}px`;
  }
  window.addEventListener('resize', () => { if (state.open) placePanel(); });

  function togglePanel(force) {
    state.open = force ?? !state.open;
    panel.classList.toggle('open', state.open);
    host.toggleAttribute('data-open', state.open); // present.js ignores its keys while this is set
    plusBtn.setAttribute('aria-expanded', String(state.open));
    plusBtn.classList.toggle('active', state.open);
    if (state.open) {
      if (!search.value) renderAll();
      placePanel();
      setTimeout(() => { search.focus({ preventScroll: true }); panel.scrollLeft = 0; }, 0);
    } else {
      tonesRow.classList.remove('open');
    }
  }

  // Close when clicking outside the picker (but not on the + button, which toggles).
  document.addEventListener('pointerdown', (e) => {
    if (!state.open) return;
    const path = e.composedPath();
    if (path.includes(host)) return;
    togglePanel(false);
  }, true);

  // Alt+E toggles the picker.
  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyE')) {
      e.preventDefault();
      e.stopPropagation();
      togglePanel();
    }
  }, true);

  // ---------- init ----------
  async function init() {
    const saved = await store.get(['tone', 'recents', 'closeChatAfter', 'burst', 'asReaction', 'presentControls']);
    if (typeof saved.asReaction === 'boolean') state.asReaction = saved.asReaction;
    if (typeof saved.tone === 'number') state.tone = saved.tone;
    if (Array.isArray(saved.recents)) state.recents = saved.recents;
    if (typeof saved.closeChatAfter === 'boolean') state.closeChatAfter = saved.closeChatAfter;
    if (typeof saved.burst === 'boolean') state.burst = saved.burst;

    optClose.checked = state.closeChatAfter;
    optBurst.checked = state.burst;
    optReact.checked = state.asReaction;
    optPresent.checked = saved.presentControls !== false;
    [...tonesRow.children].forEach((c, j) => c.classList.toggle('sel', j === state.tone));
    toneBtn.textContent = TONE_SWATCH[state.tone];

    (document.body || document.documentElement).appendChild(host);
    loadAnimated().then(() => { if (state.open && !search.value) renderAll(); });

    // Meet is a single-page app and sometimes replaces <body> children; re-attach if removed.
    new MutationObserver(() => {
      if (!host.isConnected) (document.body || document.documentElement).appendChild(host);
    }).observe(document.documentElement, { childList: true, subtree: false });
    setInterval(() => { if (!host.isConnected) document.body.appendChild(host); }, 2000);
  }

  init();
})();
