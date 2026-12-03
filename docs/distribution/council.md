# mr council record: Berberine website + DMG distribution plan

Date: 4 Dec 2026 (IST). Planning only. Nothing was created, deployed or sent.

## How the council ran

- **Claude Opus 5.5 (rung O)** and **Claude Sonnet 5.5 (rung S)** ran through `mr run --type review --difficulty hard --rung <O|S> --once`. Both used the Max plan through the `claude-limits` wrapper.
  - The local override `mr-council.yaml` turned off droid (BYOK) and turned off the hourly cap (`claude_limits.hour_max: null`).
  - mr's guard ran on every Claude call and allowed each one. It was not bypassed. `/home/box/mr` was not modified.
- **Codex `gpt-6.2-sol`** used high reasoning effort.
  - `review.codex` was enabled in the same override (`authors: [claude, grok]`, model allow-listed as `review:codex:gpt-6.2-sol`).
  - The installed mr only parses `review.codex` and does not execute it yet; the Codex backend is still on the unmerged `teardrop/codex-backend` branch.
  - Codex therefore ran the house-rule fallback, `codex exec -s read-only`, on the same document. It had no write access.
- **Grok Bot** wrote each draft, and each round fed the critiques into the next one.
- **Rounds:**
  - Round 1: draft v1, full critique.
  - Round 2: draft v2, verify the fixes and find what remains.
  - Round 3: v3, final check for facts and contradictions.
- **Raw critiques:** `rounds/r{1,2,3}-{opus,sonnet,codex}.md`.
- **mr task logs:** `t-97ee678c` (Opus r1), `t-24f874e4` (Sonnet r1), `t-10d9bc24` (Opus r2), `t-cc204c21` (Sonnet r2), plus round 3 below.

## Round 1 (v1 draft)

| Model | Top objection | Other key critiques |
|---|---|---|
| **Opus** | The "throwaway" first DMG locks in the bundle id, Team ID, app name and feed URL for good. Squirrel.Mac checks each update against the running app's designated requirement, so an 8 Dec build with upstream identity becomes an orphan. Either ship the real notarized v0.3.0 or demo from your own Mac. | <ul><li>The two versions disagree (`0.2.2-alpha.2` vs `0.3.0`). A prerelease suffix makes the app fetch `alpha-mac.yml`.</li><li>The beta folder layout is wrong: the generic provider reads `beta-mac.yml` in the same directory.</li><li>Promoting a beta without a rebuild breaks.</li><li>Rollback cannot downgrade.</li><li>Edge cache poisoning: verifying with a GET caches the object for a year, and a rerun re-signs different bytes under the same key.</li><li>Menu-bar apps need "move to Applications" and "Restart to update".</li><li>Signing the Python and native addons, and `__pycache__` writes breaking the seal.</li><li>The DMG itself must be notarized.</li><li>GitHub Free private repos have no Environments.</li><li>aws-cli checksum flag, `run_worker_first`, and the 25 MiB static-asset cap.</li><li>Cut the PAT, Analytics Engine, D1 and the beta channel. Use a local script before CI.</li></ul> |
| **Sonnet** | The plan builds a platform around a critical path nobody has proven: signing and notarizing a bundle with a Python runtime and native addons. Whether an Apple account exists is treated as a footnote. Do one manual sign, notarize and staple first. | <ul><li>Rollback does not roll back users who already updated.</li><li>Stapling changes the bytes, so hash after stapling.</li><li>Beta feed names are wrong.</li><li>Identity and feed are baked in.</li><li>Squirrel cannot update an app run from the DMG.</li><li>One version source of truth.</li><li>Required reviewers are unavailable, and anyone who can push a tag gets the secrets.</li><li>Secret names disagree, and `APPLE_API_KEY` is a file path.</li><li>Use create-only puts and a `concurrency` group.</li><li>`.yml` and `.json` are not cached by default, so set explicit Cache Rules, avoid cached 404s and turn off r2.dev.</li><li>The cost numbers were unverified.</li><li>The real security boundary: the P12 and ASC key are the crown jewels.</li><li>Build locally first, and delete the cross-repo trigger.</li></ul> |
| **Codex** | The 8 Dec demo depends on a signing and install path nobody has proven. Confirm the Apple membership, Developer ID and notarization today. Test a browser download on a clean Mac, or ship the video and hide Download. | <ul><li>Define the signed artifacts. Notarize and staple the app before the final ZIP, and sign the DMG.</li><li>Test the installed updater: no upstream endpoints in `app-update.yml`, and update A→B with data intact.</li><li>Channel semantics: `allowPrerelease` only works with the GitHub provider.</li><li>Make publishing recoverable when one of the two pointers fails, using R2 conditional writes.</li><li>Cache policy per path, with no-store on redirects. Beta objects are public by URL.</li><li>CI permissions, the Free 500 MB artifact limit and the 14 GB runner disk.</li><li>Delete the cross-repo trigger or do it properly.</li></ul> |

