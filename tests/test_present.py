"""
Tests for the presented-tab controls: the real extension in Chromium, really sharing a tab.

    python tests/test_present.py          # CHROME_PATH=/path/to/chrome to pick a browser

Playwright serves made-up pages for meet.google.com and a few video sites. Chrome's
--auto-select-tab-capture-source-by-title flag picks the tab titled "Share me" in the share
dialog. Chrome's own permission prompt can't be clicked by a test, so most tests run a copy
of the extension where the optional website and file access is already granted.
"""
import asyncio
import json
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
CLIP = (ROOT / "tests" / "clip.webm").read_bytes()
MEET = "https://meet.google.com/abc-defg-hij"
OUT = os.environ.get("SCREENSHOTS")  # folder for screenshots of the bar

# The clip is loaded as a blob so that seeking works without HTTP range requests.
PLAYER = """<video id="v" muted loop controls style="width:{w}px"></video><script>
fetch('/clip.webm').then(r => r.blob()).then(b => {{ v.src = URL.createObjectURL(b); }});</script>"""
PAGES = {
    "https://video.example/": "<title>Share me</title>" + PLAYER.format(w=640),
    "https://video.example/next": "<title>Share me</title>" + PLAYER.format(w=480),
    "https://other.example/": "<title>Other</title>" + PLAYER.format(w=900),
    "https://embed.example/": '<title>Share me</title><iframe src="https://player.example/" width="700" height="420"></iframe>',
    "https://player.example/": PLAYER.format(w=640),
    "https://plain.example/": "<title>Share me</title><p>No video here</p>",
    "https://docs.google.com/": "<title>Share me</title>" + PLAYER.format(w=640),
    # A Netflix-like player in German, with its always-present "next episode" control.
    "https://www.netflix.com/watch/1": "<title>Share me</title>" + PLAYER.format(w=640) + """
      <button id="next" aria-label="Next Episode" onclick="hits.push('next')" style="position:absolute;left:20px;top:20px">&gt;</button>
      <button id="skip" data-uia="player-skip-intro" onclick="hits.push('intro'); this.remove()"
        style="position:absolute;left:400px;top:250px">Intro überspringen</button><script>hits = []</script>""",
    # Any other site: only the button's text gives it away.
    "https://show.example/": "<title>Share me</title>" + PLAYER.format(w=640) + """
      <a href="#x" style="position:absolute;left:20px;top:20px">Skip to content</a>
      <button style="position:absolute;left:900px;top:20px" onclick="hits.push('outside')">Skip Intro</button>
      <div id="recap" role="button" hidden style="position:absolute;left:400px;top:250px"
        onclick="hits.push('recap'); this.hidden = true">Skip Recap</div>
      <button id="next" onclick="hits.push('next')" style="position:absolute;left:400px;top:200px">Next Episode</button>
      <script>hits = []</script>""",
    MEET: """<title>Meet</title><body style="background:#111;margin:0;height:100vh">
      <button id="present">Present</button><textarea id="chat"></textarea>
      <div id="menu" role="menu" hidden><button role="menuitem">Item</button></div>
      <div role="toolbar" style="position:fixed;bottom:80px;left:45%"><button data-emoji="👍">👍</button><button data-emoji="🎉">🎉</button></div>
      <div style="position:fixed;bottom:16px;left:45%"><button data-is-muted="true" style="height:40px">mic</button></div>
      <script>window.keys = [];
      addEventListener('keydown', e => keys.push(e.key));
      present.onclick = async () => { window.shared = null;
        const s = await navigator.mediaDevices.getDisplayMedia({ video: true });
        window.track = s.getVideoTracks()[0]; window.shared = track.getSettings().displaySurface; };</script>""",
}
failures = []


def check(name, cond, detail=""):
    print(f"  {'PASS' if cond else 'FAIL'}  {name}{'  (' + str(detail) + ')' if detail != '' else ''}")
    if not cond:
        failures.append(name)


