# Slopcode Extension

[![Build Extension](https://github.com/techwizrd/slopcode/actions/workflows/build.yml/badge.svg)](https://github.com/techwizrd/slopcode/actions/workflows/build.yml)
[![Release Extension](https://github.com/techwizrd/slopcode/actions/workflows/release.yml/badge.svg)](https://github.com/techwizrd/slopcode/actions/workflows/release.yml)
[![Unreleased Artifacts](https://github.com/techwizrd/slopcode/actions/workflows/unreleased.yml/badge.svg)](https://github.com/techwizrd/slopcode/actions/workflows/unreleased.yml)

<p align="center">
  <a href="https://addons.mozilla.org/en-US/firefox/addon/slopcode/">
    <img
      src="docs/images/get-the-addon.png"
      alt="Get the Add-on"
    />
  </a>
</p>

Cross-browser WebExtension that replaces:

- `vibecoding` -> `slopcoding`
- `vibecode` -> `slopcode`

It works on static pages and dynamic pages (SPA updates, lazy content, etc.).

## Features

- Case-insensitive matching with case-preserving output.
- Whole-word and phrase boundaries only.
- Global toolbar toggle (enabled by default).
- Per-site enable/disable controls.
- Site disable rules apply to subdomains (disabling `example.com` also disables `www.example.com`).
- Pause on current page until reload.
- Context menu action to toggle current site.
- Import/export settings as JSON.
- Diagnostics in popup (current state and replacement count).
- Localization scaffolding via `_locales/en/messages.json`.

## Permissions posture

- Website access is requested after install via onboarding using `"optional_host_permissions": ["http://*/*", "https://*/*"]`.
- Once granted, behavior remains always-on across standard web pages.
- Users can deny access; replacements will not run on pages without granted access.

## Load Unpacked in Chrome / Chromium Browsers

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this project directory.

## Load Temporary Add-on in Firefox Desktop

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on**.
3. Pick `manifest.json` from this project.

## Cross-browser background runtime

The extension manifest includes both background modes so a single package can run in modern Chrome and Firefox:

- `background.service_worker` for Chrome MV3.
- `background.scripts` for Firefox background document support.

`src/background.js` is written to run in both contexts (it conditionally calls `importScripts` only when available).

## Firefox Mobile Note

Firefox Mobile extension support and install path can vary by release/channel and AMO policy.
The extension code is WebExtension-compatible, but mobile distribution may be more constrained than desktop.

## Tests

Run:

```bash
npm test
```

Tests validate replacement logic, case mapping behavior, and whole-word handling.

## Linting and quality checks

Use Node.js `20` (`.nvmrc`) and run:

```bash
npm run check
```

This runs:

- ESLint (flat config)
- Prettier format checks
- Manifest validation (`scripts/validate-manifest.js`)
- web-ext lint (validates cross-browser manifest compatibility)
- JS type checks via TypeScript (`checkJs`)
- Unit tests

## Packaging

Build browser packages:

```bash
npm run build:chrome
npm run build:firefox
```

Firefox signing behavior for local builds:

- If `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` are set, `npm run build:firefox` uploads to AMO and writes a signed artifact to `dist/slopcode-firefox-v<version>.xpi`.
- Before signing, the build bumps patch version in both `manifest.json` and `package.json` so repeated development signing runs do not conflict with previously uploaded unlisted versions.
- If credentials are missing, signing is skipped and the unsigned fallback is kept as `dist/slopcode-firefox-v<version>-unsigned.xpi`.

CI workflow note:

- `.github/workflows/build.yml`, `.github/workflows/unreleased.yml`, and `.github/workflows/release.yml` set `SLOPCODE_SKIP_SIGN_VERSION_BUMP=1` so CI artifacts keep repository/tag versions stable.

Set credentials locally (example):

```bash
export AMO_JWT_ISSUER="<your-amo-jwt-issuer>"
export AMO_JWT_SECRET="<your-amo-jwt-secret>"
```

Or both at once:

```bash
npm run build
```

Generate checksums for release artifacts:

```bash
npm run build:checksums
```

Artifacts are written to `dist/`.

- Chrome/Chromium: `slopcode-chrome-v<version>.zip`
- Firefox (signed): `slopcode-firefox-v<version>.xpi`
- Firefox (unsigned fallback when signing is unavailable): `slopcode-firefox-v<version>-unsigned.xpi`
- SHA256 checksums: `dist/checksums.txt`

## GitHub Actions

Workflow file: `.github/workflows/build.yml`

On PR/manual run it:

- runs lint, type checks, and tests
- builds Chrome + Firefox packages
- uploads `dist/*.zip` and `dist/*.xpi` as artifacts

Release workflow: `.github/workflows/release.yml`

- triggers on git tags like `v1.0.0`
- verifies tag version matches `manifest.json` version
- runs lint, type checks, tests, and build
- creates a GitHub Release and attaches `dist/*.zip`, `dist/*.xpi`, and `dist/checksums.txt`

To enable signing in GitHub Actions, add repository secrets:

- `AMO_JWT_ISSUER`
- `AMO_JWT_SECRET`

When secrets are not available (for example in fork PR builds), the workflow keeps an unsigned Firefox artifact with the `-unsigned.xpi` suffix.

## Firefox data collection declaration

The Firefox manifest declares:

- `browser_specific_settings.gecko.data_collection_permissions.required = ["none"]`

This is correct for the current codebase because the extension does not transmit user/page data to remote services; it only uses local extension APIs (for example, storage and tab messaging). If remote APIs, telemetry, or other data transmission are added in the future, this declaration must be updated to the appropriate data categories.

Unreleased workflow: `.github/workflows/unreleased.yml`

- triggers on pushes to `main`/`master`
- runs lint, type checks, tests, and build
- continuously updates a prerelease tagged `unreleased` with latest `dist/*.zip`, `dist/*.xpi`, and `dist/checksums.txt`

Dependabot is configured in `.github/dependabot.yml` to keep npm and GitHub Actions dependencies updated weekly.

## TODO

- Add optional host permissions mode UI refinements (for example, additional grant-state hints in popup).

## Settings format

Exported settings JSON includes:

- `version`
- `enabledGlobal`
- `disabledSites`
- `exportedAt`
