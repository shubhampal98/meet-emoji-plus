# Privacy Policy: Meet Emoji Plus

_Last updated: 26 December 2026_

Meet Emoji Plus is a Chrome extension that adds an emoji picker to Google Meet and
sends the emoji you pick as a Meet reaction in your own call. If you allow it, it can also
play, pause and seek the video in a Chrome tab you are presenting.

## What the extension collects

**Nothing.** The extension does not collect, store on any server, sell or share any
personal or usage data. It has no analytics, no tracking and no accounts.

## What stays on your device

The extension saves a few settings in Chrome's local storage on your computer:

- your recently used emojis
- your chosen skin tone
- your picker options (for example "As reaction" and "Show mine")
- a cached list of which emojis animate in Meet
- where you dragged the presented-video bar, and whether you closed its request for access

While you present a tab, the play state, time and length of its video are kept in Chrome's
temporary session storage so the bar can show them. They are removed when you stop presenting.

This data never leaves your browser. Removing the extension deletes it.

## Network requests

- **Google Meet:** the reactions you choose are sent through Google Meet itself, the
  same way Meet's own reaction buttons send them, to the people in your call.
- **Emoji images:** to show your own reaction on your screen, the extension loads emoji
  images from Google's emoji image server (`fonts.gstatic.com`), the same images Meet uses.
- **Animated emoji list:** once a week the extension downloads Google's public list of
  animated emojis from `googlefonts.github.io`. No information about you is sent.

## Permissions

- **storage:** to save the settings listed above on your device.
- **Access to meet.google.com:** to add the picker to Meet and send reactions in your call.
- **scripting:** to run the presented-video controls described below.
- **Access to local files (optional):** the same as below, for video files from your computer
  that you open in a Chrome tab. It only applies if you turn on "Allow access to file URLs"
  for the extension in Chrome.
- **Access to all websites (optional):** asked only when you first present a tab, and only
  used while you are presenting one. Your open tabs then get a temporary ID so the extension
  can tell which one is being shared. Only in that tab does it look for a video or audio
  player, to read its play state and time and to play, pause or seek it, and for the site's own
  skip button (such as Skip Intro), to show its label in Meet and press it when you ask. It does not read
  anything else on your pages, and nothing leaves your browser. Reactions work without this
  access, and you can take it back at any time in `chrome://extensions`.

## Links

The picker has an optional "☕ Support" link to the developer's Buy Me a Coffee page.
It only opens when you click it.

## Contact

Questions or concerns: open an issue at
https://github.com/shubhampal98/meet-emoji-plus/issues
