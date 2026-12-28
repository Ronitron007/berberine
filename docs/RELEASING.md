# Releasing berberine (macOS)

This guide covers one-time setup, cutting a release, staging a release, rolling back, and tracing what shipped when.

## State

The first public release is 0.3.3 build 4, on 16 December 2026 (tag `berberine-v0.3.3`, [release run](https://github.com/Ronitron007/berberine/actions/runs/49638900508)). The R2 bucket, the site, the runner, and the 11 repository secrets are in use. Do the one-time setup again only for a new account or a new Mac.

## How the pipeline works

1. **Git is the source of truth** for version, build number, and release notes:
   - `berberine/release.json` (`version`, `build`)
   - `berberine/changelog.json` (array of `{ version, date, notes }`)
2. **Manual trigger only (`workflow_dispatch`)** runs `.github/workflows/desktop-release.yml` on the self-hosted macOS ARM64 runner (`Rohans-MacBook-Pro`):
   - **Branch ref** → candidate build stored under `candidates/<version>/b<build>/<run>.<attempt>/` in R2. Never updates live pointers or GitHub Releases.
   - **Tag ref (`berberine-v<version>`)** → signed, notarized release build with in-app auto-updates (`DSH_DESKTOP_AUTO_UPDATE_ENV=berberine`, feed `https://dl.berberine.app/updates/`, channel `stable`).
3. **Immutable release archive in R2 (`releases/<version>/b<build>/`, create-only `If-None-Match: *`):**
   - `berberine-<version>-mac-arm64.dmg` (for fresh installs)
   - `berberine-<version>-mac-arm64.zip` + `.zip.blockmap` (for in-app `electron-updater`)
   - `receipt.json` (verified commit, build, runtime version, `updateFeed`, DMG/ZIP sizes + SHA-256 + SHA-512)
   - `stable-mac.yml` and `latest.json` (archived snapshots for one-command rollback)
4. **Live pointers in R2 (`updates/`, no website redeploy needed):**
   - `updates/latest.json` → read on every request by `berberine.app/download` (302 redirect) and `/api/latest`
   - `updates/releases.json` → read by `berberine.app/api/releases` to render the website changelog automatically
   - `updates/stable-mac.yml` (and `updates/latest-mac.yml`) → polled by installed apps via `electron-updater`
5. **Traceability:**
   - Every promote or rollback appends an immutable, create-only audit event at `updates/events/<timestamp>-<action>-<version>-b<build>-<id>.json` (`from`, `to`, `commit`, `sha256`, `actor`, `run_url`, `at`).
   - Tag release runs also create/update a lightweight **GitHub Release** on `berberine-v<version>` containing the changelog, hashes, audit event key, and `dl.berberine.app` links (no binary uploaded to GitHub).

---

## One-time operator setup

### 1. Enable Cloudflare R2 and create `berberine-releases`

In the Cloudflare account that owns `berberine.app` (`Malik.rohan.1093@gmail.com`):

1. Open **R2 Object Storage** in the Cloudflare Dashboard and enable R2.
2. Create a bucket named **`berberine-releases`** (keep `r2.dev` public URL disabled).
3. Connect custom domain **`dl.berberine.app`** to the bucket (Bucket → Settings → Custom Domains).
4. Add Cloudflare **Cache Rules** on zone `berberine.app`:
   - `http.host eq "dl.berberine.app" and starts_with(http.request.uri.path, "/updates/")` → **Bypass cache**
   - `http.host eq "dl.berberine.app" and starts_with(http.request.uri.path, "/releases/")` → **Eligible for cache**, Edge TTL 1 year, **Bypass cache on 404**
5. Create an R2 API token (**Manage R2 API Tokens** → **Object Read & Write**, scoped to `berberine-releases` only). Save the **Access Key ID**, **Secret Access Key**, and **Account ID**.
6. *(Optional hardening)* Add a 180-day **Bucket Lock** rule on prefix `releases/`.

### 2. Wire `berberine-site` to the bucket

In `Ronitron007/berberine-site`:

1. Merge the landing site PR to `main`.
2. Uncomment the `r2_buckets` binding (`RELEASES` → `berberine-releases`) in `wrangler.jsonc` and deploy.

### 3. Start the self-hosted Mac runner

```bash
cd ~/actions-runner
./svc.sh start
./svc.sh status
```

### 4. Set the 11 repository secrets on `Ronitron007/berberine`

Export your `Developer ID Application` certificate as a `.p12` from Keychain Access and create an App Store Connect API key (`.p8`, Key ID, Issuer ID), then run:

```bash
base64 -i DeveloperID_Application.p12 | gh secret set MACOS_CERTIFICATE_P12_BASE64 --repo Ronitron007/berberine
gh secret set MACOS_CERTIFICATE_PASSWORD --repo Ronitron007/berberine
gh secret set MACOS_SIGNING_IDENTITY --repo Ronitron007/berberine      # e.g. "Rohan Malik (CPZSPGH2U2)"
gh secret set MACOS_TEAM_ID --repo Ronitron007/berberine               # e.g. "CPZSPGH2U2"

base64 -i AuthKey_XXXXXXXXXX.p8 | gh secret set APPLE_API_KEY_P8_BASE64 --repo Ronitron007/berberine
gh secret set APPLE_API_KEY_ID --repo Ronitron007/berberine
gh secret set APPLE_API_ISSUER --repo Ronitron007/berberine

gh secret set R2_ACCOUNT_ID --repo Ronitron007/berberine
gh secret set R2_ACCESS_KEY_ID --repo Ronitron007/berberine
gh secret set R2_SECRET_ACCESS_KEY --repo Ronitron007/berberine
gh secret set R2_BUCKET --repo Ronitron007/berberine                   # berberine-releases
```

Verify all 11 exist with `gh secret list --repo Ronitron007/berberine`.

---

## Cutting a release

1. Update `berberine/release.json` (`version` and `build`) and add a matching entry at the top of `berberine/changelog.json`:
   ```json
   {
     "version": "0.3.4",
     "date": "YYYY-MM-DD",
     "notes": "Short user-facing summary of what changed."
   }
   ```
2. Run `pnpm run gen-third-party-notices`. It writes `THIRD_PARTY_NOTICES.md`, the list of third-party licenses, from the packages of this version.
3. Commit and push to `main`.
4. Tag the clean commit and push the tag:
   ```bash
   git tag berberine-v0.3.4
   git push origin berberine-v0.3.4
   ```
5. Trigger the release workflow manually:
   ```bash
   gh workflow run desktop-release.yml --ref berberine-v0.3.4
   ```
   *(To stage a release with `live: false` in `updates/latest.json` before making `/download` public, pass `-f stage=true`.)*
6. Watch the run: `gh run watch`. When it finishes:
   - `https://berberine.app/download` immediately redirects to the new DMG.
   - `https://berberine.app/api/latest` and `/api/releases` serve the new version and changelog.
   - Installed apps pick up the update from `https://dl.berberine.app/updates/stable-mac.yml` (or right-click the menu bar icon → **Check for Updates…**).
   - A lightweight GitHub Release appears under `Ronitron007/berberine/releases`.

---

## Rolling back a bad release

A rollback needs an older release in R2. 0.3.3 build 4 is the first one, so you can roll back only after a later release.

`electron-updater` never downgrades an already-updated install, so rolling back stops new downloads and updates immediately (then ship a fixed `N+1` patch version for anyone who already upgraded):

```bash
R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... R2_BUCKET=berberine-releases \
  node tools/promote-release-r2.mjs --rollback --version 0.3.3 --build 4 --reason "regression in 0.3.4" --actor "$USER"
```

This restores `updates/latest.json`, `updates/stable-mac.yml`, and `updates/latest-mac.yml` from the immutable archive under `releases/0.3.3/b4/` and appends an immutable `rollback` event under `updates/events/`.