async def until(fn, want=True, timeout=5.0):
    """Polls an async function until it returns `want` (or a truthy value)."""
    end = asyncio.get_running_loop().time() + timeout
    while True:
        got = await fn()
        if (got == want) or (want is True and got):
            return True
        if asyncio.get_running_loop().time() > end:
            return False
        await asyncio.sleep(0.1)


def copy_extension(folder, granted):
    for f in ["background.js", "content.js", "present.js", "present-main.js", "media-tab.js",
              "reactions-main.js", "emoji-data.js"]:
        shutil.copy(ROOT / f, folder)
    shutil.copytree(ROOT / "icons", Path(folder) / "icons")
    m = json.loads((ROOT / "manifest.json").read_text())
    if granted:  # True = everything, "sites" = websites but not local files
        m["host_permissions"] = [o for o in m["optional_host_permissions"] if granted is True or o != "file:///*"]
    (Path(folder) / "manifest.json").write_text(json.dumps(m))


class Browser:
    def __init__(self, p, granted=True):
        self.p, self.granted = p, granted

    async def __aenter__(self):
        self.dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        ext = Path(self.dir.name) / "ext"
        ext.mkdir()
        copy_extension(ext, self.granted)
        kw = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {"channel": "chromium"}
        self.ctx = await self.p.chromium.launch_persistent_context(
            str(Path(self.dir.name) / "profile"), headless=True, viewport={"width": 1280, "height": 760}, **kw,
            args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}",
                  "--auto-select-tab-capture-source-by-title=Share me", "--autoplay-policy=no-user-gesture-required"])
        self.errors = []

        async def serve(route):
            url = route.request.url.split("?")[0]
            if url.endswith("/clip.webm"):
                await route.fulfill(status=200, body=CLIP, content_type="video/webm")
            elif url in PAGES:
                await route.fulfill(status=200, body=PAGES[url], content_type="text/html; charset=utf-8")
            else:
                await route.fulfill(status=404, body="")
        await self.ctx.route(re.compile("^https?://"), serve)
        return self

    async def __aexit__(self, *_):
        await self.ctx.close()
        self.dir.cleanup()

    async def open(self, url):
        # Titles are fixed in PAGES: Chrome picks the tab to share by title and may not have
        # noticed yet if a test has just changed one. Have only one "Share me" tab open.
        page = await self.ctx.new_page()
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        await page.goto(url)
        return page

    async def present(self, meet):
        await meet.bring_to_front()
        await meet.click("#present")
        await meet.wait_for_function("window.shared", timeout=8000)


bar = lambda meet: meet.locator("#meet-emoji-plus-present .bar.show")
time_of = lambda page: page.evaluate("Math.round(document.querySelector('video').currentTime)")
paused = lambda page: page.evaluate("document.querySelector('video').paused")


async def set_time(page, t):
    await page.evaluate("t => { const v = document.querySelector('video'); v.pause(); v.currentTime = t; }", t)


