/* Meet Emoji Plus — runs only in the tab being presented, while it is presented.
 * Finds the main video (or audio) in this frame, reports play state and time, and plays,
 * pauses or seeks it when the controls in Meet are used. Also finds the site's own
 * "Skip Intro" kind of button and presses it when asked. */
(() => {
  'use strict';
  if (window.__mepMedia) { window.__mepMedia.start(); return; }

  // Netflix's player breaks when a script seeks. Playing, pausing and its buttons are fine.
  const CAN_SEEK = !/(^|\.)netflix\.com$/.test(location.hostname);

  // Skip buttons known by their markup, so they work in any language.
  const KNOWN = [
    ['[data-uia="player-skip-intro"]', 'Skip Intro'],
    ['[data-uia="player-skip-recap"]', 'Skip Recap'],
    ['[data-uia="player-skip-credits"]', 'Skip Credits'],
    ['[data-uia^="next-episode-seamless-button"]', 'Next Episode'],
    ['.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button', 'Skip ad'],
  ];
  // On other sites, buttons on top of the video with exactly this text (English only).
  const SKIP_TEXT = /^skip (the )?(intro(duction)?|opening|recap|credits|end credits|outro|ending|ads?)$/i;
  const NEXT_TEXT = /^(play |watch )?next episode$/i;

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

  function usable(b) {
    return !b.disabled && b.getAttribute('aria-disabled') !== 'true' && area(b) > 0
      && b.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }

  function onVideo(b) {
    const v = el.getBoundingClientRect(), r = b.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return x > v.left && x < v.right && y > v.top && y < v.bottom;
  }

  const firstLine = (b) => (b.innerText || '').trim().split('\n')[0].trim();

  // The site's skip button that is on screen right now: { button, label } or null.
  function findSkip() {
    if (!el || el.tagName !== 'VIDEO') return null;
    for (const [selector, label] of KNOWN) {
      const button = [...document.querySelectorAll(selector)].find(usable);
      if (button) return { button, label: firstLine(button) || label };
    }
    // Some players always show a "Next Episode" button, so that one only counts near the end.
    const ending = el.duration - el.currentTime <= el.duration * 0.15;
    for (const button of document.querySelectorAll('button, [role="button"], a')) {
      const aria = button.getAttribute('aria-label') || '';
      if (!/skip|next/i.test(button.textContent + aria)) continue; // cheap check first
      const text = firstLine(button);
      const label = SKIP_TEXT.test(text) || (ending && NEXT_TEXT.test(text)) ? text : SKIP_TEXT.test(aria) ? aria : '';
      if (label && usable(button) && onVideo(button)) return { button, label };
    }
    return null;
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
    const skip = findSkip();
    send(el && {
      playing: !el.paused && !el.ended,
      time: Math.floor(el.currentTime),
      duration: Number.isFinite(el.duration) ? Math.floor(el.duration) : 0, // 0 = live
      area: area(el),
      seek: CAN_SEEK,
      skip: skip ? skip.label.slice(0, 24) : '',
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
    if (m.cmd === 'back' && CAN_SEEK) seek(-5);
    if (m.cmd === 'forward' && CAN_SEEK) seek(5);
    if (m.cmd === 'skip') { const s = findSkip(); if (s) s.button.click(); }
    report();
  });

  window.__mepMedia = { start };
  start();
})();
