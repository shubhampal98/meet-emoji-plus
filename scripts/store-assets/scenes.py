"""
Builds the HTML for the Chrome Web Store screenshot scenes (1280x800).

Each scene is a generic video-call layout (made-up participants, no Google branding)
with Meet's reaction bar and reaction layer recreated, so the real extension can be
loaded into it by render.py. The shared-screen content (movie, drawing game) is
original artwork drawn with SVG.
"""
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "build") + "/"
os.makedirs(OUT, exist_ok=True)

BASE_CSS = """
* { box-sizing: border-box; margin: 0; }
body { width: 1280px; height: 800px; background: #202124; font-family: Inter, Roboto, Arial, sans-serif;
       color: #e8eaed; overflow: hidden; position: relative; }
.emo { font-family: "Noto Color Emoji"; }
.top { position: absolute; left: 24px; top: 16px; font-size: 15px; }
.tile { border-radius: 14px; position: relative; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.av { width: 120px; height: 120px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      font-size: 52px; font-weight: 600; color: #fff; }
.sm .av { width: 56px; height: 56px; font-size: 24px; }
.name { position: absolute; left: 14px; bottom: 10px; font-size: 14px; text-shadow: 0 1px 3px rgba(0,0,0,.6); }
.sm .name { font-size: 12px; left: 10px; bottom: 6px; }
/* Meet-like reaction layer (class names match what the extension draws into) */
.j3B2wd { position: absolute; left: 24px; bottom: 170px; width: 170px; height: 420px; z-index: 3; }
.hcgJqc { position: relative; width: 100%; height: 100%; }
.lm96bb { position: absolute; transform: translateX(-50%); }
.sc3hwc { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.qP0XIc { background: #a8c7fa; color: #062e6f; border-radius: 10px; padding: 1px 8px; font-size: 12px; font-weight: 600; }
/* bottom toolbar + reaction bar */
.bar { position: absolute; left: 0; right: 0; bottom: 18px; display: flex; justify-content: center; gap: 10px; }
.rbtn { width: 48px; height: 48px; border-radius: 50%; background: #3c4043; display: flex; align-items: center; justify-content: center; }
.rbtn svg { width: 22px; height: 22px; fill: #e8eaed; }
.end { width: 64px; border-radius: 24px; background: #ea4335; }
.active { background: #a8c7fa; } .active svg { fill: #062e6f; }
.reactpill { position: absolute; bottom: 82px; left: 50%; transform: translateX(-50%); background: #2d2e31; border-radius: 28px;
             padding: 6px 12px; display: flex; align-items: center; box-shadow: 0 4px 16px rgba(0,0,0,.45); z-index: 4; }
.row { display: flex; }
.yHy1rc { width: 40px; height: 40px; border: none; border-radius: 50%; background: none; font-size: 24px; font-family: "Noto Color Emoji"; }
.tone { width: 22px; height: 22px; border-radius: 50%; background: #fbc02d; margin-left: 200px; box-shadow: 0 0 0 2px #2d2e31, 0 0 0 3px #9aa0a6; }
.present { position: absolute; left: 16px; top: 48px; right: 252px; bottom: 96px; border-radius: 14px; overflow: hidden; background: #000; }
.present .label { position: absolute; left: 14px; bottom: 10px; font-size: 14px; background: rgba(0,0,0,.55); padding: 3px 10px; border-radius: 8px; }
.strip { position: absolute; right: 16px; top: 48px; width: 226px; bottom: 96px; display: flex; flex-direction: column; gap: 10px; }
.strip .tile { flex: 1; }
"""

