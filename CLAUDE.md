# CLAUDE.md

Project context, architecture, Meet internals, branches and rules are in **AGENTS.md**.
Read it first:

@AGENTS.md

## Claude-specific notes

- Skills for this repo live in `.claude/skills/`:
  - `meet-internals`: inspect or re-verify how Google Meet sends and draws reactions in a
    live test call (data channel hooks, DOM and animation capture).
  - `test-extension`: run and extend the Playwright end-to-end suite and mock Meet pages.
  - `release-extension`: version bump, PR, tag and the Chrome Web Store pipeline.
  - `store-assets`: re-render the store icon, promo tiles and screenshots.
- Browser work uses Claude in Chrome on the owner's real Chrome profile. Open new tabs; leave
  the owner's own tabs (especially live Meet calls) alone.
- Don't read or screenshot secrets: when creating OAuth clients or tokens, confirm success
  with a text check (e.g. `document.body.innerText` includes "OAuth client created") rather
  than a screenshot, and let the owner copy the values.
- GitHub: pushing works through the session's git proxy. `gh` may not be authenticated; open
  PRs through the GitHub web UI (prefilled compare URL with `quick_pull=1&title=&body=`).
