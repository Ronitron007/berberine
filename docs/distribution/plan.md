# Berberine: website and Mac download plan

**Status:** planning only. No repo, bucket, domain, workflow or message has been created or sent.
**Version:** v3.1 (final for the deck, round-3 fixes applied), 4 Dec 2026 IST. Reviewed in two rounds by the mr council: Claude Opus and Claude Sonnet on the Max plan through mr, and Codex `gpt-6.2-sol` (read-only). See `council.md`.

---

## 0. What exists today (checked read-only)

| Area | Finding | Why it matters |
|---|---|---|
| App repo | `Ronitron007/deepWidgets`, **private**. Fork of DeepSeek Harness (MIT). | Downloads cannot use public GitHub Releases. R2 fixes this. |
| App build | Electron 44 in `apps/desktop`. electron-builder 26.17, `electron-updater` 6.8.9, `electron-menubar`. Node >= 24.9, pnpm monorepo, native addons, bundled Python runtime. Entry point `pnpm run build:artifacts`. | The bundle has many nested Mach-O binaries. Each one must be signed for notarization to pass. |
| Versions | `deepwidgets/release.json` = `0.3.0` build 1. `apps/desktop/package.json` = `0.2.2-alpha.2`. Author is still "Hangzhou DeepSeek ...". | electron-updater reads the package version. A prerelease suffix changes which feed it reads. Use one source of truth. |
| Upstream release chain | `package:mac:arm64` (signed and `--unsigned`), `@electron/notarize`, `notarize-macos-disk-images.mjs`, `verify-macos-signature.mjs`, SHA-512 upload-plan checks, generic-provider feeds with absolute URLs, binaries before YAML, `desktop-rollback.ts`. | Most of the hard work exists. Reuse it. |
| Upstream targets | The uploader writes to **Tencent COS + EdgeOne** (`download.deepseek.com`). The default channel is **`nightly`** (`DSH_DESKTOP_UPDATE_CHANNEL`). Feed paths are `dsh-desk/feeds/<target>/`. Mac packaging ran on a **self-hosted GitLab runner**. `CSC_LINK` must be a local `.p12` path. | Swap the COS uploader for an R2 (S3 API) uploader. Set the channel to `latest`. Set the feed path to `/updates/`. |
| GitHub Actions | One workflow only: `desktop-ci.yml` (Ubuntu verify, about 6-7 min), on branch `rohan/smoke-shoot-retry`. Not on `main`. No mac packaging. No release workflow. | CI for releases is new work. |
| Domains (RDAP, 4 Dec) | `berberine.app`, `berberine.dev`, `berberine.run` are unregistered. `.com` and `.ai` are taken. | Buy `berberine.app` this week. |
| Unknown, blocking | Does Rohan have a paid **Apple Developer Program** membership? Which **GitHub plan** is the account on? | No Apple account means no public download. |

---

## 1. Recommended architecture

1. **Domain.** Register `berberine.app` on Cloudflare Registrar, so its zone is on Cloudflare.
2. **Site repo.** Create a separate repo, `Ronitron007/berberine-site`, which can be public. It holds a static Astro site deployed as a **Cloudflare Worker with static assets** on `berberine.app`. A small Worker handles only `/download` and `/api/*`, using `run_worker_first`.
3. **Binaries.** Store releases in the R2 bucket `berberine-releases` on the custom domain `dl.berberine.app`, with `r2.dev` turned off.
   - `releases/` holds immutable versioned files, enforced by an R2 bucket lock.
   - `updates/` holds the small mutable feed files.
4. **Producer.** `release-mac.sh` in the app repo owns the whole build: `build:artifacts`, `build:desktop`, `package:mac:arm64`, then sign, notarize, staple, hash, upload and promote. Rohan runs it once by hand on his Mac to prove the chain. After that, a tag-triggered GitHub Actions job runs the same script.
5. **Always latest.** There is no site redeploy and no cross-repo trigger.
   - The Worker reads `updates/latest.json` from R2 on every request and sends a 302 redirect to the immutable DMG.
   - The app's updater reads `updates/latest-mac.yml` from the same bucket.
   - "Latest" means the newest stable build that has been promoted successfully.

