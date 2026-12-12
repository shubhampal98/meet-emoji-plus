---
name: release-extension
description: Ship a change of Meet Emoji Plus, from branch and PR through version bump, tag, GitHub Release and the Chrome Web Store pipeline. Use when preparing a release, rolling out a held-back feature, or debugging the release workflow.
---

# Releasing Meet Emoji Plus

## 1. Change → PR
1. Branch from `main` (`feature/...`, `fix/...`, `docs/...`).
2. Make the change, add or adjust tests, run `python tests/run_tests.py`.
3. Bump `"version"` in `manifest.json` for any user-visible change (patch for fixes/polish,
   minor for features).
4. Commit (with the attribution lines the environment provides), push, open a PR to `main`
   via a prefilled compare URL:
   `https://github.com/shubhampal98/meet-emoji-plus/compare/main...<branch>?quick_pull=1&title=<urlencoded>&body=<urlencoded>`
   Verify the title and body fields are filled, then click "Create pull request".
   PR bodies end with the attribution lines the environment provides.
5. The **owner reviews and merges**. Don't merge yourself unless asked.
6. If a long-running feature branch is held back from `main`, merge `main` into it after
   each merge and keep its higher version; rerun the tests there.

## 2. Held-back features
Text reactions were held on `feature/text-reactions` and rolled out in v2.2.0. Hold future
features the same way only when the owner asks, and roll them out with a PR to `main`.

## 3. Tag → GitHub Release → store
Preferred: Actions > **Release** > Run workflow on `main` (`workflow_dispatch`). It tags the
commit `v<manifest version>` itself and stops if that version already exists. Use this from
sessions whose git proxy refuses tag pushes. Otherwise a pushed tag works too:
```
git checkout main && git pull
git tag vX.Y.Z      # must equal manifest.json "version"
git push origin vX.Y.Z
```
`.github/workflows/release.yml`: reruns CI → fails if tag ≠ manifest version → builds the zip
(`scripts/build.sh`) → creates a GitHub Release with the zip. It never touches the store.

`.github/workflows/publish.yml` publishes, and only when started by hand: Actions >
**Publish to Chrome Web Store** > Run workflow, with inputs `tag` (e.g. `v2.2.0`, must have a
GitHub Release) and `publish_type` (`DEFAULT_PUBLISH` = live once approved, `STAGED_PUBLISH`
= wait for Publish in the dashboard). It downloads that release's zip and runs
`scripts/publish_cws.py` (API v2) in environment `chrome-web-store` (secrets
`CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`, `CWS_PUBLISHER_ID`,
`CWS_EXTENSION_ID`). Listing text and screenshots are still edited in the dashboard.
Pushing tags and running the publish workflow require the owner's explicit go-ahead.

## Chrome Web Store facts
- The API can't create items; the first upload is manual in the Developer Dashboard.
- Extensions (including browser automation) can't script `chrome.google.com/webstore` pages:
  the owner does dashboard steps; ask for screenshots.
- Listing needs: store icon 128×128, at least one 1280×800 screenshot, small promo tile
  440×280 (marquee 1400×560 optional); all in `store-assets/`.
- Privacy tab: single purpose = emoji picker that sends Meet reactions; `storage` for local
  settings; host access to `meet.google.com` only; no remote code; no data collected;
  privacy policy = `https://github.com/shubhampal98/meet-emoji-plus/blob/main/PRIVACY.md`.
- Refresh tokens: Google Cloud project `meet-emoji-plus`, OAuth client "GitHub Actions
  publisher" (redirect `https://developers.google.com/oauthplayground`), consent screen in
  production. Regenerate in OAuth Playground with scope
  `https://www.googleapis.com/auth/chromewebstore`; the owner pastes it into GitHub.
- Review can take days. Undocumented-Meet-internals features may draw extra scrutiny; keep
  the listing honest about what the extension does.
