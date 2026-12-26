/* Meet Emoji Plus — runs in the page's own JS context (MAIN world) at document_start.
 * Notices when this Meet tab starts or stops sharing a Chrome tab, and passes on the
 * "capture handle" (a temporary ID that background.js gives to open tabs) of whichever tab
 * is being shared. It never looks at the shared picture or sound. */
(() => {
  'use strict';
  if (window.__mepPresentHooked) return;
  window.__mepPresentHooked = true;

  const proto = window.MediaDevices && MediaDevices.prototype;
  if (!proto || !proto.getDisplayMedia) return;

  const post = (type, extra) => window.postMessage({ source: 'mep-present-main', type, ...extra }, '*');
  const tracks = new Set(); // live video tracks of the current share (Meet may clone them)
  let timer = 0;

  const handleOf = (t) => {
    try { const h = t.getCaptureHandle && t.getCaptureHandle(); return h ? String(h.handle || '') : null; } catch { return null; }
  };

  // track.stop() fires no event, so check now and then whether the share is still live.
  function prune() {
    for (const t of tracks) if (t.readyState !== 'live') tracks.delete(t);
    if (!tracks.size && timer) {
      clearInterval(timer);
      timer = 0;
      post('stop');
    }
  }

  function report(track) {
    // displaySurface can change when the user picks "Share this tab instead".
    if (track.readyState === 'live') post('tab', { handle: handleOf(track) });
  }

  function follow(track) {
    if (tracks.has(track)) return;
    tracks.add(track);
    track.addEventListener('ended', prune);
    if (!timer) timer = setInterval(prune, 500);
  }

  const origClone = MediaStreamTrack.prototype.clone;
  MediaStreamTrack.prototype.clone = function () {
    const copy = origClone.call(this);
    try { if (tracks.has(this)) follow(copy); } catch { /* ignore */ }
    return copy;
  };

  const origGDM = proto.getDisplayMedia;
  proto.getDisplayMedia = async function (...args) {
    const stream = await origGDM.apply(this, args);
    try {
      const track = stream.getVideoTracks()[0];
      if (track && track.getSettings().displaySurface === 'browser') {
        tracks.clear(); // a new share replaces the old one
        follow(track);
        // Fires when the shared tab gets an ID, moves to another page or is swapped.
        track.addEventListener('capturehandlechange', () => report(track));
        report(track);
      }
    } catch { /* never get in the way of sharing */ }
    return stream;
  };
})();