```mermaid
flowchart LR
  subgraph APP["deepWidgets repo (private)"]
    TAG["git tag v0.3.1"] --> GHA["GitHub Actions, macOS arm64<br/>checkout + secrets"]
    LOCAL["Rohan's Mac<br/>first proven release"] --> SCRIPT
    GHA --> SCRIPT["release-mac.sh<br/>build, sign, notarize, staple<br/>hash final bytes"]
  end
  APPLE["Apple notary service"] <-->|notarytool| SCRIPT
  SCRIPT -->|"1. create-only PUT"| REL[("R2 berberine-releases<br/>releases/0.3.1/b1/*.dmg, .zip<br/>bucket lock")]
  SCRIPT -->|"2. verify via dl.<br/>3. promote"| UPD[("R2 updates/<br/>latest-mac.yml<br/>latest.json, releases.json")]
  subgraph CF["Cloudflare edge"]
    DL["dl.berberine.app<br/>releases/* immutable cache<br/>updates/* bypass cache"]
    W["Worker on berberine.app<br/>/download -> 302<br/>/api/latest, /api/releases"]
    SITE["Static assets: berberine-site<br/>hero, how it works, docs, changelog"]
  end
  REL --- DL
  UPD --- DL
  UPD -->|R2 binding, every request| W
  USER["Visitor"] --> SITE
  USER -->|Download for Mac| W -->|302| DL
  INSTALLED["Installed Berberine<br/>electron-updater, generic provider"] -->|"poll updates/latest-mac.yml"| DL
  SITEREPO["berberine-site repo<br/>(public)"] -->|Workers Builds on push| SITE
```

---

## 2. The gate: what must be true before Download goes live

The first build that ships fixes some things for good. Squirrel.Mac accepts an update only if it matches the running app's Team ID and bundle id. The feed URL is baked into `app-update.yml`. Run the steps in this order:

1. **Apple Developer Program**, US$99 a year.
   - An Individual account shows Rohan's legal name in Gatekeeper and usually takes about 1-2 days to activate.
   - An Organization account needs a D-U-N-S number, which can take weeks.
   - The Team ID is tied to the account and cannot change for shipped builds. Converting Individual to Organization later may keep it, but that is unconfirmed: ask Apple before choosing.
   - The Account Holder creates the *Developer ID Application* certificate and an App Store Connect **team** API key with the Developer role.
2. **Final identity.**
   - Product name `Berberine` and bundle id `app.berberine.mac`.
   - Publisher and copyright strings.
   - Arm64 only.
   - `LSMinimumSystemVersion` set to Electron 44's real minimum. The site states the same value.
3. **One version source.** `deepwidgets/release.json` sets the package version, `CFBundleShortVersionString`, artifact names and feed version. Stable versions have no prerelease suffix. A script fails the build if the tag, `release.json`, package version and feed disagree.
4. **Fork rewiring.**
   - Turn updates on. The fork's sample sets `DSH_DESKTOP_AUTO_UPDATE_ENV=none`, which disables them.
   - Set `DSH_DESKTOP_UPDATE_CHANNEL=latest`.
   - Point the feed at `https://dl.berberine.app/updates/`, replacing the `dsh-desk/feeds/<target>/` resolver.
   - Remove `download.deepseek.com`, COS, EdgeOne, CN mirrors and any upstream telemetry or crash endpoints.
   - Replace the DeepSeek identity strings.
   - Ship the MIT notice inside the app (About > Licenses) and on the site.