TOOLBAR = """
<div class="j3B2wd"><div class="InQdqc"><div class="hcgJqc" jsname="YQuObe"></div></div></div>
<div class="reactpill"><div class="row" id="bar"></div><span class="tone"></span></div>
<div class="bar">
  <span class="rbtn"><svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z"/></svg></span>
  <span class="rbtn"><svg viewBox="0 0 24 24"><path d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11z"/></svg></span>
  <span class="rbtn active"><svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-3.5 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM12 17.5A5.5 5.5 0 0 1 7 14h10a5.5 5.5 0 0 1-5 3.5z"/></svg></span>
  <span class="rbtn"><svg viewBox="0 0 24 24"><path d="M21 3H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7v2H8v2h8v-2h-2v-2h7a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 14H3V5h18z"/></svg></span>
  <span class="rbtn"><svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg></span>
  <span class="rbtn end"><svg viewBox="0 0 24 24"><path d="M12 9c-1.6 0-3.2.3-4.6.7v3.1c0 .4-.2.7-.6.9-1 .5-1.9 1.1-2.7 1.8-.2.2-.4.3-.7.3s-.5-.1-.7-.3L.3 13.1A1 1 0 0 1 0 12.4c0-.3.1-.5.3-.7C3.3 8.8 7.4 7 12 7s8.7 1.8 11.7 4.7c.2.2.3.4.3.7s-.1.5-.3.7l-2.5 2.4c-.2.2-.4.3-.7.3s-.5-.1-.7-.3c-.8-.7-1.7-1.3-2.7-1.8a1 1 0 0 1-.6-.9V9.7C15.2 9.3 13.6 9 12 9z"/></svg></span>
</div>
<script>
const bar = document.getElementById('bar');
for (const e of ['💖','👍','🎉','👏','😂','😮','😢','🤔','👎']) {
  const s = document.createElement('span'); const b = document.createElement('button');
  b.className = 'VfPpkd-Bz112c-LgbsSe yHy1rc'; b.dataset.emoji = e; b.textContent = e; s.append(b); bar.append(s);
}
</script>
"""

PEOPLE = {
    "Aarav": "#5c6bc0", "Riya": "#8e24aa", "Kabir": "#ef6c00", "Meera": "#d81b60",
    "Arjun": "#00838f", "Isha": "#6d4c41", "You": "#00897b",
}
TILE_BG = ["#3b4a6b", "#4a3b5c", "#5a4632", "#3e5a4a", "#4a4a5e", "#5c3b45"]


def tile(name, i, small=False, style=""):
    initial = "Y" if name == "You" else name[0]
    return (f'<div class="tile{" sm" if small else ""}" style="background:linear-gradient(135deg,{TILE_BG[i % 6]},#25262b);{style}">'
            f'<div class="av" style="background:{PEOPLE[name]}">{initial}</div><div class="name">{name}</div></div>')


def page(title, body):
    return f"""<html><head><meta charset="utf-8"><style>{BASE_CSS}</style></head><body>
<div class="top">{title}</div>{body}{TOOLBAR}</body></html>"""


# 1. Weekly standup: 2x2 grid + self view, picker open
standup = page("10:30 &nbsp;|&nbsp; Weekly standup", f"""
<div style="position:absolute;left:16px;right:16px;top:48px;bottom:96px;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:10px">
{tile("Aarav", 0)}{tile("Riya", 1)}{tile("Kabir", 2)}{tile("Meera", 3)}</div>
<div style="position:absolute;right:30px;bottom:110px;width:200px;height:116px;z-index:2;box-shadow:0 4px 16px rgba(0,0,0,.5);border-radius:12px">{tile("You", 4, True, "width:100%;height:100%")}</div>
""")

