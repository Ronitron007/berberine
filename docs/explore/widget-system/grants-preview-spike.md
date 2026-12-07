# Result of the spike `grants.spikes.preview` `grants_preview_spike`

An Opus agent ran this spike on 2026-12-08 for the spec `grants` (`docs/specs/grants.md`). The scripts and the logs stayed in the temporary folder of the agent.

## Scope

- Base: `origin/main` c5452dba7e. The spike did not change the repository.

- pnpm 11.28.5 of the repository, node 24.8.0, macOS arm64, the npm registry.

- Each run used a temporary kit in `$TMPDIR/grants-spike/w1` to `w4`, with its own `DSH_HOME`. The kit folder copies `folder.ts`: `pnpm-workspace.yaml` (store, cache, `minimumReleaseAge: 1440`, `dangerouslyAllowAllBuilds: true`, the overrides), `.pnpmfile.cjs`, and `core/` links.

- Difference from the real kit: the `core/` links point to 5 core packages and `react-is` of the repository (React 18). The real kit has 10 core packages. The resolution rules are the same.

- The scripts are in `$TMPDIR/grants-spike/scripts`. Each step has its exit code and time in `$TMPDIR/grants-spike/timings.log`.

## The recommended sequence `preview.sequence`

### The preview

The preview runs in `<kit>/previews/<request id>/`. This folder has the same depth as `<kit>/versions/<n>/`, so `../../store` and `../../cache` stay correct. It is outside `versions/`, so `dropNewer` and `prune` do not touch it.

1. Record the current version as the base, for example `versions/3`.

2. Copy `package.json`, `pnpm-lock.yaml`, and `core/` of the base into the preview folder.

3. Write `.pnpmfile.cjs` from `kit.refuseBuilds` of now.

4. Write `pnpm-workspace.yaml` as the kit does, but put `strictDepBuilds: false` in place of `dangerouslyAllowAllBuilds: true`.

5. Run `pnpm add --save-exact --lockfile-only <spec>`.

6. Read the exact version from `importers['.'].dependencies[<name>].version` of the lockfile. Remove the peer suffix, such as `(react@core+react)`.

7. Write that exact version into `package.json`, and run `pnpm install --lockfile-only`.

8. Run `pnpm install --frozen-lockfile`. This step downloads the tarballs into the kit store and runs no install script.

9. Read `ignoredBuilds` of `node_modules/.modules.yaml`. A missing key means an empty list.

10. Run `pnpm view <name>@<version> license dist.unpackedSize deprecated time --json` for the registry data of the card.

11. Compare the `packages:` keys of the preview lockfile with the keys of the base lockfile. The new keys are the add. The removed keys are "Replaces".

12. Keep the folder until the request ends. Remove it at `done`, `failed`, `denied`, `cancelled`, and `expired`. A host start removes each folder that has no request.

The card data:

| Card part | Source |
|---|---|
| Exact version | Step 6 |
| Comes with | The new keys of step 11 that are in `node_modules/.pnpm` of step 8. Use this set, not the lockfile set. The esbuild lockfile has 27 entries, but only 2 install on this Mac. |
| Install scripts | `ignoredBuilds` of step 9 that are also in the new keys of step 11. `ignoredBuilds` also names each package of the base that has a script. |
| Replaces | The removed keys of step 11 |
| Registry data | Step 10 |

### The apply

The apply holds the kit lock (`kit.service.lock`), as each change does.

1. Read `current`. If it is the base of the preview, use the preview files. If it is not the base, go to the rebase steps.

2. Make `versions/<n+1>`. Copy `package.json` and `pnpm-lock.yaml` of the preview. Write `pnpm-workspace.yaml` (with `dangerouslyAllowAllBuilds: true`) and `.pnpmfile.cjs` from `kit.refuseBuilds` of now. Link `core/`.

3. Run `pnpm install --frozen-lockfile --offline --config.trust-lockfile=true`. The install scripts run in this step.