**What changed in v2:**
- Added a Phase 0 gate before anything is public: Apple account, final identity, one version source, an upstream endpoint audit, binding MCP to 127.0.0.1, signing proof, a clean-Mac test and an update test.
- Rollback became "stop offering, then roll forward".
- The feed moved to one `updates/` directory, and beta was deferred.
- Hashing now happens after stapling, and keys use create-only puts with a build number.
- Added explicit Cache Rules and turned off r2.dev.
- Repo secrets replaced Environments.
- Removed the cross-repo trigger, D1, Analytics Engine and the beta channel.
- The waitlist became a hosted form.
- Added a local `release-mac.sh` first, with CI as phase 2.

## Round 2 (v2 draft)

All three gave the same verdict: **yes, with fixes**.

| Model | Top objection | Other key critiques |
|---|---|---|
| **Opus** | The gate and the timeline disagreed. The update test was scheduled a week after Download went live. Publish N then N+1 to the real path before 8 Dec. | <ul><li>electron-builder already staples before zipping, so re-zipping with `ditto` makes the feed hashes stale.</li><li>Saying a stolen R2 token is harmless was wrong. A thief skips `If-None-Match`, and `wrangler r2 object put` can't send it.</li><li>A static footer SHA goes stale.</li><li>`+` in keys causes encoding problems.</li><li>127.0.0.1 is not enough: DNS rebinding means MCP needs Origin/Host checks and a token.</li><li>"CI after 3 releases" is too timid.</li><li>Individual→Organization may keep the Team ID; confirm with Apple.</li><li>Add a slide on what can't be undone vs what is cheap later.</li></ul> |
| **Sonnet** | The same timeline contradiction. A wrong baked-in feed URL strands the first users. | <ul><li>Stale footer, `min_os` and changelog on a site that never rebuilds.</li><li>A pre-staple zip vs `ditto` breaks the sha512.</li><li>V8 always needs `allow-jit` and `allow-unsigned-executable-memory`; without them the app notarizes but crashes at launch.</li><li>"Clean Mac" must be a fresh account or Tart VM, with the first launch offline.</li><li>MCP DNS rebinding.</li><li>Create-only applies to `releases/*` only, and a 412 on retry means compare hashes.</li><li>The threat statement was weak: a thief can use malware notarized under their own ID.</li><li>Tag-triggered CI runs the tagged workflow.</li><li>Ship CI this week with a dry run.</li><li>Give each open decision a default.</li><li>Present video-only as the likely path.</li><li>Add a critical-path and kill-switch slide.</li></ul> |
| **Codex** | Move the update test before launch, and verify the production feed embedded in the shipping build. | <ul><li>Wire the fork's real packaging: the default channel is `nightly` and the resolver builds its own feed path. I checked `desktop-auto-update-environment.mjs` and this is true.</li><li>`CSC_LINK` must be a local `.p12` path.</li><li>Use an App Store Connect **team** key.</li><li>Publishing and rollback must be safe to retry, and a staged Squirrel update can still install.</li><li>Close the MCP Host/Origin and R2-writer trust gaps with a bucket lock and a `/download` limited to the release path.</li><li>Three manual releases before CI is arbitrary.</li><li>Add a manual recovery path slide.</li></ul> |

**What changed in v3 (final):**
- The update test N→N+1 now runs on the real `updates/` path before any announcement.
- 8 Dec is presented as video plus "Get notified", the likely path. Download goes live when the gate passes, around the week of 14 Dec.
- No re-zip. Both feed files are generated from the final bytes.
- Keys are `releases/<v>/b<n>/`, with an R2 bucket lock on `releases/`, create-only puts only there, 412 means compare the hash, and the S3 API instead of wrangler for puts.
- The Worker serves `/api/latest` and `/api/releases`, so nothing on the static site goes stale. Redirects are limited to `dl.berberine.app/releases/`.
- The R2 token is treated as a crown jewel, with the hash also published in the public site repo and alerts on writes to `updates/*`.
- MCP gets Host/Origin checks and a per-install token as a gate step.
- The entitlements wording was corrected (V8 needs JIT).
- The clean-machine test uses a fresh account or Tart VM, with the first launch offline.
- The fork's `nightly` channel and COS resolver are rewired.
- `CSC_LINK` is decoded to a temporary path, and the ASC key is a team key with the Developer role.
- CI: an unsigned dry run this week, and signed CI after one proven manual release.
- Added a recovery page.
- Every open decision now has a default.
- Added slides on what can't be undone and on the critical-path gate.

