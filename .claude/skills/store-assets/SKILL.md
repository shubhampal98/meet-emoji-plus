---
name: store-assets
description: Re-render or change the Chrome Web Store images (store icon, promo tiles, screenshots) and the extension icons for Emoji Plus for Google Meet. Use after any visible UI change or when adding a new screenshot scene.
---

# Store images and icons

Everything is generated; don't hand-edit the PNGs.

```
pip install playwright pillow && python -m playwright install chromium
python scripts/store-assets/render.py
```
Needs fonts **Noto Color Emoji** and **Inter**. Writes:
- `store-assets/store-icon-128.png` (96px artwork + transparent padding, per Google's guide)
- `store-assets/promo-small-440x280.png`, `store-assets/promo-marquee-1400x560.png`
- `store-assets/screenshot-*-1280x800.png` (one per scene)
- `icons/icon16.png`, `icon48.png` (from a 512px full-bleed logo) and `icon128.png`

## Sources (`scripts/store-assets/`)
- `common.css`, `logo.html`, `logo_full.html`: the logo. 😀 (Noto) on a purple radial
  gradient tile (`#7c5cff → #4b2bd6 → #24127a`) with a white + badge.
- `promo.py`: small tile and marquee (logo, name, rising emoji field, a stylized reaction bar
  with +). Emoji positions are seeded; exclusion boxes keep emojis off the text.
- `scenes.py`: the call scenes. Generic call chrome + Meet-like reaction bar and reaction
  layer (same class names the extension draws into) + scene content:
  `scene-standup` (2×2 grid), `scene-movie` (someone presenting an original SVG "movie"
  frame), `scene-game` (drawing-guessing game, original SVG doodle).
- `render.py`: renders everything. For screenshots it loads the **real extension** into the
  scene, opens the picker (`tab` index or `search` term per scene), and adds a few floats
  (emoji, name, left %, bottom px, opacity).

## Adding a scene
Add HTML in `scenes.py` (use `page(title, body)`, `tile(name, i, small)`, the `.present` +
`.strip` layout for screen sharing), then an entry in `SCENES` in `render.py` with an output
name `screenshot-N-<slug>-1280x800.png`. Render and **look at every image**: no overlaps with
name labels, the picker must not cover the scene's focal point.

## Content rules
- Made-up participants only; no Google logos or Meet branding; no film stills or other
  copyrighted imagery; don't name trademarked games (say "drawing game", not the brand).
- Screenshots must show the extension's real UI, never a mock-up of features that don't exist.
- Avoid misleading counts or states from test fixtures (e.g. the ✨ tab's count comes from a
  tiny fixture list; scenes show another tab or a search).