4. If step 3 fails with `ERR_PNPM_NO_OFFLINE_TARBALL` or `ERR_PNPM_NO_OFFLINE_META`, run it again with no `--offline`.

5. If the install passes, write the whole mark and point `current` at `versions/<n+1>`. If it fails, remove `versions/<n+1>`.

The rebase steps, when `current` moved after the preview:

1. Make a new preview folder from the new `current`.

2. Run `pnpm add --save-exact --lockfile-only <name>@<exact version of the preview>`.

3. Compare its new and removed keys with the stored preview. If they are the same, apply this lockfile with the apply steps. If they are not the same, the request fails with `preview-stale`.

A simpler rule is also safe: each move of `current` gives `preview-stale`. The rebase only stops false refusals when two adds wait at the same time.

## Timings

Each time is the wall time of one pnpm run.

| Step | date-fns@^4 (empty cache) | esbuild@^0.25 (empty cache) | Other runs |
|---|---|---|---|
| `add --lockfile-only` | 0.49 s | 2.98 s | 0.38 s to 1.03 s with a warm cache |
| `install --lockfile-only` (the pin) | 0.35 s | 0.35 s | 0.34 s to 0.43 s |
| `install --frozen-lockfile` (no scripts) | 2.15 s | 3.04 s | 0.52 s to 2.99 s |
| `pnpm view` (card data) | 0.98 s | not run | 0.45 s for tsx |
| Preview, all steps | about 4 s | about 6.5 s | |
| Apply `install --frozen-lockfile --offline --config.trust-lockfile=true` | 1.31 s | 0.86 s | 0.41 s to 2.39 s |

For comparison, the add of today (`pnpm add --save-exact`, then the pin) took 1.43 s plus 0.43 s for nanoid.

## The cases

| Case | Command and trimmed output | Exit | Code |
|---|---|---|---|
| Pure JS | `add --lockfile-only date-fns@^4` gives `date-fns@4.4.0`. The add is `["date-fns@4.4.0"]`. No `ignoredBuilds`. Apply installs 4.4.0. | 0 | `done` |
| Install script | `esbuild@^0.25` gives `0.25.12`. `ignoredBuilds: ["esbuild@0.25.12"]`. Installed on this Mac: `esbuild@0.25.12`, `@esbuild+darwin-arm64@0.25.12`. Apply prints `esbuild postinstall: Done`, and `esbuild --version` gives `0.25.12`. | 0 | `done` |
| No script runs in the preview | A test tarball with `preinstall`, `install`, and `postinstall` that write marker files. After `add --lockfile-only` and `install --frozen-lockfile`, no marker file exists, and `ignoredBuilds` names the package. | 0 | Not a case of the tool |
| Name that npm does not have | `[ERR_PNPM_FETCH_404] GET https://registry.npmjs.org/zz-no-such-pkg-...: Not Found - 404` | 1 | `not-found` |
| No matching version | `date-fns@^99` gives `[ERR_PNPM_NO_MATCHING_VERSION]` | 1 | `not-found` |
| Version in the 24-hour wait | `typescript@7.2.0-dev.20261207.1` gives `[ERR_PNPM_NO_MATURE_MATCHING_VERSION] 8 versions do not meet the minimumReleaseAge constraint` and `@typescript/typescript-darwin-arm64@7.2.0-dev.20261207.1 was published at 2026-12-07T09:00:58Z` | 1 | `install-failed`, with that pnpm code |
| Tag whose newest version is in the wait | `typescript@next` gives the older `7.2.0-dev.20261206.1`. It does not fail. | 0 | `done` with that version |
| Package of `kit.refuseBuilds` | With `["esbuild"]`: `esbuild@^0.25` and `tsx@^4` (esbuild is a dependency) give `[ERR_BERBERINE_KIT_REFUSED] berberine-kit: the package esbuild@0.28.2 is refused by kit.refuseBuilds`. `date-fns` passes. | 1 | `install-failed`, with `ERR_BERBERINE_KIT_REFUSED` |
| Range moved after the preview | The preview ran with a 3-day wait and got `lucide-react@1.87.0`. The registry now gives `1.88.0` to a new resolution. The apply installed `1.87.0`. | 0 | `done`. Not stale. |
| `current` moved after the preview | The base was `versions/1`, and another add made `versions/2`. The rebase of `date-fns@4.4.0` on `versions/2` gave the same add, `["date-fns@4.4.0"]`. | 0 | `done` (with the rebase), else `preview-stale` |
| `kit.refuseBuilds` changed after the preview | The frozen install gives `[ERR_PNPM_LOCKFILE_CONFIG_MISMATCH]`, also with `trust-lockfile`. `current` stays. | 1 | The rebase gives `ERR_BERBERINE_KIT_REFUSED` (`install-failed`) when a package of the add is refused now. Else the rebase passes. With no rebase: `preview-stale`. |
| Previewed version not there (the lockfile edited to `nanoid@5.1.99`) | Online: `[ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION]`. Online with `trust-lockfile`: `[ERR_PNPM_FETCH_404]`. Offline: `[ERR_PNPM_NO_OFFLINE_TARBALL]`. `current` stays each time. | 1 | `preview-stale` |
| Kit lock held by another process | A live process ID in `current.lock`. The preview passed. The hash of the `current` tree did not change. | 0 | The preview needs no lock. |
| Preview at the same time as an apply | The preview of `tsx@^4` ran during the apply of `clsx@^2`. Both passed. | 0 | The store and the cache accept two runs at a time. |

