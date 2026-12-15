# Task `skins.main_pages`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `skins.main_pages.goal`

Implement the unit `skins.main_pages` of `docs/plans/skins.md`. The operator wants a white light skin and a dark skin. Today the header of a widget window is white, and the page below it has the card colour `#F4F5F6` of the light skin. After this unit, the header, its menu, its tips, and the fill of each window get their colours from the skin source, in each skin.

## Setup `skins.main_pages.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. This unit needs `skins.clean_parts`, which is on `main`. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/skins-main-pages` |
| Temporary files | `$TMPDIR/berberine-skins-main-pages/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/skins.md`: `skins.rule`, `skins.source`, `skins.tokens`, `skins.surfaces`, `skins.switch`, and `skins.checks`. It is the authority for each rule.

- `docs/specs/window-manager.md`: the part about the header

- `docs/plans/skins.md`: the row `skins.main_pages`, `skins.plan.order`, and `skins.plan.review`

- `berberine/shell/src/skins.tokens.json`, `berberine/shell/scripts/skins.ts`, and `berberine/shell/src/skins.json`

- `berberine/shell/page.css`: the token map, for the token behind `--card`, `--popover`, `--foreground`, `--muted-foreground`, `--border`, and the hover fill

- `apps/desktop/src/berberine-window-bar.ts`: `BAR_PAGE` and its `:root` line

- `apps/desktop/src/berberine-window-tips.ts` and `apps/desktop/src/preload-widget-bar.ts`

- `apps/desktop/src/berberine-windows.ts`: the code that makes a window, and `setBackgroundColor`

- `apps/desktop/src/berberine-menu-bar.ts` and `apps/desktop/src/berberine-setup-window.ts`: the code that makes each window

- `apps/desktop/src/main.ts`: `chromeFallbackFill`, as an example of a fill that follows `nativeTheme`

- `apps/desktop/tests/berberine-window-bar-page.spec.ts`, `berberine-window-header.spec.ts`, `berberine-windows.spec.ts`, and `berberine-menu-bar.spec.ts`

- `tools/brand-classes.mjs`: `scanSkins` and `skinScanFiles`

- `tools/smoke-desktop.mjs`: `checkWidget`

## Look Before You Build `skins.main_pages.look`

Search for code that already does the job before you write new code. `chromeFallbackFill` of `main.ts` has the pattern of a fill that changes on the event `updated`. `scanSkins` has the scan. `checkWidget` already sets the theme source to `dark` and to `light` and reads the card colour. Find how the build of the desktop app can take a JSON file of another package into the bundle of Electron main. If you write a part from scratch, write one line in the PR body that says why.

## Scope `skins.main_pages.scope`

You can change these files:

- `apps/desktop/src/berberine-window-bar.ts` and `apps/desktop/src/berberine-window-tips.ts`

- `apps/desktop/src/berberine-windows.ts`, `apps/desktop/src/berberine-menu-bar.ts`, and `apps/desktop/src/berberine-setup-window.ts`: only the fill of a window

- One new file in `apps/desktop/src/` for the skin values of Electron main

- The config of the desktop build, only when the JSON import needs it

- `berberine/shell/src/skins.tokens.json`, and its two outputs through the script: only when the header needs a token that no skin token gives

- The specs of `apps/desktop/tests/` that this change breaks, and new specs

- `tools/brand-classes.mjs`

- `tools/smoke-desktop.mjs`: only `checkWidget` and its helpers

- `CLAUDE.md`: each fact about the header, the fill of a window, and `tools/brand-classes.mjs` that this unit makes wrong

These items are out of scope:

- The skin setting, the message `berberine-skin`, and the theme source. The theme source stays `light` (`skins.setting`).

- The DSH window, the welcome window, and the trace window

- The dock window. It is transparent, and its page reads the skin tokens.

- The parts and the sheets of the shell

- The size, the layout, and the behaviour of the header

- The files under `docs/`

## Rules for the work `skins.main_pages.rules`

