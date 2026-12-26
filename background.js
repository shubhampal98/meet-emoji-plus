/* Meet Emoji Plus — background service worker for the presented-tab controls.
 *
 * Does nothing until a Meet tab reports that it is sharing a Chrome tab AND the user has
 * allowed the optional website access. Then it finds the shared tab with Chrome's Capture
 * Handle API, runs media-tab.js in that one tab, and passes messages between the two.
 *
 * State lives in chrome.storage.session because Chrome stops idle service workers. */
'use strict';

const SITES = { origins: ['http://*/*', 'https://*/*'] };
// Video files opened from the computer. Chrome only lets us ask for this while the user has
// "Allow access to file URLs" on; asking anyway makes the whole request fail.
const FILES = { origins: ['file:///*'] };
const MEET = 'https://meet.google.com';
const PREFIX = 'mep-';
// Google's editors use the capture handle themselves, and Netflix breaks when a script seeks.
const SKIP = /^https?:\/\/(docs\.google\.com|([^/]+\.)?netflix\.com)(\/|$)/;

const key = (meetTab) => `present:${meetTab}`;
const load = async (meetTab) => (await chrome.storage.session.get(key(meetTab)))[key(meetTab)] || null;
const save = (meetTab, s) => chrome.storage.session.set({ [key(meetTab)]: s });
const allowed = () => chrome.permissions.contains(SITES);
const fileSwitch = () => chrome.extension.isAllowedFileSchemeAccess();
const tell = (tabId, msg) => chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }).catch(() => {});

// One change at a time per Meet tab, so overlapping messages can't undo each other.
const queues = new Map();
function inOrder(meetTab, fn) {
  const run = (queues.get(meetTab) || Promise.resolve()).then(fn).catch(() => {});
  queues.set(meetTab, run);
  run.then(() => { if (queues.get(meetTab) === run) queues.delete(meetTab); });
  return run;
}

async function setHandle(tabId, handle) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [handle, MEET],
      func: (h, origin) => {
        if (!navigator.mediaDevices || !navigator.mediaDevices.setCaptureHandleConfig) return;
        navigator.mediaDevices.setCaptureHandleConfig(
          h ? { handle: h, exposeOrigin: false, permittedOrigins: [origin] } : {},
        );
      },
    });
  } catch { /* pages Chrome doesn't let extensions touch */ }
}

// Give open tabs a temporary ID. The one Meet is sharing then shows up in Meet as the
// capture handle. The tab on top in each window comes first: it is nearly always the one.
async function probe(meetTab, activeOnly) {
  const tabs = (await chrome.tabs.query(activeOnly ? { active: true } : {}))
    .filter((t) => t.id !== meetTab && !t.discarded && /^(https?|file):/.test(t.url || '') && !SKIP.test(t.url));
  await Promise.all(tabs.map((t) => setHandle(t.id, PREFIX + t.id)));
  return tabs.map((t) => t.id);
}

const inject = (tabId) => chrome.scripting
  .executeScript({ target: { tabId, allFrames: true }, files: ['media-tab.js'] }).catch(() => {});

async function clear(ids, except) {
  await Promise.all([...new Set(ids)].filter((id) => id !== except).map((id) => setHandle(id, '')));
}

async function onShare(meetTab, handle) {
  const s = (await load(meetTab)) || { tab: null, probed: [], frames: {} };
  if (!(await allowed())) {
    return tell(meetTab, { type: 'mep-present', view: 'ask', files: await fileSwitch() });
  }

  const id = handle && handle.startsWith(PREFIX) ? Number(handle.slice(PREFIX.length)) : null;
  if (id) {
    if (s.tab === id) return null;
    await clear(s.probed, id);
    await save(meetTab, { tab: id, probed: [id], frames: {} });
    await tell(meetTab, { type: 'mep-present', view: 'none' });
    return inject(id);
  }
  // No ID yet, or the shared tab moved to a new page or was swapped for another one.
  // A handle that isn't ours belongs to the site itself: leave that tab alone.
  if (s.tab) await chrome.tabs.sendMessage(s.tab, { type: 'mep-media-stop' }).catch(() => {});
  const probed = handle ? [] : await probe(meetTab, true);
  await save(meetTab, { tab: null, probed: [...new Set([...s.probed, ...probed])], frames: {} });
  await tell(meetTab, { type: 'mep-present', view: 'none' });
  if (!handle) setTimeout(() => inOrder(meetTab, () => widen(meetTab)), 700);
  return null;
}