5. **Local MCP security, verified in the packaged build.** `main` already has a loopback token handshake (`POST /mcp/token`, then `Authorization: Bearer`, per `deepwidgets/mcp/README.md`). Check in the signed build that the server binds to `127.0.0.1` only, rejects browser requests by `Host` and `Origin` (DNS rebinding, CSRF), and returns 401 without a token. This is a check, not new work, unless one of these fails.
6. **Signing proof on Rohan's Mac.**
   - Sign every nested Mach-O (Electron helpers, `.node` files, the Python binary, wheel `.so` files) with hardened runtime and a secure timestamp.
   - Start from electron-builder's and upstream's entitlements. V8 needs `allow-jit` and `allow-unsigned-executable-memory`.
   - Run Python with `PYTHONDONTWRITEBYTECODE=1` or ship precompiled bytecode, so it never writes inside the sealed bundle.
   - electron-builder notarizes and staples the `.app` before it zips, so do not re-zip.
   - Then sign, notarize and staple the DMG.
   - Generate `latest-mac.yml` and `latest.json` from the **final** bytes (sha512, sha256, size).
7. **Clean-machine install test.** Use a fresh macOS user account or a Tart VM, not the dev Mac.
   - Download the DMG in a browser, so it gets the quarantine flag.
   - Run `spctl -a -t open --context context:primary-signature` on the DMG and `spctl -a -vv` on the installed app.
   - The first launch is **offline**, to prove stapling, and shows no warning.
   - Then connect Claude Code and build one widget.
8. **Update test, before any announcement.** Publish N, then N+1, to the real `updates/` path while there are no users. Install N from the DMG, update to N+1 with "Restart to update", and confirm the user's data survives. Launch with N+1.

**Go or no-go:** Rohan owns each step. Download goes live only when **all of steps 1-8** pass. Until then the launch is **video plus "Get notified"**. During testing, `updates/latest.json` carries `"live": false`, so `/download` and the site button show Get notified. The test builds sit on unannounced R2 URLs, which is acceptable before launch because nobody has the links. Given the GRE on 4 Dec and the nested Python signing, that is the likely path for 8 Dec. Download goes live when the gate passes, with a target of the week of 14 Dec, before Show HN.

---

## 3. R2 layout, publishing order and rollback

```
releases/0.3.0/b1/Berberine-0.3.0-arm64.dmg            # immutable (bucket lock on releases/)
releases/0.3.0/b1/Berberine-0.3.0-arm64-mac.zip        # updater payload
releases/0.3.0/b1/latest-mac.yml                       # archived feed for this build (rollback = byte copy)
releases/0.3.0/b1/latest.json                          # archived site manifest for this build
updates/latest-mac.yml    # electron-updater generic feed: absolute URLs, base64 sha512, size
updates/latest.json       # {version, build, dmg_url, sha256, size, min_os, released_at, notes}
updates/releases.json     # changelog list
```

- **Keys never repeat.** A failed, never-promoted attempt is retried in a new `bN` folder, because re-signing changes the bytes and the edge caches `releases/*` as immutable. Anything that reached users gets a new patch version instead, because installed copies never update to the same SemVer. Avoid `+` in keys. Create-only uploads (`If-None-Match: *`) apply to `releases/*` only. If a put returns 412 (exists) or 409 (bucket lock) on retry, compare the hash: the same bytes mean continue, different bytes mean stop. `wrangler r2 object put` cannot send this header, so use the S3 API (aws-cli with `AWS_REQUEST_CHECKSUM_CALCULATION=when_required` and region `auto`, or rclone). Set `Content-Type` and `Content-Disposition: attachment`.
- **Publish order:**
  1. Upload binaries and the archived `releases/<v>/b<n>/latest-mac.yml` and `latest.json`.
  2. Download them through `https://dl.berberine.app` and check the hashes.
  3. Write `updates/latest-mac.yml`.
  4. Write `updates/latest.json`.
  5. Write `updates/releases.json`.
  The script is idempotent: it compares each remote pointer with the intended one and fixes any drift. The two pointers are written separately, so they can disagree for a few seconds. Publishing and rollback, local or CI, share one lock: a create-only `updates/.lock` object in R2 with the run id, deleted at the end (CI also sets `concurrency: release`). Stale runs are rejected.
- **Cache Rules on `dl.`:**
  - `updates/*`: bypass the cache.
  - `releases/*`: cache for 1 year as immutable, and never cache 404s.
  - Write down a purge procedure.
