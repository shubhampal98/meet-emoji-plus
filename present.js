/* Meet Emoji Plus — controls for the video in the tab you are presenting (Meet side).
 * Shows a small draggable bar while a shared Chrome tab has a video, and handles
 * the keys: left/right arrow = 5 seconds back/forward, K = play or pause,
 * S = press the site's own "Skip Intro" kind of button while it is on screen.
 * background.js finds the shared tab; media-tab.js controls the video in it. */
(() => {
  'use strict';
  if (window.__mepPresentLoaded) return;
  window.__mepPresentLoaded = true;

  const state = {
    sharing: false,   // a Chrome tab is being shared from this Meet tab
    handle: null,     // last capture handle seen for it
    view: 'none',     // 'none' | 'ask' (needs website access) | 'file' (needs file access) | 'media'
    files: false,     // Chrome's "Allow access to file URLs" switch is on
    media: null,
    on: true,         // the switch in the picker's settings
    asked: false,     // the user closed the request for website access
    askedFile: false, // the user closed the request for file access
    pos: null,        // where the bar was dragged to, as fractions of the free space
  };

  const send = (msg) => { try { return chrome.runtime.sendMessage(msg).catch(() => null); } catch { return Promise.resolve(null); } };

  // ---------- UI ----------
  const host = document.createElement('div');
  host.id = 'meet-emoji-plus-present';
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483645; inset: 0 auto auto 0; width: 0; height: 0;';
  const root = host.attachShadow({ mode: 'open' });
  const icon = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  const PLAY = 'M8 5v14l11-7z', PAUSE = 'M6 19h4V5H6zm8-14v14h4V5z';
  root.innerHTML = `
  <style>
    * { box-sizing: border-box; font-family: "Google Sans", Roboto, Arial, sans-serif; }
    .bar, .ask {
      position: fixed; display: none; align-items: center; height: 44px; border-radius: 22px;
      background: #202124; color: #e8eaed; border: 1px solid #3c4043; box-shadow: 0 4px 16px rgba(0,0,0,.45);
      font-size: 13px; white-space: nowrap; user-select: none; touch-action: none;
    }
    .bar { gap: 2px; padding: 0 14px 0 6px; cursor: grab; }
    .bar.drag { cursor: grabbing; }
    .ask { gap: 8px; padding: 0 6px 0 16px; }
    .show { display: inline-flex; }
    button { border: none; cursor: pointer; padding: 0; color: inherit; background: transparent; display: inline-flex; align-items: center; justify-content: center; }
    .bar button, .x { width: 34px; height: 34px; border-radius: 50%; transition: background .15s; }
    .bar button:hover, .x:hover { background: rgba(232,234,237,.12); }
    button:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 1px; }
    .grip { width: 14px; height: 20px; color: #9aa0a6; margin: 0 2px 0 6px; flex: none; }
    .bar .skip { width: auto; height: 30px; padding: 0 14px; margin-left: 10px; border-radius: 15px; background: #8ab4f8; color: #202124; font-weight: 500; font-size: 13px; }
    .bar .skip:hover { background: #aecbfa; }
    [hidden] { display: none !important; }
    .time { margin-left: 6px; font-variant-numeric: tabular-nums; color: #bdc1c6; }
    .allow { height: 30px; padding: 0 14px; border-radius: 15px; background: #8ab4f8; color: #202124; font-weight: 500; font-size: 13px; }
    .allow:hover { background: #aecbfa; }
  </style>
  <div class="bar" role="group" aria-label="Presented video controls" title="Drag to move">
    <svg class="grip" viewBox="0 0 14 20" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="4" r="1.5"/><circle cx="10" cy="4" r="1.5"/><circle cx="4" cy="10" r="1.5"/><circle cx="10" cy="10" r="1.5"/><circle cx="4" cy="16" r="1.5"/><circle cx="10" cy="16" r="1.5"/></g></svg>
    <button class="back" title="Back 5 seconds (←)" aria-label="Back 5 seconds">${icon('M11 18V6l-8.5 6zm.5-6 8.5 6V6z')}</button>
    <button class="toggle">${icon(PLAY)}</button>
    <button class="forward" title="Forward 5 seconds (→)" aria-label="Forward 5 seconds">${icon('m4 18 8.5-6L4 6zm9-12v12l8.5-6z')}</button>
    <span class="time"></span>
    <button class="skip" hidden></button>
  </div>
  <div class="ask" role="group" aria-label="Presented video controls">
    <span class="msg"></span>
    <button class="allow"></button>
    <button class="x" title="Not now" aria-label="Not now">${icon('M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z')}</button>
  </div>`;
  const $ = (s) => root.querySelector(s);
  const bar = $('.bar'), ask = $('.ask'), toggleBtn = $('.toggle'), allowBtn = $('.allow'), skipBtn = $('.skip'), timeEl = $('.time');

  const clock = (s) => {
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };

  const ACCESS = 'Chrome will ask for access to websites, so the shared tab can be found and controlled';
  const ASK = {
    site: ['Control this tab’s video from Meet?', 'Allow', ACCESS],
    file: ['Control this video file from Meet?', 'Allow', 'Lets the extension control video files you open in Chrome'],
    // Only the user can turn this on, and Chrome restarts the extension when they do.
    setup: ['For video files, turn on “Allow access to file URLs”, then refresh Meet', 'Open settings',
      'Opens this extension’s page in Chrome’s settings'],
  };

  const controlling = () => state.on && state.sharing && state.view === 'media' && !!state.media;

  function render() {
    bar.classList.toggle('show', controlling());
    const asking = (state.view === 'ask' && !state.asked) || (state.view === 'file' && !state.askedFile);
    ask.classList.toggle('show', state.on && state.sharing && asking);
    if (asking) {
      const [msg, label, title] = ASK[state.view === 'ask' ? 'site' : state.files ? 'file' : 'setup'];
      $('.msg').textContent = msg;
      allowBtn.textContent = label;
      allowBtn.title = title;
    }
    if (controlling()) {
      const { playing, time, duration, seek, skip } = state.media;
      toggleBtn.querySelector('path').setAttribute('d', playing ? PAUSE : PLAY);
      toggleBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      toggleBtn.title = playing ? 'Pause (K)' : 'Play (K)';
      timeEl.textContent = duration ? `${clock(time)} / ${clock(duration)}` : 'Live';
      $('.back').hidden = $('.forward').hidden = !seek;
      skipBtn.hidden = !skip;
      skipBtn.textContent = skip ? `${skip} (S)` : '';
    }
    place();
  }

  // ---------- position ----------
  // Starts centred above Meet's bottom toolbar (and its reaction row, when that is open).
  function floor() {
    let top = window.innerHeight - 72;
    for (const el of document.querySelectorAll('button[data-is-muted], button[data-emoji]')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.top > window.innerHeight / 2) top = Math.min(top, r.top);
    }
    return top;
  }

  function place() {
    if (drag) return;
    for (const el of [bar, ask]) {
      if (!el.classList.contains('show')) continue;
      const w = el.offsetWidth, h = el.offsetHeight;
      const maxX = Math.max(0, window.innerWidth - w - 16), maxY = Math.max(0, window.innerHeight - h - 16);
      const useSaved = el === bar && state.pos;
      const x = useSaved ? state.pos.x * maxX : maxX / 2;
      const y = useSaved ? state.pos.y * maxY : floor() - h - 24;
      el.style.left = `${Math.round(8 + Math.min(maxX, Math.max(0, x)))}px`;
      el.style.top = `${Math.round(8 + Math.min(maxY, Math.max(0, y)))}px`;
    }
  }

  let drag = null;
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const r = bar.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('drag');
    e.preventDefault();
  });
  bar.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const maxX = Math.max(1, window.innerWidth - bar.offsetWidth - 16);
    const maxY = Math.max(1, window.innerHeight - bar.offsetHeight - 16);
    const x = Math.min(maxX, Math.max(0, e.clientX - drag.dx - 8));
    const y = Math.min(maxY, Math.max(0, e.clientY - drag.dy - 8));
    bar.style.left = `${8 + x}px`;
    bar.style.top = `${8 + y}px`;
    drag.pos = { x: x / maxX, y: y / maxY };
  });
  function drop() {
    if (!drag) return;
    if (drag.pos) {
      state.pos = drag.pos;
      try { chrome.storage.local.set({ presentPos: drag.pos }); } catch { /* ignore */ }
    }
    drag = null;
    bar.classList.remove('drag');
    place();
  }
  bar.addEventListener('pointerup', drop);
  bar.addEventListener('pointercancel', drop);
  window.addEventListener('resize', place);

  // ---------- controls ----------
  function command(cmd) {
    send({ type: 'mep-cmd', cmd });
  }
  $('.back').addEventListener('click', () => command('back'));
  toggleBtn.addEventListener('click', () => command('toggle'));
  $('.forward').addEventListener('click', () => command('forward'));
  skipBtn.addEventListener('click', () => command('skip'));

  allowBtn.addEventListener('click', async () => {
    if (state.view === 'file' && !state.files) { send({ type: 'mep-settings' }); return; }
    const r = await send({ type: 'mep-allow', files: state.files });
    if (r && r.ok && state.sharing) send({ type: 'mep-share', handle: state.handle });
  });
  $('.x').addEventListener('click', () => {
    const file = state.view === 'file';
    state[file ? 'askedFile' : 'asked'] = true;
    try { chrome.storage.local.set({ [file ? 'presentAskedFile' : 'presentAsked']: true }); } catch { /* ignore */ }
    render();
  });

  // Leave the keys alone when they mean something else on Meet's page.
  function busy(e) {
    const t = e.composedPath()[0];
    if (t instanceof Element) {
      if (t.isContentEditable || t.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return true;
      if (t.closest('[role="menu"], [role="listbox"], [role="slider"], [role="tablist"], [role="radiogroup"]')) return true;
      // Someone moving through Meet's toolbars with the keyboard needs the arrows there.
      if (t.closest('[role="toolbar"]') && t.matches(':focus-visible')) return true;
    }
    const picker = document.getElementById('meet-emoji-plus-root');
    if (picker && picker.hasAttribute('data-open')) return true;
    return [...document.querySelectorAll('[role="menu"], [role="listbox"]')]
      .some((m) => m.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
  }

  const KEYS = { ArrowLeft: 'back', ArrowRight: 'forward', k: 'toggle', K: 'toggle', s: 'skip', S: 'skip' };
  window.addEventListener('keydown', (e) => {
    const cmd = KEYS[e.key];
    if (!cmd || !controlling() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return;
    if (cmd === 'skip' ? !state.media.skip : cmd !== 'toggle' && !state.media.seek) return; // nothing to do: Meet gets the key
    if (busy(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if ((cmd === 'toggle' || cmd === 'skip') && e.repeat) return; // holding K or S counts once
    command(cmd);
  }, true);

  // ---------- messages ----------
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== window || !m || m.source !== 'mep-present-main') return;
    if (m.type === 'tab') {
      state.sharing = true;
      state.handle = m.handle || null;
      if (state.on) send({ type: 'mep-share', handle: state.handle });
    } else if (m.type === 'stop') {
      Object.assign(state, { sharing: false, handle: null, view: 'none', media: null });
      send({ type: 'mep-share-stop' });
      render();
    }
  });

  chrome.runtime.onMessage.addListener((m) => {
    if (!m || m.type !== 'mep-present' || !state.sharing) return;
    state.view = m.view;
    state.media = m.media || null;
    if ('files' in m) state.files = m.files;
    render();
  });

  // Video players are often added after the page has loaded: look again while there is none.
  setInterval(() => {
    if (state.on && state.sharing && state.view === 'none') send({ type: 'mep-rescan' });
    if (bar.classList.contains('show') || ask.classList.contains('show')) place();
    if (!host.isConnected) (document.body || document.documentElement).appendChild(host);
  }, 2000);

  function setOn(on) {
    if (on === state.on) return;
    state.on = on;
    if (!on) { state.view = 'none'; state.media = null; send({ type: 'mep-share-stop' }); }
    // Switching it back on is a clear "yes", so offer the access again if it is missing.
    else { state.asked = state.askedFile = false; if (state.sharing) send({ type: 'mep-share', handle: null }); }
    render();
  }
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === 'local' && c.presentControls) setOn(c.presentControls.newValue !== false);
  });

  chrome.storage.local.get(['presentControls', 'presentPos', 'presentAsked', 'presentAskedFile'], (v) => {
    if (v.presentPos) state.pos = v.presentPos;
    state.asked = !!v.presentAsked;
    state.askedFile = !!v.presentAskedFile;
    state.on = v.presentControls !== false;
    if (!state.on && state.sharing) send({ type: 'mep-share-stop' });
    render();
  });
  send({ type: 'mep-share-stop' }); // clean up after a share that ended with a page reload
  (document.body || document.documentElement).appendChild(host);
})();