- Electron main takes the skin values from `berberine/shell/src/skins.json`. The build of Electron main puts the values in its bundle. Electron main reads no file of the shell when it runs, so the packaged app needs no new file.

- One function of Electron main gives the values of one skin by its name, `light` or `dark`. The page of the header and each fill use this function. Keep no second copy of a value.

- The style of `BAR_PAGE` has one block with the light values and one block with the dark values under `@media (prefers-color-scheme: dark)`. Electron main writes each block from the skin values.

- The header surface is the card colour. The menu has the popover colour and the hairline border. The title, the controls, and the tips get their text colours from the text tokens of the skin.

- `BAR_PAGE` and the tips have no fixed colour value. A shadow of the menu or of a tip comes from a skin token too.

- The fill of the page view of a widget window, of the panel, and of the setup window is the card colour of the active skin. The active skin is `dark` when `nativeTheme.shouldUseDarkColors` is true.

- Electron main sets each fill again on the event `updated` of `nativeTheme`. A closed window removes its listener.

- The scan of `tools/brand-classes.mjs` also reads each file of Electron main that holds a page or a fill of berberine. It fails on a fixed colour value there. The transparent value `#00000000` passes.

- `checkWidget` also reads the surface colour of the header and the fill of the page view, with the theme source `dark` and then `light`. Each must be the card colour of that skin in `skins.json`.

- Copy each screenshot that a smoke run saves into `/private/tmp/claude-501/s/895473704437/scratchpad/skins-main-pages/shots/`. Save one screenshot of the window of `sample` with its header in each skin, if `checkWidget` saves none.

## Check `skins.main_pages.check`

The check is the row `skins.main_pages` of `docs/plans/skins.md`, with one change. `DSH_SMOKE_WM=1` fails on `origin/main` in 3 of 3 runs, at a different step each time (ticket T14 of 2026-12-15). Thus `DSH_SMOKE_WIDGET=sample` is the app check of this unit. Run `DSH_SMOKE_WM=1` one time, and report its failing step. Its result does not stop the PR.

After the change, run each mutant of that row. Each mutant must make one check fail. Remove each mutant. Write the result of each mutant in the PR.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run build:web
corepack pnpm run typecheck
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
corepack pnpm exec vitest run apps/desktop/tests
corepack pnpm exec vitest run --root berberine/shell
node tools/brand-classes.mjs
node tools/name-check.mjs
DSH_SMOKE_WIDGET=sample node tools/smoke-desktop.mjs
DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs
```

After the desktop build, search the built file of Electron main for the card colour of each skin. Each must be there. Write the command and its result in the PR.

## App runs `skins.main_pages.lock`

The last two commands start the app. Follow `head.smoke_queue` of `CLAUDE.md` and `smoke_queue.requester` of `docs/specs/smoke-queue.md` for each one. Do not run `mkdir` or `rmdir` on the lock. Run a granted command with `BERBERINE_SMOKE_LOCK_HELD=1`.

Before a ticket, read the load of the machine with `uptime`. When the load average of 1 minute is more than 6, wait. A smoke run under a high load fails with a debugger timeout.

When no grant comes in 90 minutes, or a call of `smoke-queue` fails, do not start the run. Open the PR as a draft, and write under `Findings` each command that did not run.

Run a failed `DSH_SMOKE_WIDGET=sample` one more time before you report it.

## Pull request `skins.main_pages.pr`

Follow `tasks.protocol.pull_request`. The title is `skins.main_pages: the header and the window fill follow the skin`. In `Findings`, give these items:

- The result of each mutant run

- Each token that the header reads, with its value in each skin

- Each token that you added

- How the values get into the bundle of Electron main

- The failing step of `DSH_SMOKE_WM=1`

- Each fact of `CLAUDE.md` that this unit makes wrong and that did not fit. A commit hook limits the size of `CLAUDE.md`.

## Report `skins.main_pages.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, the paths of the screenshots, and each open question.