## Round 3 (v3 final check)

Both reviewers said **fix first**, with small fixes. The mermaid diagram parses. Sonnet also checked every date and weekday. Opus was not re-run in round 3, because its round-2 fixes were all applied and the remaining check covered facts only. mr task: `t-292d82c6` (Sonnet r3).

| Model | Top objection | Other key critiques |
|---|---|---|
| **Sonnet** | The go/no-go rule listed only steps 1, 6, 7 and 8, so Download could go live without the MCP security step (5). | <ul><li>"Individual now" read as reversible, but the Team ID is not.</li><li>The hash in the site repo `CHANGELOG.md` contradicted "no cross-repo writes", so the plan now says Rohan commits it by hand.</li><li>It wasn't clear who builds, so `release-mac.sh` now owns the build.</li><li>Manual publishes had no lock.</li><li>The lock-window wording.</li><li>Tally vs Buttondown.</li></ul> |
| **Codex** | Enforce all eight gates, and remember that hiding the button doesn't hide `/download` or the R2 URLs. | <ul><li>**The MCP work was overstated.** `main` already has a loopback bearer-token handshake. I verified this in `deepwidgets/mcp/README.md`.</li><li>The fork's sample disables updates (`DSH_DESKTOP_AUTO_UPDATE_ENV=none`, which I verified).</li><li>A `bN` rebuild at the same SemVer won't update installed copies.</li><li>Exporting `APPLE_TEAM_ID` switches notarization to Apple ID authentication.</li><li>The packager needs a local `.p12` even for manual signing.</li><li>Archive both manifests before promotion, and handle 409s from the lock.</li><li>Run local rollback through the same lock as CI.</li><li>Tag rulesets on private repos need a paid plan.</li><li>Two pointers can disagree for a moment.</li></ul> |

**What changed in v3.1 (the file at `plan.md`):**
- Every gate step (1-8) is now required before Download goes live. During testing, `latest.json` carries `live:false`.
- The MCP step became a check in the packaged build of the existing token handshake, plus Host/Origin checks.
- Updates are explicitly turned on.
- `bN` folders are only for failed attempts that were never promoted. Anything shipped gets a new patch version.
- The Team ID is described as fixed, and the conversion as unconfirmed.
- The hash is committed by hand.
- `release-mac.sh` owns the build.
- An R2 `updates/.lock` object is shared by local runs and CI.
- 412 and 409 responses are handled on retry.
- Archived manifests are uploaded before promotion.
- `MACOS_TEAM_ID` replaces `APPLE_TEAM_ID`.
- A local `.p12` is used in the manual phase.
- The tag-ruleset caveat for paid plans is noted.
- Bucket lock retention is 180 days.
- Buttondown only.

## Where the council agreed (strong signal)

1. Proving signing and notarization on this bundle (Python and native addons) is the critical path, not the website.
2. The first shipped build fixes the bundle id, Team ID and feed URL for good.
3. Rollback cannot downgrade. It means stop offering and roll forward.
4. The update test N→N+1 must pass before launch.
5. A private repo on GitHub Free has no Environments or required reviewers.
6. Cut the cross-repo trigger, D1, Analytics Engine and beta. Read R2 at the edge.
7. Keep Rohan's asks: a separate site repo, and CI that always points to the latest build. Deferring CI "until 3 releases" was too timid.

## Where they differed

- **CI timing:** in round 1, Opus and Sonnet said to build locally for now. In round 2, all three pushed CI earlier. Resolution: an unsigned CI dry run this week, then signed CI after one proven manual release.
- **Sonnet's round 1 suggestion:** one repo with a `site/` folder. Rejected, because Rohan asked for a separate repo and the site can be public.
- **Sonnet's round 1 suggestion:** drop the Worker and link a stable-named DMG. Rejected, because the Worker is about 30 lines and makes "always latest" and download counting clean.
