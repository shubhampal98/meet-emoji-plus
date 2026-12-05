/* Emoji Plus for Google Meet — runs in the page's own JS context (MAIN world) at document_start.
 * Finds the WebRTC data channel Meet uses for reactions ("reactions") and sends
 * reaction messages for any emoji when asked by the extension's content script. */
(() => {
  'use strict';
  if (window.__mepReactionsHooked) return;
  window.__mepReactionsHooked = true;

  const LABEL = 'reactions';
  let channel = null;

  const remember = (ch) => {
    if (!ch || ch.label !== LABEL) return;
    channel = ch;
    ch.addEventListener('close', () => { if (channel === ch) channel = null; });
  };

  // 1) Channels this page creates.
  const origCreate = RTCPeerConnection.prototype.createDataChannel;
  RTCPeerConnection.prototype.createDataChannel = function (...args) {
    const ch = origCreate.apply(this, args);
    try { remember(ch); } catch { /* ignore */ }
    return ch;
  };

  // 2) Channels the other side opens.
  const OrigPC = window.RTCPeerConnection;
  function PatchedPC(...args) {
    const pc = new OrigPC(...args);
    try { pc.addEventListener('datachannel', (e) => remember(e.channel)); } catch { /* ignore */ }
    return pc;
  }
  PatchedPC.prototype = OrigPC.prototype;
  Object.setPrototypeOf(PatchedPC, OrigPC);
  window.RTCPeerConnection = PatchedPC;

  // 3) Fallback: catch it the first time Meet itself sends on it.
  const origSend = RTCDataChannel.prototype.send;
  RTCDataChannel.prototype.send = function (data) {
    if (this.label === LABEL && channel !== this) remember(this);
    return origSend.call(this, data);
  };

  // ---- protobuf encoding of a reaction message ----
  // Observed format: 0a{ 0a{ 08 01, 12{ 0a{ 0a{ <utf8 emoji> } } } } }
  const varint = (n) => {
    const out = [];
    while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n >>>= 7; }
    out.push(n);
    return out;
  };
  const field = (tag, bytes) => [tag, ...varint(bytes.length), ...bytes];

  function encodeReaction(emoji) {
    const e = [...new TextEncoder().encode(emoji)];
    const l3 = field(0x0a, e);
    const l2 = field(0x0a, l3);
    const l1 = [0x08, 0x01, ...field(0x12, l2)];
    const l0 = field(0x0a, l1);
    return new Uint8Array(field(0x0a, l0));
  }

  const reply = (id, ok, reason) =>
    window.postMessage({ source: 'mep-main', type: 'result', id, ok, reason }, '*');

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const msg = ev.data;
    if (!msg || msg.source !== 'mep-content') return;

    if (msg.type === 'status') {
      reply(msg.id, !!(channel && channel.readyState === 'open'));
      return;
    }
    if (msg.type === 'react') {
      const emoji = String(msg.emoji || '');
      if (!emoji || emoji.length > 40) return reply(msg.id, false, 'too-long');
      if (!channel || channel.readyState !== 'open') return reply(msg.id, false, 'no-channel');
      try {
        origSend.call(channel, encodeReaction(emoji));
        reply(msg.id, true);
      } catch (err) {
        reply(msg.id, false, String(err && err.message || err));
      }
    }
  });
})();