async def test_controls(p):
    print("Controls for the presented tab")
    async with Browser(p) as b:
        video, other = await b.open("https://video.example/"), await b.open("https://other.example/")
        await other.wait_for_function("v.readyState > 1")
        await set_time(other, 20)
        meet = await b.open(MEET)
        await meet.wait_for_timeout(500)
        check("no bar before presenting", await bar(meet).count() == 0)
        await meet.keyboard.press("k")
        check("keys reach Meet before presenting", await meet.evaluate("keys") == ["k"])

        await b.present(meet)
        check("a tab is shared", await meet.evaluate("window.shared") == "browser")
        check("bar appears for the shared tab", await until(bar(meet).count))
        box = await bar(meet).bounding_box()
        row = await meet.locator("[data-emoji]").first.bounding_box()
        check("bar starts centred above the reactions", box and abs(box["x"] + box["width"] / 2 - 640) < 12
              and box["y"] + box["height"] < row["y"], box)

        await set_time(video, 30)
        await meet.evaluate("keys.length = 0")
        await meet.keyboard.press("ArrowRight")
        check("right arrow goes 5 s forward", await until(lambda: time_of(video), 35), await time_of(video))
        await meet.keyboard.press("ArrowLeft")
        await meet.keyboard.press("ArrowLeft")
        check("left arrow goes 5 s back", await until(lambda: time_of(video), 25), await time_of(video))
        clock = meet.locator("#meet-emoji-plus-present .time")
        check("bar shows the time", await until(clock.text_content, "0:25 / 1:00"), await clock.text_content())
        await meet.keyboard.press("k")
        check("K plays", await until(lambda: paused(video), False))
        check("button offers pause while playing", await until(
            lambda: meet.locator("#meet-emoji-plus-present .toggle").get_attribute("aria-label"), "Pause"))
        await meet.keyboard.press("k")
        check("K pauses", await until(lambda: paused(video), True))
        check("Meet doesn't also react to those keys", await meet.evaluate("keys") == [], await meet.evaluate("keys"))
        check("Meet stays the tab in front", await meet.evaluate("document.hasFocus()"))

        await set_time(video, 30)
        ui = meet.locator("#meet-emoji-plus-present")
        await ui.locator(".forward").click()
        check("bar: forward", await until(lambda: time_of(video), 35))
        await ui.locator(".back").click()
        check("bar: back", await until(lambda: time_of(video), 30))
        await ui.locator(".toggle").click()
        check("bar: play", await until(lambda: paused(video), False))
        if OUT:
            await meet.wait_for_timeout(600)
            await meet.screenshot(path=f"{OUT}/bar.png")
        await ui.locator(".toggle").click()
        check("bar: pause", await until(lambda: paused(video), True))
        await set_time(video, 2)
        await meet.keyboard.press("ArrowLeft")
        check("going back stops at the start", await until(lambda: time_of(video), 0))

        # Keys that mean something else are left alone.
        await set_time(video, 30)
        await meet.click("#chat")
        await meet.keyboard.type("k ok")
        await meet.keyboard.press("ArrowLeft")
        await meet.wait_for_timeout(300)
        check("ignored while typing", await time_of(video) == 30 and await paused(video)
              and await meet.evaluate("chat.value") == "k ok")
        await meet.evaluate("chat.blur(); menu.hidden = false")
        await meet.keyboard.press("ArrowRight")
        await meet.wait_for_timeout(300)
        check("ignored while a menu is open", await time_of(video) == 30)
        await meet.evaluate("menu.hidden = true")
        await meet.keyboard.press("Control+ArrowRight")
        await meet.wait_for_timeout(300)
        check("ignored with Ctrl", await time_of(video) == 30)
        await meet.keyboard.press("Alt+e")
        await meet.wait_for_timeout(300)
        await meet.keyboard.press("ArrowRight")
        await meet.wait_for_timeout(300)
        check("ignored while the emoji picker is open", await time_of(video) == 30)

        # The off switch.
        picker = meet.locator("#meet-emoji-plus-root")
        await picker.locator(".gear").click()
        check("switch is on by default", await picker.locator(".opt-present").is_checked())
        if OUT:
            await meet.screenshot(path=f"{OUT}/settings.png")
        await picker.locator(".opt-present").uncheck()
        await meet.keyboard.press("Alt+e")
        check("switching off hides the bar", await until(bar(meet).count, 0))
        await meet.keyboard.press("ArrowRight")
        await meet.wait_for_timeout(300)
        check("switching off frees the keys", await time_of(video) == 30)
        await meet.keyboard.press("Alt+e")  # settings are still open from before
        await picker.locator(".opt-present").check()
        await meet.keyboard.press("Alt+e")
        check("switching on brings the bar back", await until(bar(meet).count))

        # Dragging.
        g = await bar(meet).bounding_box()
        await meet.mouse.move(g["x"] + 14, g["y"] + 22)
        await meet.mouse.down()
        await meet.mouse.move(120, 200, steps=5)
        await meet.mouse.up()
        d = await bar(meet).bounding_box()
        check("bar can be dragged", abs(d["x"] - 106) < 3 and abs(d["y"] - 178) < 3, d)

        # The shared tab opens another page.
        await video.goto("https://video.example/next")
        await video.wait_for_function("v.readyState > 1")
        await set_time(video, 10)
        await until(clock.text_content, "0:10 / 1:00")
        await meet.keyboard.press("ArrowRight")
        check("still works after the shared tab changes page", await until(lambda: time_of(video), 15), await time_of(video))
        d2 = await bar(meet).bounding_box()
        check("bar stays where it was dragged", d2 and abs(d2["x"] - d["x"]) < 3 and abs(d2["y"] - d["y"]) < 3, d2)

        await meet.evaluate("window.copy = track.clone(); track.stop()")
        await meet.wait_for_timeout(900)
        check("Meet switching to a copy of the track keeps the bar", await bar(meet).count() == 1)
        await meet.evaluate("copy.stop()")
        check("bar goes away when sharing stops", await until(bar(meet).count, 0))
        await meet.keyboard.press("ArrowRight")
        await meet.wait_for_timeout(300)
        check("keys are free when sharing stops", await time_of(video) == 15)

        await b.present(meet)
        check("sharing again brings it back", await until(bar(meet).count))
        await meet.reload()
        await meet.wait_for_timeout(600)
        check("no bar after reloading Meet", await bar(meet).count() == 0)
        await b.present(meet)
        await until(bar(meet).count)
        d3 = await bar(meet).bounding_box()
        check("position is remembered after a reload", d3 and abs(d3["x"] - d["x"]) < 3, d3)
        check("the other tab's video was never touched", await time_of(other) == 20 and await paused(other))
        check("no page errors", not b.errors, b.errors)