The apply maps these pnpm codes to `preview-stale`: `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH` (with no rebase), `ERR_PNPM_FETCH_404`, `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`, `ERR_PNPM_NO_OFFLINE_TARBALL` after the online try, and `ERR_PNPM_TARBALL_INTEGRITY`. The last code was not tested. Each other failure of the apply gives `install-failed` with the pnpm code. The preview itself never gives `preview-stale`.

## Points of the specs that are wrong or missing

- `grants.dsh` and `grants.spikes.preview` name `inspect(spec)` and `pendingBuilds` of the plugin manager as candidates. Neither fits. `inspect` reads only the top package (`name version description dsh`) with `pnpm view`, and it refuses a package with no `dsh.bundle` (`not-a-bundle`). `pendingBuilds` needs a full install, and it writes `allowBuilds` into the profile `pnpm-workspace.yaml`. Use `ignoredBuilds` of `.modules.yaml`.

- `grants.checked` names `--ignore-scripts` as a candidate. It runs no script, but it records nothing. Thus it can not find the install scripts.

- `grants.preview` says that the preview does not hold the lock "while the card waits". The preview needs the lock at no time. It writes only its own folder, the store, and the cache.

- `grants.preview` treats a move of the registry as a cause of `preview-stale`. With a frozen lockfile, a newer version in the range does not make the preview stale. The causes of `preview-stale` are a move of `current`, a change of `kit.refuseBuilds`, and a previewed tarball that is gone.

- `grants.preview` names "a version in the wait of 24 hours" as a failure. That is true only for an exact version, or for a range with no old version. A tag or a range picks an older version, and the card must show that version.

- `grants.card.package` "Comes with" and "Install scripts" do not say which set to use. The lockfile has the optional packages of each platform. The preview install of the whole kit names the scripts of the base too. Use the set of `preview.sequence`.

- `kit.service.errors` and `KitErrorCode` have no `preview-stale`. The unit `grants.packages` must add it.

- `grants.checked` cites the folder file of the kit at its path before the rename. The file is now `berberine/kit/src/folder.ts`.

- `kit.terms` says that the core has 8 packages, and `kit.folder` gives the kit folder with the name before the rename. The code has 10 core packages (with `@quickdrawjs/core` and `@quickdrawjs/react`) and uses `berberine/kit`.

- The apply needs `--config.trust-lockfile=true` for the same reason as the start (`kit.checked.offline`). The preview already ran the release hold on the same lockfile. `grants.apply` does not say this.
