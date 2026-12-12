"""
End-to-end tests for Meet Emoji Plus, run against mock Meet pages with Playwright.

    pip install playwright && playwright install chromium
    python tests/run_tests.py            # or: CHROME_PATH=/path/to/chrome python tests/run_tests.py

The mock pages copy the parts of Meet the extension touches: the reaction bar
(button[data-emoji]), the reaction layer (div.hcgJqc) and the chat panel.
Reactions go over a real WebRTC data channel between two local peers, so the
exact bytes the extension sends are checked.
"""
import asyncio
import base64
import json
import os
import sys
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
TESTS = ROOT / "tests"

STORAGE_STUB = (
    "window.chrome={storage:{local:{_d:{},get(k,cb){cb(this._d)},set(o){Object.assign(this._d,o)}}}};"
)
# 1x1 PNG served as Meet's animated image in the hover test.
TINY_PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==")
ANIMATED_LIST = json.dumps({"icons": [{"codepoint": c} for c in ["1f984", "1f525", "1f389"]]})

# Two local peers joined by a "reactions" data channel; whatever arrives on either
# end is decoded (skip the 10 wrapper bytes + inner tag/len) into window.got.
LOOPBACK = """(async () => {
  window.got = [];
  const a = window.pa = new RTCPeerConnection(), b = window.pb = new RTCPeerConnection();
  a.onicecandidate = e => e.candidate && b.addIceCandidate(e.candidate);
  b.onicecandidate = e => e.candidate && a.addIceCandidate(e.candidate);
  const listen = c => { c.binaryType = 'arraybuffer';
    c.onmessage = m => window.got.push(new TextDecoder().decode(new Uint8Array(m.data).slice(12))); };
  b.ondatachannel = e => { window.bch = e.channel; listen(e.channel); };
  const ch = window.ach = a.createDataChannel('reactions'); listen(ch);
  await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription);
  await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription);
  await new Promise(r => ch.readyState === 'open' ? r() : ch.onopen = r);
  window.ready = true;
})();"""

failures = []


def check(name, cond, detail=""):
    print(f"  {'PASS' if cond else 'FAIL'}  {name}{'  (' + str(detail) + ')' if detail else ''}")
    if not cond:
        failures.append(name)


async def load_extension(page, with_loopback):
    await page.add_script_tag(content=STORAGE_STUB)
    await page.add_script_tag(path=str(ROOT / "reactions-main.js"))
    if with_loopback:
        await page.add_script_tag(content=LOOPBACK)
        await page.wait_for_function("window.ready === true", timeout=10000)
    await page.add_script_tag(path=str(ROOT / "emoji-data.js"))
    await page.add_script_tag(path=str(ROOT / "content.js"))
    await page.wait_for_timeout(800)


async def new_page(browser, errors):
    page = await browser.new_page(viewport={"width": 1280, "height": 800})
    page.on("pageerror", lambda e: errors.append(str(e)))
    await page.route("https://googlefonts.github.io/**", lambda r: r.fulfill(
        status=200, body=ANIMATED_LIST, headers={"Access-Control-Allow-Origin": "*"}))
    await page.route("https://fonts.gstatic.com/**", lambda r: r.fulfill(status=404, body=""))
    return page