# 2. Movie night: someone presents an (original, illustrated) movie
MOVIE = """<svg viewBox="0 0 1000 560" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1446"/><stop offset=".55" stop-color="#7b2d6b"/><stop offset="1" stop-color="#f28c3b"/></linearGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff5d6"/><stop offset="1" stop-color="#fff5d6" stop-opacity="0"/></radialGradient></defs>
<rect width="1000" height="560" fill="url(#sky)"/>
<g fill="#fff" opacity=".8"><circle cx="120" cy="90" r="1.6"/><circle cx="260" cy="60" r="1.2"/><circle cx="410" cy="120" r="1.4"/><circle cx="560" cy="50" r="1.1"/><circle cx="820" cy="80" r="1.5"/><circle cx="900" cy="150" r="1.2"/><circle cx="700" cy="140" r="1"/><circle cx="330" cy="170" r="1"/></g>
<circle cx="720" cy="220" r="120" fill="url(#glow)" opacity=".7"/><circle cx="720" cy="220" r="58" fill="#fff1c9"/>
<path d="M0 400 L140 290 L230 350 L360 240 L480 360 L600 300 L720 380 L860 280 L1000 360 L1000 560 L0 560Z" fill="#3a1d4f"/>
<path d="M0 450 L180 370 L320 430 L470 360 L640 440 L790 390 L1000 450 L1000 560 L0 560Z" fill="#24123a"/>
<path d="M0 500 L1000 480 L1000 560 L0 560Z" fill="#140a22"/>
<g fill="#140a22"><rect x="575" y="410" width="10" height="48" rx="3"/><circle cx="580" cy="402" r="9"/><path d="M572 420 L560 445 L566 447 L580 425Z"/><rect x="600" y="430" width="14" height="28" rx="3"/><circle cx="607" cy="423" r="7"/></g>
<rect width="1000" height="48" fill="#000"/><rect y="512" width="1000" height="48" fill="#000"/>
</svg>"""
movie = page("21:05 &nbsp;|&nbsp; Movie night 🍿", f"""
<div class="present">{MOVIE}<div class="label">Riya is presenting</div></div>
<div class="strip">{tile("Riya", 1, True)}{tile("Kabir", 2, True)}{tile("Meera", 3, True)}{tile("You", 4, True)}</div>
""")

# 3. Game night: a drawing-guessing game on the shared screen
DOODLE = """<svg viewBox="0 0 1000 560" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style="background:#fbfaf6">
<g font-family="Inter, sans-serif" fill="#3c4043"><text x="40" y="52" font-size="26" font-weight="700">Guess the drawing</text>
<text x="40" y="84" font-size="18" fill="#5f6368">Round 3 · Arjun is drawing</text>
<text x="960" y="52" font-size="26" font-weight="700" text-anchor="end">0:42</text>
<text x="265" y="525" font-size="34" font-weight="700" text-anchor="middle" letter-spacing="14">_ _ _</text></g>
<g transform="translate(-235 0)" fill="none" stroke="#2b2b2b" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
<path d="M410 300 C405 230 460 200 500 200 C540 200 595 230 590 300 C588 350 548 380 500 380 C452 380 412 350 410 300Z"/>
<path d="M425 245 L418 165 L470 205"/><path d="M575 245 L582 165 L530 205"/>
<path d="M470 275 q8 -10 16 0"/><path d="M514 275 q8 -10 16 0"/>
<path d="M492 305 L500 313 L508 305Z" fill="#e57373"/><path d="M500 313 q-12 16 -26 8"/><path d="M500 313 q12 16 26 8"/>
<path d="M450 315 L380 300"/><path d="M450 325 L382 330"/><path d="M550 315 L620 300"/><path d="M550 325 L618 330"/>
<path d="M455 378 C430 430 440 470 470 478 L530 478 C560 470 570 430 545 378"/>
<path d="M545 455 C600 470 640 430 620 395"/></g>
<g stroke="#f9a825" stroke-width="5" fill="none" stroke-linecap="round"><path d="M410 160 l20 -20 m-14 34 l26 -4 m-30 -40 l2 -26"/></g>
</svg>"""
game = page("20:15 &nbsp;|&nbsp; Game night 🎲", f"""
<div class="present">{DOODLE}<div class="label">Arjun is presenting</div></div>
<div class="strip">{tile("Arjun", 4, True)}{tile("Isha", 5, True)}{tile("Meera", 3, True)}{tile("You", 0, True)}</div>
""")

for name, html in [("scene-standup", standup), ("scene-movie", movie), ("scene-game", game)]:
    with open(OUT + name + ".html", "w") as f:
        f.write(html)
