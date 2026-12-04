# Notarizing a Mac app

Notarization is Apple's automated malware scan of a Mac app, not App Review. There is no human in the loop. Without it, Gatekeeper blocks the DMG on first open. Since [macOS 15 Sequoia](https://developer.apple.com/news/?id=saqachfa), Control-click no longer overrides that block; the user has to approve the app in System Settings > Privacy & Security, and most never will.

It costs US$99 a year for the [Apple Developer Program](https://developer.apple.com/programs/). That gives you a Developer ID Application certificate and an App Store Connect API key for CI.

## The four steps

1. **Sign** every nested binary (the app, Electron helpers, `.node` addons, bundled Python and `.so` files) with the Developer ID certificate and the hardened runtime turned on.
2. **Notarize** with `xcrun notarytool submit --wait`, using the API key. In CI, write the `.p8` key to a temporary file and delete it when the run ends.
3. **Staple** the ticket with `xcrun stapler staple`, first on the `.app`, then on the DMG, so a Mac can verify it offline.
4. **Check** on a clean Mac: `spctl -a -vvv`, then open the app offline for the first time and confirm there is no warning.

Apple's guide is [Notarizing macOS software before distribution](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).

## Gotchas

- Python must not write `__pycache__` into the sealed bundle. Set `PYTHONDONTWRITEBYTECODE=1` before the build.
- V8 needs the `allow-jit` entitlement. Add `allow-unsigned-executable-memory` only if the binary actually requires it.
- Hash the DMG after stapling, not before, or the published checksum will not match the file you shipped.
- On GitHub's Free plan there are no Environments, so the API key lives as a repository secret. Never log `APPLE_TEAM_ID` or the key itself.

The first shipped, signed DMG also locks in the bundle id, Team ID and update feed URL. Changing any of those later breaks auto-update for people who already installed.

The commands, secret names and a dry-run flag live in `docs/RELEASING.md` on [PR #247](https://github.com/Ronitron007/deepWidgets/pull/247).