async def test_kinds_of_tab(p):
    print("Kinds of shared tab")
    async with Browser(p) as b:
        embed = await b.open("https://embed.example/")
        meet = await b.open(MEET)
        await b.present(meet)
        check("player embedded from another site: bar appears", await until(bar(meet).count))
        frame = embed.frame(url="https://player.example/")
        await set_time(frame, 30)
        await meet.keyboard.press("ArrowRight")
        check("player embedded from another site: seeks", await until(lambda: time_of(frame), 35))
        await meet.evaluate("track.stop()")
        await until(bar(meet).count, 0)
        await embed.close()

        plain = await b.open("https://plain.example/")
        await b.present(meet)
        await meet.wait_for_timeout(1500)
        await meet.evaluate("keys.length = 0")
        await meet.keyboard.press("ArrowRight")
        check("no video: nothing shown, keys reach Meet", await bar(meet).count() == 0
              and await meet.evaluate("keys") == ["ArrowRight"])
        await plain.evaluate("""() => { const v = document.createElement('video'); v.muted = true; v.style.width = '640px';
            fetch('https://plain.example/clip.webm').then(r => r.blob()).then(b => { v.src = URL.createObjectURL(b); document.body.append(v); }); }""")
        check("video added later: bar appears", await until(bar(meet).count))
        await meet.evaluate("track.stop()")
        await until(bar(meet).count, 0)
        await plain.close()

        docs = await b.open("https://docs.google.com/")
        await docs.evaluate("navigator.mediaDevices.setCaptureHandleConfig({ handle: 'docs', permittedOrigins: ['*'] })")
        await b.present(meet)
        await meet.wait_for_timeout(1500)
        check("Google Docs keeps its own capture handle", await meet.evaluate("track.getCaptureHandle().handle") == "docs"
              and await bar(meet).count() == 0)
        check("no page errors", not b.errors, b.errors)


