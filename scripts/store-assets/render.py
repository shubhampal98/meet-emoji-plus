"""
Renders all Chrome Web Store images and the extension icons.

    pip install playwright pillow && playwright install chromium
    python scripts/store-assets/render.py      # optional: CHROME_PATH=/path/to/chrome

Needs the "Noto Color Emoji" and "Inter" fonts installed.
Writes store-assets/*.png and icons/icon{16,48,128}.png.
The screenshots load the real extension (content.js etc.) into the scenes from scenes.py.
"""
import asyncio
import json
import os
import subprocess
import sys

from PIL import Image
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
BUILD = os.path.join(HERE, "build")
ASSETS = os.path.join(ROOT, "store-assets")
ICONS = os.path.join(ROOT, "icons")

STORAGE_STUB = "window.chrome={storage:{local:{_d:{},get(k,cb){cb(this._d)},set(o){Object.assign(this._d,o)}}}};"
ANIMATED = json.dumps({"icons": [{"codepoint": c} for c in ["1f600", "1f389", "1f525", "1f44d"]]})

# floats drawn on the left like Meet's own reactions: (emoji, who, left %, bottom px, opacity)
SCENES = {
    "scene-standup": {
        "out": "screenshot-1-standup-1280x800.png",
        "floats": [("👍", "You", 30, 40, 1), ("🎉", "Riya", 70, 150, .95), ("💯", "Kabir", 62, 250, .75), ("🙌", "Meera", 28, 330, .45)],
        "picker": {"tab": 1},
    },
    "scene-movie": {
        "out": "screenshot-2-movie-night-1280x800.png",
        "floats": [("🍿", "You", 28, 30, 1), ("😱", "Kabir", 70, 120, .95), ("🤩", "Meera", 30, 210, .85), ("🍿", "Riya", 66, 300, .6), ("🌙", "You", 34, 370, .4)],
        "picker": None,
    },
    "scene-game": {
        "out": "screenshot-3-game-night-1280x800.png",
        "floats": [("🐱", "Isha", 30, 40, 1), ("🤔", "You", 70, 140, .9), ("😂", "Meera", 28, 240, .7), ("🎨", "Arjun", 64, 330, .45)],
        "picker": {"search": "cat"},
    },
}


async def shot(browser, url, w, h, path, transparent=False):
    page = await browser.new_page(viewport={"width": w, "height": h})
    await page.goto(url)
    await page.wait_for_timeout(400)
    await page.screenshot(path=path, omit_background=transparent)
    await page.close()


async def scene(browser, name, cfg):
    page = await browser.new_page(viewport={"width": 1280, "height": 800})
    await page.route("https://googlefonts.github.io/**", lambda r: r.fulfill(
        status=200, body=ANIMATED, headers={"Access-Control-Allow-Origin": "*"}))
    await page.goto("file://" + os.path.join(BUILD, name + ".html"))
    await page.add_script_tag(content=STORAGE_STUB)
    for f in ["reactions-main.js", "emoji-data.js", "content.js"]:
        await page.add_script_tag(path=os.path.join(ROOT, f))
    await page.wait_for_timeout(1000)
    ui = page.locator("#meet-emoji-plus-root")
    picker = cfg["picker"]
    if picker:
        await ui.locator(".plus").click()
        await page.wait_for_timeout(400)
        if "tab" in picker:
            await ui.locator(".tabs button").nth(picker["tab"]).click()
        if "search" in picker:
            await ui.locator(".search").fill(picker["search"])
        await page.wait_for_timeout(400)
    else:
        await ui.locator(".plus").hover()
    await page.evaluate("""(floats) => {
      const cont = document.querySelector('div.hcgJqc');
      for (const [e, who, left, bottom, op] of floats) {
        const s = document.createElement('span'); s.className = 'lm96bb';
        s.style.left = left + '%'; s.style.bottom = bottom + 'px'; s.style.opacity = op;
        const b = document.createElement('div'); b.className = 'sc3hwc';
        const em = document.createElement('span'); em.className = 'emo'; em.style.cssText = 'font-size:40px;line-height:1'; em.textContent = e;
        const n = document.createElement('div'); n.className = 'qP0XIc'; n.textContent = who;
        b.append(em, n); s.append(b); cont.append(s);
      }
    }""", cfg["floats"])
    await page.wait_for_timeout(300)
    await page.screenshot(path=os.path.join(ASSETS, cfg["out"]))
    await page.close()


async def main():
    subprocess.run([sys.executable, os.path.join(HERE, "promo.py")], check=True)
    subprocess.run([sys.executable, os.path.join(HERE, "scenes.py")], check=True)
    os.makedirs(ASSETS, exist_ok=True)
    async with async_playwright() as p:
        kwargs = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
        browser = await p.chromium.launch(**kwargs)
        u = lambda f: "file://" + os.path.join(HERE, f)
        await shot(browser, u("logo.html"), 128, 128, os.path.join(ASSETS, "store-icon-128.png"), True)
        await shot(browser, u("logo_full.html"), 512, 512, os.path.join(BUILD, "logo-512.png"), True)
        await shot(browser, u("build/small.html"), 440, 280, os.path.join(ASSETS, "promo-small-440x280.png"))
        await shot(browser, u("build/marquee.html"), 1400, 560, os.path.join(ASSETS, "promo-marquee-1400x560.png"))
        for name, cfg in SCENES.items():
            await scene(browser, name, cfg)
        await browser.close()

    big = Image.open(os.path.join(BUILD, "logo-512.png")).convert("RGBA")
    for s in (16, 48):
        big.resize((s, s), Image.LANCZOS).save(os.path.join(ICONS, f"icon{s}.png"))
    Image.open(os.path.join(ASSETS, "store-icon-128.png")).save(os.path.join(ICONS, "icon128.png"))
    print("Rendered:", ", ".join(sorted(os.listdir(ASSETS))))


if __name__ == "__main__":
    asyncio.run(main())
