# Extension Store Submission Packet

This document contains ready-to-paste submission information for both Chrome Web Store and Firefox AMO.

## Current status snapshot

- Manifest Gecko ID: `slopcode@sarkhel.org`
- Permission model: optional website access requested from onboarding
- Validation status:
  - `npm run lint:manifest` passed
  - `npm run lint:webext` passed (1 expected Firefox MV3 warning)
  - `npm test` passed

## Pre-submission checklist

- [ ] Finalize listing assets (screenshots, icons, descriptions)
- [ ] Confirm support URL/email and privacy policy URL
- [ ] Confirm data disclosure answers (local-only processing, no remote transmission)
- [ ] Verify onboarding permission prompt and post-grant behavior on Chrome + Firefox
- [ ] Decide whether to keep or rename mature/offensive alternate vocabulary token

## Chrome Web Store reviewer notes (paste into reviewer notes)

This extension performs local, on-device text replacement on web pages.

Permissions rationale:

- `optional_host_permissions` (`http://*/*`, `https://*/*`): required to run the text replacement feature on user-visited websites, requested only after explicit user consent via onboarding button click.
- `activeTab`: used for active tab interactions in popup controls.
- `scripting`: used to inject extension content scripts after permission grant.
- `storage`: saves user settings (global toggle, disabled domains, mode preference) locally.
- `contextMenus`: provides “Toggle on this site” menu action.

Data handling:

- No user/page data is sent to remote servers.
- No telemetry/analytics/exfiltration.
- All transformations happen locally in the browser.

Repro steps:

1. Install extension.
2. On onboarding page, click “Enable on all websites” and approve access.
3. Open any HTTP/HTTPS page containing target terms; replacement runs automatically.
4. Use popup to toggle global/site behavior and pause per-page.

## Firefox AMO reviewer notes (paste into review notes)

This is a WebExtension that performs local text substitution on web pages.

Firefox compatibility:

- Uses `browser_specific_settings.gecko`.
- Includes Firefox-compatible background script path.
- The `service_worker` warning is expected in Firefox; `background.scripts` is present for Firefox runtime compatibility.

Permissions rationale:

- `optional_host_permissions` (`http://*/*`, `https://*/*`): requested via explicit user gesture on onboarding page.
- `activeTab`: popup interactions with current tab.
- `scripting`: script injection after permission grant.
- `storage`: local settings persistence.
- `contextMenus`: per-site toggle action from page context menu.

Data collection:

- Declared as none.
- No remote APIs are used for user/page content.

Reviewer test flow:

1. Install extension.
2. Click onboarding “Enable on all websites.”
3. Approve permission prompt.
4. Visit HTTP/HTTPS page with target words and verify replacement.
5. Verify popup and options controls persist locally.

## Suggested short description

Replace selected buzzwords on web pages in real time, with per-site controls and local-only settings.

## Suggested long description

Slopcode replaces configured words and phrases across web pages as you browse. It works on static and dynamic content, supports per-site toggles, global enable/disable, and a per-page pause control. Settings are stored locally in the browser. Website access is requested explicitly after install through onboarding, and no browsing content is sent to external services.
