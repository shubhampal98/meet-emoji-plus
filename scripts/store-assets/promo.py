import random, os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'build') + '/'
os.makedirs(OUT, exist_ok=True)
def emoji_field(w, h, n, seed, exclude, sizes=(26, 64)):
    random.seed(seed)
    pool = ["🎉","🔥","😂","❤️","👏","🥳","😍","🚀","🙌","💯","✨","😎","🤩","👍","😮","🫶","🌈","😆","🦄","⚡","🍕"]
    out = []
    tries = 0
    while len(out) < n and tries < 5000:
        tries += 1
        s = random.randint(*sizes); x = random.randint(-10, w - s + 10); y = random.randint(-10, h - s + 10)
        if any(ex[0] - s < x < ex[2] and ex[1] - s < y < ex[3] for ex in exclude): continue
        if any(abs(x - ox) < (s + os) * 0.55 and abs(y - oy) < (s + os) * 0.55 for ox, oy, os in [(o[0], o[1], o[2]) for o in out]): continue
        op = 0.35 + 0.65 * (s - sizes[0]) / (sizes[1] - sizes[0])
        rot = random.randint(-18, 18)
        out.append((x, y, s, random.choice(pool), op, rot))
    return "\n".join(f'<span class="emo e" style="left:{x}px;top:{y}px;font-size:{s}px;opacity:{op:.2f};transform:rotate({r}deg)">{e}</span>' for x, y, s, e, op, r in out)

LOGO = '''<div class="logo grad" style="width:{s}px;height:{s}px"><span class="face emo" style="font-size:{f}px;margin:-{m}px 0 0 -{m}px">😀</span>
<span class="badge"><svg viewBox="0 0 24 24"><path fill="#4b2bd6" d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z"/></svg></span></div>'''

def page(w, h, body):
    return f'''<html><head><link rel="stylesheet" href="../common.css"><style>
body {{ width:{w}px; height:{h}px; overflow:hidden; position:relative; font-family: Inter, sans-serif; }}
.bg {{ position:absolute; inset:0; }}
.e {{ position:absolute; filter: drop-shadow(0 3px 4px rgba(0,0,0,.25)); }}
.logo {{ box-shadow: 0 10px 30px rgba(0,0,0,.35), inset 0 0 0 3px rgba(255,255,255,.35); }}
h1 {{ color:#fff; font-weight:800; letter-spacing:-.02em; }}
p {{ color: rgba(255,255,255,.82); font-weight:500; }}
</style></head><body><div class="bg grad"></div>{body}</body></html>'''

# small tile 440x280
small = f'''{emoji_field(440, 280, 14, 7, [(30, 30, 410, 262)], (22, 46))}
<div style="position:absolute;left:0;right:0;top:46px;display:flex;flex-direction:column;align-items:center;gap:18px">
{LOGO.format(s=112, f=72, m=5)}
<div style="text-align:center"><h1 style="font-size:36px">Emoji Plus</h1><p style="font-size:15px;margin-top:2px">for Google Meet</p></div></div>'''
open(OUT + 'small.html', 'w').write(page(440, 280, small))

# marquee 1400x560
bar = ''.join(f'<span class="emo" style="font-size:40px">{e}</span>' for e in ["💖","👍","🎉","👏","😂","😮","😢","🤔","👎"])
marq = f'''{emoji_field(1400, 560, 30, 11, [(80, 110, 800, 410), (610, 380, 1360, 520)], (26, 68))}
<div style="position:absolute;left:110px;top:150px;display:flex;align-items:center;gap:40px">
{LOGO.format(s=190, f=122, m=8)}
<div><h1 style="font-size:80px;line-height:1.05">Emoji Plus</h1>
<p style="font-size:34px;margin-top:6px;font-weight:600;color:#fff">for Google Meet</p>
<p style="font-size:28px;margin-top:22px">React with any emoji.</p></div></div>
<div style="position:absolute;left:640px;top:410px;display:flex;align-items:center;gap:22px;padding:18px 28px;border-radius:44px;background:rgba(20,10,60,.55);box-shadow:0 10px 30px rgba(0,0,0,.3), inset 0 0 0 2px rgba(255,255,255,.15)">
{bar}<span style="width:52px;height:52px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,.35)"><svg viewBox="0 0 24 24" width="34" height="34"><path fill="#4b2bd6" d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z"/></svg></span></div>'''
open(OUT + 'marquee.html', 'w').write(page(1400, 560, marq))