// Nothing matched among the tabs on top: try the rest.
async function widen(meetTab) {
  const s = await load(meetTab);
  if (!s || s.tab) return;
  const probed = await probe(meetTab, false);
  await save(meetTab, { ...s, probed: [...new Set([...s.probed, ...probed])] });
  setTimeout(() => inOrder(meetTab, () => checkFiles(meetTab)), 700);
}

// Still no match. Without file access Chrome hides local files from us, so if there is a tab
// we can't see that isn't one of Chrome's own pages, a video file is probably being shared.
async function checkFiles(meetTab) {
  const s = await load(meetTab);
  if (!s || s.tab || await chrome.permissions.contains(FILES)) return;
  for (const t of await chrome.tabs.query({})) {
    if (t.url || t.discarded) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => {} });
    } catch (e) {
      if (!/must request permission/.test(e.message)) continue; // chrome:// pages, the store…
      await tell(meetTab, { type: 'mep-present', view: 'file', files: await fileSwitch() });
      return;
    }
  }
}

async function onStop(meetTab) {
  const s = await load(meetTab);
  if (!s) return;
  await chrome.storage.session.remove(key(meetTab));
  if (s.tab) chrome.tabs.sendMessage(s.tab, { type: 'mep-media-stop' }).catch(() => {});
  if (await allowed()) await clear(s.probed);
}

// The frame to control: playing beats paused, then the biggest player.
function best(frames) {
  return Object.entries(frames)
    .map(([frameId, m]) => ({ frameId: Number(frameId), ...m }))
    .sort((a, b) => (b.playing - a.playing) || (b.area - a.area))[0] || null;
}

async function onMediaState(tabId, frameId, media) {
  const all = await chrome.storage.session.get(null);
  for (const [k, s] of Object.entries(all)) {
    if (!k.startsWith('present:') || s.tab !== tabId) continue;
    const meetTab = Number(k.slice(8));
    await inOrder(meetTab, async () => {
      const now = await load(meetTab);
      if (!now || now.tab !== tabId) return;
      if (media) now.frames[frameId] = media; else delete now.frames[frameId];
      await save(meetTab, now);
      const b = best(now.frames);
      await tell(meetTab, b ? { type: 'mep-present', view: 'media', media: b } : { type: 'mep-present', view: 'none' });
    });
  }
}

async function onCommand(meetTab, cmd) {
  const s = await load(meetTab);
  const b = s && s.tab && best(s.frames);
  if (!b) return;
  try {
    await chrome.tabs.sendMessage(s.tab, { type: 'mep-media-cmd', cmd }, { frameId: b.frameId });
  } catch {
    await onMediaState(s.tab, b.frameId, null); // that frame is gone
  }
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const tabId = sender.tab && sender.tab.id;
  if (tabId == null || !m) return undefined;

  if (m.type === 'mep-media-state') {
    onMediaState(tabId, sender.frameId, m.media);
    return undefined;
  }
  // Everything below may only come from Meet.
  if (!(sender.url || '').startsWith(`${MEET}/`)) return undefined;
  if (m.type === 'mep-allow') {
    // Must be called straight away: Chrome only allows it as part of the user's click.
    const origins = m.files ? [...SITES.origins, ...FILES.origins] : SITES.origins;
    chrome.permissions.request({ origins }).then((ok) => reply({ ok }), () => reply({ ok: false }));
    return true;
  }
  if (m.type === 'mep-settings') chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
  else if (m.type === 'mep-share') inOrder(tabId, () => onShare(tabId, m.handle));
  else if (m.type === 'mep-share-stop') inOrder(tabId, () => onStop(tabId));
  else if (m.type === 'mep-cmd') onCommand(tabId, m.cmd);
  else if (m.type === 'mep-rescan') {
    // Players are often added after the page has loaded, sometimes in a new frame.
    inOrder(tabId, async () => { const s = await load(tabId); if (s && s.tab) await inject(s.tab); });
  }
  return undefined;
});

chrome.tabs.onRemoved.addListener((tabId) => { inOrder(tabId, () => onStop(tabId)); });