async def test_skip(p):
    print("The site's own skip button")
    async with Browser(p) as b:
        meet = await b.open(MEET)
        ui = meet.locator("#meet-emoji-plus-present")
        skip = ui.locator(".skip:visible")
        hits = lambda page: page.evaluate("hits.join()")

        netflix = await b.open("https://www.netflix.com/watch/1")
        await b.present(meet)
        check("Netflix: bar offers the site's button, in its language", await until(skip.count)
              and await skip.text_content() == "Intro überspringen (S)")
        if OUT:
            await meet.screenshot(path=f"{OUT}/skip.png")
        check("Netflix: no seek buttons", await ui.locator(".back:visible, .forward:visible").count() == 0)
        await set_time(netflix, 30)
        await meet.evaluate("keys.length = 0")
        await meet.keyboard.press("ArrowRight")
        await meet.wait_for_timeout(300)
        check("Netflix: arrows go to Meet, the video is not moved", await time_of(netflix) == 30
              and await meet.evaluate("keys") == ["ArrowRight"])
        await meet.click("#chat")
        await meet.keyboard.type("s")
        await meet.wait_for_timeout(300)
        check("S is ignored while typing", await hits(netflix) == "" and await meet.evaluate("chat.value") == "s")
        await meet.evaluate("chat.blur(); keys.length = 0")
        await meet.keyboard.press("s")
        check("Netflix: S skips the intro", await until(lambda: hits(netflix), "intro"), await hits(netflix))
        check("Meet doesn't also react to S", await meet.evaluate("keys") == [])
        check("the button leaves the bar", await until(skip.count, 0))
        await meet.keyboard.press("s")
        await meet.wait_for_timeout(300)
        check("no skip button: S goes to Meet", await meet.evaluate("keys") == ["s"] and await hits(netflix) == "intro")
        await meet.keyboard.press("k")
        check("Netflix: K plays", await until(lambda: paused(netflix), False))
        await meet.evaluate("track.stop()")
        await until(bar(meet).count, 0)
        await netflix.close()

        show = await b.open("https://show.example/")
        await show.wait_for_function("v.readyState > 1")
        await set_time(show, 5)
        await b.present(meet)
        await until(bar(meet).count)
        await meet.wait_for_timeout(700)
        check("other links and buttons are not mistaken for it", await skip.count() == 0)
        await show.evaluate("recap.hidden = false")
        check("other sites: found by its text", await until(skip.count) and await skip.text_content() == "Skip Recap (S)")
        await skip.click()
        check("the bar's button works too", await until(lambda: hits(show), "recap"), await hits(show))
        check("Next Episode is not offered early", await until(skip.count, 0))
        await set_time(show, 55)
        check("Next Episode is offered at the end", await until(skip.count) and await skip.text_content() == "Next Episode (S)")
        await meet.keyboard.press("S")
        check("S goes to the next episode", await until(lambda: hits(show), "recap,next"), await hits(show))
        check("no page errors", not b.errors, b.errors)


async def set_file_switch(b, on):
    """Chrome's "Allow access to file URLs" switch (on for unpacked, off for store installs)."""
    page = await b.ctx.new_page()
    await page.goto("chrome://extensions")
    await page.evaluate("""async (on) => {
        const api = chrome.developerPrivate;
        await api.updateProfileConfiguration({ inDeveloperMode: true });
        const [e] = await api.getExtensionsInfo();
        if (e.fileAccess.isActive !== on) await api.updateExtensionConfiguration({ extensionId: e.id, fileAccess: on });
        await new Promise(r => setTimeout(r, 1000)); }""", on)
    await page.close()