- **Rollback, honestly.** electron-updater never downgrades.
  - **Stop new offers:** copy `releases/<good>/b<n>/latest-mac.yml` and `latest.json` over `updates/`. This is one command, `release-mac.sh rollback <version>`.
  - **Users already on the bad build:** roll forward with N+2 built from known-good code, and test it against data the bad build wrote. An update already staged by Squirrel can still install after the re-point.
  - **Bad build that crashes before its updater runs:** publish a manual recovery page with the signed recovery DMG, how to replace the app, and what data is kept.
  - **Later:** add a `minimumVersion` or `blocked` field that the app checks.

---

## 4. Site (`berberine-site`)

**Information architecture:**
1. **Hero.**
   - The Bricolage Grotesque wordmark with the Dose mark.
   - One line in the bitter voice: "A small dose of widgets your agents build and drive."
   - A muted, autoplaying demo loop, served from R2 as MP4 or WebM, because static assets are capped at 25 MiB per file.
   - **Download for Mac** (Apple silicon, macOS N+), with the version and size from `/api/latest`. A secondary link, "Watch the 90s demo", goes to YouTube.
   - Until the gate passes, the button reads **Get notified**.
2. **How it works,** in three tiles: connect your agent over MCP, the agent builds widgets, the agent keeps driving them with live state. One line contrasts this with single-widget tools.
3. **Widgets in use:** 4-6 tiles.
4. **Install and docs:**
   - Requirements, install, and "move to Applications".
   - Connecting Claude Code, Codex and Cursor, with copy-paste MCP config.
   - How updates work, and how to uninstall.
   - Privacy: what the app sends, including update checks.
   - The recovery page.
5. **Changelog,** read from `/api/releases`, which is `updates/releases.json`.
6. **Get notified,** a hosted Buttondown form with double opt-in. No D1 backend yet.
7. **Footer:**
   - The current DMG SHA-256 from `/api/latest`, never baked into the HTML.
   - Rohan also commits the hash by hand to the public site repo's `CHANGELOG.md` after each release. The R2 token cannot write there.
   - A security contact through Cloudflare Email Routing, and licences and attribution.

**Design:**
- Brand tokens only: Ink `#0A0A0B`, Flashbang `#F3F0E6`, Cup `#D6CB3D`.
- Flat surfaces with no gradients. Charcoal first. Nothing cutesy.
- Bricolage Grotesque is for the wordmark only.

**Worker,** about 30 lines:
- `/download` reads `updates/latest.json` through the R2 binding on every request, with no in-isolate cache. It redirects only to `https://dl.berberine.app/releases/…` and sets `Cache-Control: no-store`.
- `/api/latest` and `/api/releases` return the JSON with a short or no cache.

**Analytics:** Cloudflare Web Analytics for pages, which is cookieless. Workers Logs count `/download` hits. Workers Analytics Engine can come later.

**Why a separate repo:** Rohan asked for one. The site can be public while the app stays private. It deploys on its own schedule through Workers Builds, and it never holds app secrets.

---

## 5. Auto-update inside the app

- The app uses the generic provider at `https://dl.berberine.app/updates/` on channel `latest`, so it reads `latest-mac.yml`. It downloads the full zip. Blockmap deltas come only after range requests are tested through `dl.`.
- **Menu bar specifics:**
  - On first run, prompt the user to move the app to Applications with `app.moveToApplicationsFolder()`, because Squirrel cannot update an app running from the DMG or from a translocated location.
  - Add a menu item, **Restart to update**, that calls `quitAndInstall()`, because people rarely quit a menu bar app.
- **Beta comes later.**
  - Publish `beta-mac.yml` in the same `updates/` folder.
  - Setting `autoUpdater.channel` turns on `allowDowngrade`, so design the way out of beta.
  - To promote a beta, rebuild the same commit with a stable version. Re-pointing the feed is not enough.

---

## 6. CI: "always points to the latest build"

- **This week:**
  - Merge `.github/workflows/release.yml` to `main` of deepWidgets.
  - Run it once with `workflow_dispatch` in `--unsigned` mode on a hosted macOS arm64 runner. The run measures build time, the 14 GB disk and memory, and costs about $2-4.