async def test_reactions(browser):
    print("Reactions, + button and Meet-style float")
    errors = []
    page = await new_page(browser, errors)
    await page.goto((TESTS / "mock-meet.html").as_uri())
    await load_extension(page, with_loopback=True)
    ui = page.locator("#meet-emoji-plus-root")

    plus = await ui.locator(".plus").bounding_box()
    bar = await page.locator("#bar").bounding_box()
    check("+ button shows right after the reaction bar", plus and plus["x"] >= bar["x"] + bar["width"])

    await ui.locator(".plus").click()
    await page.wait_for_timeout(300)
    check("+ opens the picker", await ui.locator(".panel.open").count() == 1)
    box = await ui.locator(".panel").bounding_box()
    check("Send starts greyed out", await ui.locator(".send.idle").count() == 1)
    check("compact picker is 300x384", box and round(box["width"]) == 300 and round(box["height"]) == 384, box)
    check("grid is 7 emojis wide", await ui.locator(".grid").first.evaluate(
        "g => getComputedStyle(g).gridTemplateColumns.split(' ').length") == 7)

    # Hovering an animated emoji shows Meet's animation image; clicking still sends the emoji.
    await page.route("https://fonts.gstatic.com/**/1f984/**", lambda r: r.fulfill(
        status=200, body=TINY_PNG, headers={"Content-Type": "image/png"}))
    await ui.locator(".search").fill("unicorn")
    await page.wait_for_timeout(150)
    await ui.locator(".grid button").first.hover()
    await page.wait_for_timeout(300)
    check("hover shows Meet's animation", await ui.locator(".grid button img.anim").count() == 1)
    src = await ui.locator(".grid button img.anim").first.get_attribute("src") if await ui.locator(".grid button img.anim").count() else ""
    check("animation is Meet's Noto image", "/notoemoji/" in src and "/1f984/512.webp" in src, src)
    await ui.locator(".grid button").first.click()
    await page.wait_for_timeout(150)
    floats = await page.evaluate("""() => [...document.querySelectorAll('div.hcgJqc > span.lm96bb')].map(s => {
        const t = s.getAnimations()[0].effect.getTiming();
        return { dur: t.duration, easing: t.easing, label: s.querySelector('.qP0XIc').textContent }; })""")
    check("float added to Meet's reaction layer", len(floats) == 1, floats)
    if floats:
        f = floats[0]
        check("float duration 2.2-3.0s", 2200 <= f["dur"] <= 3000, round(f["dur"]))
        check("float easing steps at 30fps", f["easing"] == f"steps({round(f['dur'] * 30 / 1000)}, jump-none)", f["easing"])
        check("float labelled 'You'", f["label"] == "You")

    compose = ui.locator(".compose input")
    await compose.fill("thanks")
    check("6-char text counter", await ui.locator(".count").text_content() == "6/6")
    await ui.locator(".send").click()
    await page.wait_for_timeout(300)

    text_float = await page.evaluate("""() => { const t = [...document.querySelectorAll('span.lm96bb .mep-text')].find(e => e.textContent === 'thanks');
        return t ? getComputedStyle(t).backgroundColor + '|' + getComputedStyle(t).color : ''; }""")
    check("text reaction shows dark text on a light bubble", text_float == "rgb(232, 234, 237)|rgb(32, 33, 36)", text_float)

    await compose.fill("123")
    await ui.locator(".send").click()
    await page.wait_for_timeout(300)

    await compose.fill("🔥🎉")
    await ui.locator(".send").click()
    await page.wait_for_timeout(1800)

    await compose.fill("hello there")
    check("long text switches to chat", await ui.locator(".send").text_content() == "To chat")
    await compose.fill("")
    check("Send is greyed out when empty", await ui.locator(".send.idle").count() == 1)

    chips = await ui.locator(".chip").evaluate_all("cs => cs.map(c => c.textContent)")
    check("quick text chips", chips == ["lol", "+1", "gg", "brb", "wow", "nice"], chips)
    await ui.locator(".chip", has_text="gg").click()
    await page.wait_for_timeout(300)

    check("settings hidden behind the gear", await ui.locator(".settings.open").count() == 0
          and await ui.locator(".opt-react").is_hidden())
    await ui.locator(".gear").click()
    check("gear opens settings", await ui.locator(".settings.open").count() == 1
          and await ui.locator(".opt-react").is_visible())
    await ui.locator(".tabs button").first.click()
    check("clicking elsewhere closes settings", await ui.locator(".settings.open").count() == 0)
    check("no animated-emoji dots", await ui.locator(".grid button.anim").count() == 0)
    await ui.locator(".search").fill("cat")
    await page.wait_for_timeout(200)
    found = await ui.locator(".grid button").evaluate_all("bs => bs.map(b => b.title)")
    check("search matches word starts only", "cat face" in found and "identification card" not in found, len(found))
    support = ui.locator("a.support")
    check("support link points to Buy Me a Coffee",
          await support.get_attribute("href") == "https://buymeacoffee.com/shubhampal98"
          and await support.get_attribute("target") == "_blank")

    got = await page.evaluate("window.got")
    check("reactions sent over the data channel", got == ["🦄", "thanks", "123", "🔥", "🎉", "gg"], got)

    await page.wait_for_timeout(3200)
    check("floats removed after animation", await page.evaluate("document.querySelectorAll('span.lm96bb').length") == 0)

    await ui.locator(".plus").click()
    await page.wait_for_timeout(200)
    check("+ closes the picker", await ui.locator(".panel.open").count() == 0)
    check("no page errors", not errors, errors)
    await page.close()


async def test_tabs(browser):
    print("Category tabs")
    errors = []
    page = await new_page(browser, errors)
    await page.goto((TESTS / "mock-meet.html").as_uri())
    await load_extension(page, with_loopback=False)
    ui = page.locator("#meet-emoji-plus-root")
    await ui.locator(".plus").click()
    await page.wait_for_timeout(300)
    tabs = ui.locator(".tabs button")
    for i in [4, 1, 0, 3, 2, 9, 5, 0, 8, 6, 7]:  # right, then left, then jumping around
        tab = tabs.nth(i)
        name, sec = await tab.get_attribute("title"), await tab.get_attribute("data-sec")
        await tab.click()
        await page.wait_for_timeout(150)
        selected = await ui.locator(".tabs button.sel").get_attribute("title")
        at_top = await page.evaluate("""(sec) => {
            const gw = document.getElementById('meet-emoji-plus-root').shadowRoot.querySelector('.grid-wrap');
            const t = gw.querySelector(`.sec-title[data-sec="${sec}"]`), g = t.nextElementSibling;
            return Math.abs(g.getBoundingClientRect().top - gw.getBoundingClientRect().top - t.offsetHeight) <= 6
                || gw.scrollTop >= gw.scrollHeight - gw.clientHeight - 2; }""", sec)
        check(f"tab '{name}' scrolls and highlights", selected == name and at_top, selected)
    check("no page errors", not errors, errors)
    await page.close()


async def test_chat_fallback(browser):
    print("Chat fallback (no reactions channel)")
    errors = []
    page = await new_page(browser, errors)
    await page.goto((TESTS / "mock-chat.html").as_uri())
    await load_extension(page, with_loopback=False)
    ui = page.locator("#meet-emoji-plus-root")
    await page.keyboard.press("Alt+e")
    await page.wait_for_timeout(300)
    check("Alt+E opens the picker", await ui.locator(".panel.open").count() == 1)
    await ui.locator(".search").fill("party popper")
    await page.wait_for_timeout(200)
    await ui.locator(".grid button").first.click()
    await page.wait_for_timeout(1500)
    check("emoji sent to chat", await page.evaluate("window.sent") == ["🎉"])
    check("chat closed again", await page.evaluate("getComputedStyle(document.getElementById('panel')).display") == "none")
    check("no page errors", not errors, errors)
    await page.close()


async def main():
    async with async_playwright() as p:
        kwargs = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
        browser = await p.chromium.launch(**kwargs)
        await test_reactions(browser)
        await test_tabs(browser)
        await test_chat_fallback(browser)
        await browser.close()
    print(f"\n{'All tests passed' if not failures else str(len(failures)) + ' failed: ' + ', '.join(failures)}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    asyncio.run(main())