async def test_local_files(p):
    print("Video files opened from the computer")
    with tempfile.TemporaryDirectory() as d:
        clip = Path(d) / "Share me.webm"
        clip.write_bytes(CLIP)

        async with Browser(p) as b:
            video = await b.open(clip.as_uri())
            meet = await b.open(MEET)
            await b.present(meet)
            check("bar appears for a video file", await until(bar(meet).count))
            await set_time(video, 30)
            await meet.keyboard.press("ArrowRight")
            check("seeks a video file", await until(lambda: time_of(video), 35), await time_of(video))
            await meet.keyboard.press("k")
            check("plays a video file", await until(lambda: paused(video), False))
            check("no page errors", not b.errors, b.errors)

        async with Browser(p, granted="sites") as b:
            await b.open(clip.as_uri())
            meet = await b.open(MEET)
            ask = meet.locator("#meet-emoji-plus-present .ask.show")
            await b.present(meet)
            check("website access only: offers file access", await until(ask.count)
                  and await ask.locator(".allow").text_content() == "Allow"
                  and "video file" in await ask.locator(".msg").text_content())

        async with Browser(p) as b:
            await set_file_switch(b, False)
            files = await b.open(clip.as_uri())
            meet = await b.open(MEET)
            ask = meet.locator("#meet-emoji-plus-present .ask.show")
            await b.present(meet)
            check("Chrome's file switch off: says what to turn on", await until(ask.count)
                  and "Allow access to file URLs" in await ask.locator(".msg").text_content())
            if OUT:
                await meet.screenshot(path=f"{OUT}/file.png")
            async with b.ctx.expect_page() as opened:
                await ask.locator(".allow").click()
            settings = await opened.value
            check("button opens the extension's settings", await until(
                lambda: settings.evaluate("location.href.startsWith('chrome://extensions/?id=')")), settings.url)
            await meet.bring_to_front()
            await ask.locator(".x").click()
            await meet.evaluate("track.stop()")
            await meet.wait_for_timeout(700)
            await b.present(meet)
            await meet.wait_for_timeout(2500)
            check("Not now is remembered", await ask.count() == 0)
            await meet.evaluate("track.stop()")
            await meet.wait_for_timeout(700)
            await files.close()
            await b.open("https://video.example/")
            await meet.bring_to_front()
            await b.present(meet)
            check("websites still work with the switch off", await until(bar(meet).count))
            check("no page errors", not b.errors, b.errors)


async def test_not_a_tab(p):
    print("Sharing a window or screen")
    async with Browser(p) as b:
        await b.open("https://video.example/")
        meet = await b.open(MEET)
        await meet.evaluate("""() => { const get = MediaStreamTrack.prototype.getSettings;
            MediaStreamTrack.prototype.getSettings = function () { return { ...get.call(this), displaySurface: 'window' }; }; }""")
        await b.present(meet)
        await meet.wait_for_timeout(1500)
        await meet.keyboard.press("ArrowRight")
        check("nothing shown, keys reach Meet", await bar(meet).count() == 0 and await meet.evaluate("keys") == ["ArrowRight"])


async def test_without_access(p):
    print("Without the optional website access (every user right after updating)")
    async with Browser(p, granted=False) as b:
        video = await b.open("https://video.example/")
        meet = await b.open(MEET)
        ask = meet.locator("#meet-emoji-plus-present .ask.show")
        await meet.wait_for_timeout(500)
        check("nothing is asked until a tab is shared", await ask.count() == 0)
        await b.present(meet)
        check("one small request in Meet", await until(ask.count))
        if OUT:
            await meet.screenshot(path=f"{OUT}/ask.png")
        check("other tabs are left alone", await meet.evaluate("track.getCaptureHandle()") is None
              and not await video.evaluate("!!window.__mepMedia"))
        await meet.keyboard.press("k")
        check("keys reach Meet", await meet.evaluate("keys") == ["k"])
        await ask.locator(".x").click()
        check("Not now closes it", await ask.count() == 0)
        await meet.reload()
        await b.present(meet)
        await meet.wait_for_timeout(1000)
        check("and it doesn't come back", await ask.count() == 0)
        check("no page errors", not b.errors, b.errors)


async def main():
    async with async_playwright() as p:
        for t in (test_controls, test_kinds_of_tab, test_skip, test_local_files, test_not_a_tab, test_without_access):
            await t(p)
    print(f"\n{'All tests passed' if not failures else str(len(failures)) + ' failed: ' + ', '.join(failures)}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    asyncio.run(main())