- **After the one proven manual release:** signed releases go through CI.
  - Trigger on tags `v[0-9]+.[0-9]+.[0-9]+` only.
  - Use a single job, so no 250 MB artifacts pass between jobs (Free plan artifact storage is 500 MB). Logs are kept for 1 day.
  - Steps: Node 24 + pnpm cache, `pnpm install --frozen-lockfile`, decode `CSC_LINK` to a temporary `.p12` path (electron-builder manages the keychain), write the App Store Connect key to a temporary `.p8` path for `APPLE_API_KEY`, run `release-mac.sh` (which runs the build), and remove the temporary files in an `always()` step.
  - Set `concurrency: release` and `permissions: contents: read`, and pin actions to commit SHAs.
- **Fallback:** if hosted minutes, disk or memory become a problem, use a self-hosted runner on Rohan's Mac. Its minutes are free, and the repo is private and has one maintainer.
- **No cross-repo trigger.** The site reads R2 at the edge, so a new release shows up within seconds with no rebuild or PAT.

---

## 7. Secrets and trust boundary

- A private repo on GitHub Free has **no Environments and no required reviewers.** Use repo secrets, a tag-only trigger and `concurrency`.
  - Today only Rohan can push, and anyone who can push a tag can run the workflow with secrets.
  - A tag ruleset on a private repo needs a paid GitHub plan, so it is not available on Free.
- **Secret names:**
  - `CSC_LINK` (base64 p12) and `CSC_KEY_PASSWORD`.
  - `APPLE_API_KEY_P8`, `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`.
  - `MACOS_SIGNING_IDENTITY` and `MACOS_TEAM_ID`, passed as the script's `DSH_DESKTOP_MACOS_SIGNING_IDENTITY` and `DSH_DESKTOP_MACOS_TEAM_ID`. Do **not** export `APPLE_TEAM_ID`: it switches notarization to Apple ID authentication and breaks the API key path.
  - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, an Object Read & Write token for this bucket only.
- **The crown jewels are the P12, the App Store Connect key and the R2 token.**
  - A stolen R2 token cannot push a malicious *update*, because Squirrel checks the Developer ID.
  - It *can* re-point `latest.json` to a DMG that is notarized under someone else's ID, which compromises new installs.
  - Mitigations:
    - The bucket lock keeps published files fixed.
    - The Worker redirects only into `releases/`.
    - The hash is also published in the public site repo.
    - Alert on writes to `updates/*` that don't come from CI.
    - Rotate the token yearly.
- During the manual phase, the packager still needs a local `.p12` file (`CSC_LINK`). Export it to a private path outside the repo, and keep the `notarytool` keychain profile. Nothing goes into GitHub.
- Never print secrets, and never commit them.

---

## 8. Costs

| Item | Cost | Note |
|---|---|---|
| Apple Developer Program | **US$99/yr** | Required for Developer ID and notarization. There is no free way to ship without warnings. |
| `berberine.app` | about US$14/yr | Cloudflare Registrar at cost. `.dev` is optional as a defensive buy. |
| R2 | about $0 | 10 GB-month free and free egress. A release is about 200-300 MB. The bucket lock keeps each release for 180 days. After that, old builds can be deleted. |
| Workers static assets, Web Analytics, Email Routing, Workers Builds | $0 | Free tier. |
| Waitlist (Buttondown) | $0 | Free tier. |
| GitHub Actions, private repo | **$0.062 per macOS minute** | Free includes $12/mo, about 190 macOS minutes, shared with Linux CI. Waiting for notarization is billed too. Expect about $2-4 per release beyond that, and set a spending limit. |

---

## 9. Timeline

