/* Meet Emoji Plus — runs only in the tab being presented, while it is presented.
 * Finds the main video (or audio) in this frame, reports play state and time, and plays,
 * pauses or seeks it when the controls in Meet are used. */
(() => {
  'use strict';
  if (window.__mepMedia) { window.__mepMedia.start(); return; }

  let el = null;
  let timer = 0;
  let last = '';

  function area(m) {
    const r = m.getBoundingClientRect();
    return Math.round(r.width * r.height);
  }

  function pick() {
    const list = [...document.querySelectorAll('video, audio')]
      .filter((m) => m.readyState > 0 && (m.tagName === 'AUDIO' ? !m.paused || m.controls : area(m) > 0));
    const playing = (m) => !m.paused && !m.ended;
    // A playing video beats a paused one, but silent little previews don't beat the main one.
    const score = (m) => area(m) * (playing(m) && !(m.muted && area(m) < 60000) ? 10 : 1) + 1;
    return list.sort((a, b) => score(b) - score(a))[0] || null;
  }

  function send(media) {
    const s = JSON.stringify(media);
    if (s === last) return;
    last = s;
    try { chrome.runtime.sendMessage({ type: 'mep-media-state', media }).catch(() => {}); } catch { stop(); }
  }

  function report() {
    const next = pick();
    if (next !== el) {
      for (const ev of EVENTS) { if (el) el.removeEventListener(ev, report); if (next) next.addEventListener(ev, report); }
      el = next;
    }
    send(el && {
      playing: !el.paused && !el.ended,
      time: Math.floor(el.currentTime),
      duration: Number.isFinite(el.duration) ? Math.floor(el.duration) : 0, // 0 = live
      area: area(el),
    });
  }
  const EVENTS = ['play', 'pause', 'seeked', 'ended', 'durationchange', 'emptied'];

  function seek(by) {
    const r = el.seekable;
    const min = r.length ? r.start(0) : 0;
    const max = r.length ? r.end(r.length - 1) : el.duration;
    const to = Math.max(min, el.currentTime + by);
    el.currentTime = Number.isFinite(max) ? Math.min(max, to) : to;
  }

  function start() {
    last = '';
    if (!timer) timer = setInterval(report, 500);
    report();
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    if (el) for (const ev of EVENTS) el.removeEventListener(ev, report);
    el = null;
  }

  chrome.runtime.onMessage.addListener((m) => {
    if (m.type === 'mep-media-stop') stop();
    if (m.type !== 'mep-media-cmd' || !timer) return;
    report();
    if (!el) return;
    if (m.cmd === 'toggle') { if (el.paused || el.ended) el.play().catch(() => {}); else el.pause(); }
    if (m.cmd === 'back') seek(-5);
    if (m.cmd === 'forward') seek(5);
    report();
  });

  window.__mepMedia = { start };
  start();
})();
