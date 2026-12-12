# Chrome Web Store listing

Everything to fill in on the Chrome Web Store Developer Dashboard, tab by tab.
Keep this file in step with `manifest.json` and `store-assets/`.

## Package
Upload the zip built from `main` (`bash scripts/build.sh` → `dist/meet-emoji-plus-<version>.zip`,
or the CI artifact / GitHub Release). Don't unzip it.
The **name**, **short description** and **version** come from `manifest.json`:
- Name: `Meet Emoji Plus` (store limit 75 characters)
- Short description (store limit 132 characters):
  `Send any emoji as a real Google Meet reaction, from a + button next to Meet's own reactions. Search, skin tones, recents.`

## Store listing

### Description
```
Google Meet only lets you react with a handful of emojis. Meet Emoji Plus gives you all of them.

A + button appears right next to Meet's own reactions. Click it to open a full emoji picker, pick any emoji, and it's sent as a real Meet reaction that floats up for everyone in the call, just like the built-in ones.

FEATURES
• Every emoji: 1,900+ emojis across all categories
• Real reactions: everyone in the call sees them float up, no extra install needed on their side
• Search: type "party", "cat" or "fire" to find emojis instantly
• Skin tones: pick your tone once and it's remembered
• Recently used: your favourites are always at the top
• Animated in Meet: a ✨ tab with the emojis Meet animates, and they play their animation when you hover them
• Text reactions: tap a quick chip like "lol" or "gg", or type your own (up to 6 characters), and it floats up like an emoji; longer text goes to chat
• Compact: a small picker that leaves the shared screen visible
• Emoji combos: Shift+click several emojis, then Send to fire them one after another
• Keyboard shortcut: press Alt+E in a call to open the picker
• Fits right in: the + button and your reactions look and move just like Meet's own

HOW TO USE
1. Join a Google Meet call.
2. Open Meet's reactions (the smiley button in the bottom toolbar).
3. Click the + after Meet's emojis, or press Alt+E.
4. Click any emoji to send it.

PRIVACY
Meet Emoji Plus collects no data. No accounts, no tracking, no analytics. Your settings (recent emojis, skin tone) are stored only in your browser. It runs only on meet.google.com.
Privacy policy: https://github.com/shubhampal98/meet-emoji-plus/blob/main/PRIVACY.md

Free and open source: https://github.com/shubhampal98/meet-emoji-plus

Meet Emoji Plus is an independent project and is not affiliated with or endorsed by Google. Google Meet is a trademark of Google LLC.
```

| Field | Value |
|---|---|
| Category | Communication (Productivity › Communication) |
| Language | English (United States) |
| Store icon | `store-assets/store-icon-128.png` |
| Screenshots (in order) | `store-assets/screenshot-1-standup-1280x800.png`, `screenshot-2-movie-night-1280x800.png`, `screenshot-3-game-night-1280x800.png` |
| Small promo tile | `store-assets/promo-small-440x280.png` |
| Marquee promo tile | `store-assets/promo-marquee-1400x560.png` |
| Official URL | None (needs a site verified in Google Search Console) |
| Homepage URL | `https://github.com/shubhampal98/meet-emoji-plus` |
| Support URL | `https://github.com/shubhampal98/meet-emoji-plus/issues` |
| YouTube video | (empty) |
| Mature content | No |

## Privacy
| Field | Value |
|---|---|
| Single purpose | `Adds a full emoji picker to Google Meet and sends the chosen emoji as a Meet reaction.` |
| `storage` justification | `Saves the user's picker settings (recent emojis, skin tone, options) locally in the browser. Nothing is sent anywhere.` |
| Host permission justification | `Needed to add the emoji picker to Meet's interface and send the chosen emoji as a reaction in the user's own call. The extension runs on no other site.` |
| Remote code | No, I am not using remote code |
| Data usage | No data types ticked |
| Certifications | All three ticked |
| Privacy policy URL | `https://github.com/shubhampal98/meet-emoji-plus/blob/main/PRIVACY.md` |

## Distribution
- Payments: Free
- Visibility: Public (or Unlisted to start; can switch later without review)
- Regions: All regions

## Test instructions (for the reviewer)
```
No login or account in the extension is needed.
1. Open https://meet.google.com and start a new meeting (any Google account).
2. Click the "Send a reaction" smiley button in the bottom toolbar.
3. A + button appears right after Meet's emoji row. Click it (or press Alt+E) to open the emoji picker.
4. Click any emoji: it floats up on your screen like Meet's own reactions. Other participants in the call see it as a normal Meet reaction.
5. Type "lol" in the box at the bottom of the picker and press Send: it is sent as a text reaction. Longer text switches the button to "To chat".
The extension only runs on meet.google.com and stores settings locally.
```

## Account (one-time, already done)
- Trader declaration: non-trader
- Publisher display name: Shubham Pal