| When (IST) | What |
|---|---|
| Thu 3 Dec - Fri 4 Dec | Confirm or start Apple enrolment (Individual). Buy `berberine.app`. The GRE is Friday at 2 PM, so keep that day light. |
| Sat 5 Dec | Gate steps 2-5 on a branch: identity, version, rewiring, and the MCP check. Run the unsigned CI dry run. |
| Sun 6 Dec - Mon 7 Dec | Create the `berberine-site` repo with the one-page site, Get notified and the `/download` Worker. Create the R2 bucket, `dl.` and Cache Rules. Try the first signed build if the Apple account is active. |
| **Tue 8 Dec** | **The demo video goes out.** The site shows Get notified unless all gate steps 1-8 have passed. |
| Week of 14 Dec | Signing proof, clean-VM test and N→N+1 update test, then Download goes live. Signed releases move to CI. Show HN only after the download works. |
| Later | Beta channel, `minimumVersion` kill switch, Analytics Engine, Homebrew tap. |

---

## 10. What can't be undone on 8 Dec, and what is cheap to change later

- **Can't be undone once a build ships:** the bundle id, Team ID, feed URL `dl.berberine.app/updates/`, the version scheme, and arm64 only.
- **Cheap to change later:** the site design, CI vs local builds, the waitlist provider, beta, analytics, and the changelog format.

---

## 11. Open decisions for Rohan (each has a default, so "yes" accepts it)

1. **Apple account:** Individual now (fast, shows your name). Its Team ID is fixed for shipped builds. Choose Organization now only if you need a company name in Gatekeeper and can wait weeks for D-U-N-S.
2. **Bundle id `app.berberine.mac`, publisher "Rohan Malik":** yes.
3. **Arm64 only, macOS minimum = Electron 44's floor:** yes.
4. **8 Dec is video plus Get notified,** and Download goes live when the gate passes: yes.
5. **The `berberine-site` repo is public:** yes. The app repo stays private.
6. **Waitlist on Buttondown,** with no custom backend. It also gives you a launch newsletter: yes.
7. **CI:** run the unsigned dry run this week, then signed CI after one manual release. Set a GitHub Actions spending limit of $10/mo: yes.
8. **Beta channel:** not until there are users: yes.
9. **Trademark search on "Berberine" for software** (Class 9) before spending on a launch: yes.

---

## 12. Slide outline for the deck (12 slides)

1. **Berberine ships to Macs from Cloudflare.** Title. Dose mark, Ink background. Subtitle: "Website, download and updates. A plan, reviewed by the mr council."
2. **Where we are.** The private fork, the Electron 44 app, the upstream signing chain that exists, the COS uploader we replace, no release CI, domain available. Use the table from §0, cut down.
3. **The architecture in one picture.** The mermaid diagram from §1. Callouts: the separate site repo, R2 `releases/` and `updates/`, and the edge read that means "always latest" with no redeploy.
4. **How "always latest" works.** Tag → `release-mac.sh` → R2 → `/download` 302 and `latest-mac.yml`. Two pointer files in one folder drive the website and the in-app updater. They are written one after the other and can disagree for a few seconds.
5. **Hosting releases on R2.** The key layout, the bucket lock, create-only uploads, Cache Rules, free egress, and why private repo means R2 and not GitHub Releases.
6. **The gate.** The critical path Apple account → identity → signing proof → clean-VM install → update test → Download live, with a go or no-go owner on each step. "Download live is earned, not scheduled."
7. **What can't be undone on 8 Dec.** The two columns from §10.
8. **CI plan.** Unsigned dry run this week, signed CI after one proven manual release, the single-job workflow, secrets as repo secrets (Free plan limits), and the self-hosted fallback.
9. **Auto-update and rollback, honestly.** Generic feed, move to Applications, "Restart to update", no downgrades so rollback means stop offering and roll forward, and the recovery page.
10. **The website.** The IA from §4 as tiles: hero with the demo loop, how it works, install and docs, changelog, Get notified. Brand tokens, flat, charcoal first.
11. **Costs and risks.** The cost table, plus the top risks: Apple enrolment time, nested Python signing, hosted runner minutes and disk, the R2 token as a crown jewel, and MCP localhost security.
12. **Timeline and decisions.** The §9 table, with 8 Dec marked "video + Get notified", and the §11 defaults to approve with one "yes".
