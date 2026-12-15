# Task `skins.build_source`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `skins.build_source.goal`

Implement the unit `skins.build_source` of `docs/plans/skins.md`. The operator wants a white light skin in place of the cream, and a dark skin. This unit gives the colours one source file. It makes the light skin and the dark skin from that file. After the unit, the app shows the light skin on each Mac, and the checks can show the dark skin.

## Setup `skins.build_source.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. This unit needs no other unit. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/skins-build-source` |
| Temporary files | `$TMPDIR/berberine-skins-build-source/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/skins.md`: `skins.rule`, `skins.source`, `skins.tokens`, `skins.light`, `skins.dark`, `skins.switch`, and `skins.checks`. It is the authority for each rule and each value.

- `docs/plans/skins.md`: `skins.plan.tool`, the row `skins.build_source`, `skins.plan.order`, and `skins.plan.review`

- `berberine/shell/src/berberine-tokens.css`, `berberine/shell/src/styles.css`, `berberine/shell/page.css`, and `berberine/shell/src/glass.css`

- `berberine/shell/scripts/guide.ts` and `berberine/shell/package.json`

- `berberine/shell/tests/contrast.spec.mjs`

- `berberine/shell/src/ui/chart.tsx`: `THEMES` and `ChartStyle`

- `apps/desktop/src/main.ts`: the handler of `DESKTOP_IPC.nativeThemeSet`, and each read of `nativeTheme`

- `apps/desktop/src/preload-theme.ts`

- `apps/desktop/tests/main-startup.spec.ts`: the stub of `nativeTheme`, and each test that reads the theme source

- `tools/smoke-desktop.mjs`: `checkWidget`

## Look Before You Build `skins.build_source.look`

Search for code that already does the job before you write new code. The planning session chose Style Dictionary `5.8.0` after a spike (`skins.plan.tool`). Use it. If it cannot do a part, stop and report. Do not write a token tool of your own.

## Scope `skins.build_source.scope`

You can change these files:

- `berberine/shell/src/skins.tokens.json`: a new file, the skin source

- `berberine/shell/scripts/skins.ts`: a new script that runs Style Dictionary

- `berberine/shell/src/berberine-tokens.css`: the script writes the whole file

- `berberine/shell/src/skins.json`: a new file that the script writes, with the value of each skin token for each skin

- `berberine/shell/package.json` and `pnpm-lock.yaml`: the dev dependency `style-dictionary` at exactly `5.8.0`, and one script entry

- `berberine/shell/src/styles.css` and `berberine/shell/page.css`: the `@custom-variant dark` lines and the token map

- `berberine/shell/src/ui/chart.tsx`: only the read of the dark state. `charts-impl.tsx` reads no dark state.

- `berberine/shell/tests/contrast.spec.mjs`, and one new spec in `berberine/shell/tests/`

- `apps/desktop/src/main.ts`: the theme source at the start, and the handler of `nativeThemeSet`

- `apps/desktop/tests/main-startup.spec.ts`: only the tests that the change of the theme source breaks, and the new cases of this unit

- `tools/smoke-desktop.mjs`: `checkWidget`

- `CLAUDE.md`: the row `docs/specs/` of `head.map`, the row `Our packages` of `head.status`, the item `DSH_SMOKE_WIDGET` of `head.checks`, and the item of the shell specs in `head.checks`

These items are out of scope:

- Each part, and the sheets `glass.css`, `main-widget/main.css`, `setup/setup.css`, and `dock/dock.css`. The unit `skins.clean_parts` changes them.

- The pages of Electron main, and the fill of a window. The unit `skins.main_pages` changes them.

- The setting, the section "Appearance", and the smoke flag `DSH_SMOKE_SKIN`. The unit `skins.setting` adds them.

- `tools/brand-classes.mjs`

- A scale for the type, the spacing, or the motion

- The files under `docs/`

## Rules for the work `skins.build_source.rules`

- The skin source is one file in the Design Tokens format. It holds the palette, the values that each skin shares (the radius, the font, and the focus width of today), the light skin, and the dark skin.

- A skin points at a palette colour with an alias.

- The light skin has the values of `skins.light`. The page and a card are `#F4F5F6`.

- The dark skin has the values of `skins.dark`.

- Each skin gives a value for each skin token of `skins.tokens`. The state tokens of info, success, and warning have a value in each skin, and each one passes its contrast pair.

- The error fill and the error text are two tokens. The token map of `styles.css` and of `page.css` gives the error text its own shadcn name.

- The script writes each token that a skin has. It has no fixed list of token names.

- The script writes `berberine-tokens.css` with a first line that says that the file comes from the script.

- The dark skin map is under `@media (prefers-color-scheme: dark)`. No rule reads `data-ds-dark-theme`.

- Remove the `@custom-variant dark` lines. Do not change a `dark:` class of a part.

- Both output files are in git. The new spec of the shell runs the script in a temporary folder and compares each output with the file in git.

- The new spec also fails when one skin gives no value for a skin token of the other skin.

- `contrast.spec.mjs` runs each pair on both skins. Remove the mark `light only`. Add the error fill and the error text as two pairs.

- A contrast pair can fail in a sheet that is out of scope. Then stop and report the pair. Do not change that sheet.

- Electron main sets `nativeTheme.themeSource` to `light` before it makes a window. Comment out the body of the handler of `nativeThemeSet` with the marker `berberine-trim`, so the message changes nothing.

- In `checkWidget`, set `nativeTheme.themeSource` to `dark` over the inspector, and read the card colour of `sample`. Then set `light`, and read it again. Each colour must be the card colour of that skin in `skins.json`. Put the theme source back to `light` at the end, also when a step fails.

- Electron main does not read `skins.json` in this unit.

- In `main-startup.spec.ts`, keep what each test checks when the rule still holds. A test of a dark surface sets the theme source of the stub to `dark` after the start.

- One test checks that the handler sets the theme source. That rule is gone. Comment out its old lines with the marker `berberine-trim`. In their place, check that the message changes nothing.

- Add one case that checks that the theme source is `light` before Electron main makes a window.

- The chart part writes the dark colours under `@media (prefers-color-scheme: dark)`. It writes no `.dark` selector.

- The error text of `main-widget/main.css` and the rule `.brne-state--error` keep the colour of today. The unit `skins.clean_parts` changes them. Write each such place under `Findings`.

## Check `skins.build_source.check`

The check is the row `skins.build_source` of `docs/plans/skins.md`.

After the change, run each mutant of that row. Each mutant must make one check fail. Remove each mutant. Write the result of each mutant in the PR.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run build:web
corepack pnpm run typecheck
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
corepack pnpm exec vitest run --root berberine/shell
corepack pnpm exec vitest run apps/desktop/tests
node tools/brand-classes.mjs
node tools/ui-sdk-load.mjs
node tools/widget-kit-imports.mjs
node tools/name-check.mjs
DSH_SMOKE_WIDGET=sample node tools/smoke-desktop.mjs
node tools/widgets-create.mjs
```

The first install changes `pnpm-lock.yaml`. Run it one time with no `--frozen-lockfile`. Then the install with `--frozen-lockfile` must pass.

`tools/widgets-create.mjs` is in the list because each page build imports the token sheet.

## App runs `skins.build_source.lock`

The last two commands start the app or a host. Follow `head.smoke_queue` of `CLAUDE.md` and `smoke_queue.requester` of `docs/specs/smoke-queue.md` for each one. Do not run `mkdir` or `rmdir` on the lock. Run a granted command with `BERBERINE_SMOKE_LOCK_HELD=1`.

When no grant comes in 90 minutes, or a call of `smoke-queue` fails, do not start the run. Open the PR as a draft, and write under `Findings` each command that did not run.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Pull request `skins.build_source.pr`

Follow `tasks.protocol.pull_request`. The title is `skins.build_source: one skin source, the white light skin, and the dark skin`. In `Findings`, give these items:

- The result of each mutant run

- Each fact of `CLAUDE.md` outside the items that you can change, that this unit makes wrong

- Each value that you chose, because `skins.light` or `skins.dark` gives no value for a token

## Report `skins.build_source.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, and each open question.
