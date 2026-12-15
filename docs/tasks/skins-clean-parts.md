# Task `skins.clean_parts`

Read `docs/tasks/README.md` first. It holds the rules for every task.

## Goal `skins.clean_parts.goal`

Implement the unit `skins.clean_parts` of `docs/plans/skins.md`. The operator wants a white light skin and a dark skin, and said that the colours of the parts must have one standard. After this unit, each part and each sheet of the shell gets each colour from a skin token. A check fails when a fixed colour comes back.

## Setup `skins.clean_parts.setup`

| Item | Value |
|---|---|
| Base | Branch from `origin/main`. This unit needs `skins.build_source`, which is on `main`. Write the base SHA in the PR, in the section `Base`. |
| Branch | `rohan/skins-clean-parts` |
| Temporary files | `$TMPDIR/berberine-skins-clean-parts/` |

Read these files before you edit code:

- `CLAUDE.md`

- `docs/specs/skins.md`: `skins.rule`, `skins.source`, `skins.tokens`, `skins.light`, `skins.dark`, `skins.surfaces`, and `skins.checks`. It is the authority for each rule and each value.

- `docs/specs/design.md`: `design.tokens` and `design.depth`

- `docs/plans/skins.md`: the row `skins.clean_parts`, `skins.plan.order`, and `skins.plan.review`

- `berberine/shell/src/skins.tokens.json`, `berberine/shell/scripts/skins.ts`, and `berberine/shell/tests/skins-source.spec.mjs`

- `berberine/shell/src/styles.css`, `berberine/shell/page.css`, and `berberine/shell/src/glass.css`

- `berberine/shell/src/main-widget/main.css`, `berberine/shell/src/setup/setup.css`, and `berberine/shell/src/dock/dock.css`

- `berberine/shell/src/components/alert.tsx`, and each part of `berberine/shell/src/ui/`

- `berberine/shell/tests/contrast.spec.mjs`

- `tools/brand-classes.mjs`

- `berberine/mcp/src/page-gate.ts`: `coreBlock`, `templateCore`, and `filesGate`

- The findings of [Ronitron007/berberine#410](https://github.com/Ronitron007/berberine/pull/410): the places that draw error text with the error fill, and the review comment

## Look Before You Build `skins.clean_parts.look`

Search for code that already does the job before you write new code. `tools/brand-classes.mjs` already reads each class of a part with the TypeScript parser, and it already fails on a Tailwind colour outside the palette. Build the new scan on it. If you write a part from scratch, write one line in the PR body that says why.

## Scope `skins.clean_parts.scope`

You can change these files:

- `berberine/shell/src/skins.tokens.json`: new skin tokens, each with a value in each skin

- `berberine/shell/src/berberine-tokens.css` and `berberine/shell/src/skins.json`: only through the script

- `berberine/shell/src/styles.css` and `berberine/shell/page.css`: the token map, and the rules outside the `brne-core` block

- `berberine/shell/src/glass.css`, `src/main-widget/main.css`, `src/setup/setup.css`, and `src/dock/dock.css`

- Each file of `src/ui/`, `src/components/`, `src/main-widget/`, `src/setup/`, and `src/dock/` that has a finding of the new scan

- `berberine/widget-kit/src/`: each file that has a finding of the new scan

- `berberine/shell/tests/contrast.spec.mjs`, and the specs of the shell that a changed class breaks

- `tools/brand-classes.mjs`

- `CLAUDE.md`: each fact about `tools/brand-classes.mjs`, the skin tokens, and the sheets of the shell that this unit makes wrong

These items are out of scope:

- The `brne-core` block of each `page/styles.css`. The gate `page-files` compares that block of a page with the block of the template. A change of it makes each page of an agent fail at its next install.

- The page files of `berberine/mcp/widget/template/` and of `berberine/mcp/widget/seed/`. The unit `skins.guide_text` changes the template.

- The pages of Electron main, and the fill of a window. The unit `skins.main_pages` changes them.

- `apps/desktop/`

- The skin setting

- The values of `skins.light` and `skins.dark` that exist. Change a value only when a contrast pair fails, and write it under `Findings`.

- The files under `docs/`

## Rules for the work `skins.clean_parts.rules`

- Each colour of a part and of a sheet in scope comes from a skin token. A part has no palette class, no Tailwind colour class, and no `dark:` class.

- A sheet in scope has no fixed colour value, and it reads no palette entry. It reads skin tokens only.

- The token `--dsw-alias-state-error-primary` becomes the error text of each skin. The error fill gets its own skin token, and `--destructive` reads that token. Thus the rule `.brne-state--error` of each built page gets the error text with no change of a `brne-core` block.

- Each `text-destructive` class becomes the class of the error text. The sheets that read `var(--destructive)` as a text colour read the error text token.

- The two Alerts get the tokens of info, success, and warning: the text, the fill, and the border of each state. Each token has a value in each skin. Each text passes 4.5:1 on its fill, and each border passes 3:1 when it is the only mark of the state.

- The Badge, the Switch, the Slider, the Dialog, the Checkbox, and the Button read skin tokens in place of their palette classes.

- The brand mark of `main-widget/dose-mark.tsx` reads skin tokens, so it shows on each skin.

- `glass.css` reads the skin tokens of the accent border and of the pressed accent fill.

- The dock page loads the token sheet. Its sheet reads skin tokens, and the line `color-scheme: light` goes away.

- The setup sheet reads skin tokens. Its blocks under `body[data-ds-dark-theme]` go away. The two skins give its dark values.

- The cream entries of the palette that no file reads go out of the skin source.

- Make the scan of `tools/brand-classes.mjs` one function. It takes a list of files and gives the findings. The tool sets the exit code.

- The scan reads `src/ui`, `src/components`, `src/main-widget`, `src/setup`, `src/dock`, each sheet of the shell, and `berberine/widget-kit/src`.

- The scan fails on each case of `skins.checks`. It also fails on a `.dark` selector in a part, and on a read of `data-ds-dark-theme`.

- The scan does not read the generated token sheet, the skin source, or a `brne-core` block.

- `contrast.spec.mjs` gets one pair for each new text token and for each border that is the only mark of a state. Each pair names the token that the part reads.

- Do not change how a part looks on the light skin, except where a fixed colour becomes the nearest skin token.

- Copy each screenshot that a smoke run saves into `/private/tmp/claude-501/s/895473704437/scratchpad/skins-clean-parts/shots/`. Give the paths in the report.

## Check `skins.clean_parts.check`

The check is the row `skins.clean_parts` of `docs/plans/skins.md`.

After the change, run each mutant of that row. Each mutant must make one check fail. Run one more mutant: put `.dark` back in `src/ui/chart.tsx`. Remove each mutant. Write the result of each mutant in the PR.

Run these commands, and capture each exit code:

```bash
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 OPENUI_TELEMETRY_DISABLED=1
corepack pnpm install --frozen-lockfile
corepack pnpm run build:artifacts
corepack pnpm run build:web
corepack pnpm run typecheck
corepack pnpm --filter @deepseek-ai/dsh-desktop run build
corepack pnpm exec vitest run --root berberine/shell
node tools/brand-classes.mjs
node tools/ui-sdk-load.mjs
node tools/widget-kit-imports.mjs
node tools/name-check.mjs
node tools/widgets-create.mjs
DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs
DSH_SMOKE_UISDK=1 node tools/smoke-desktop.mjs
DSH_SMOKE_WM=1 node tools/smoke-desktop.mjs
DSH_SMOKE_FIRST_RUN=1 node tools/smoke-desktop.mjs
```

`tools/widgets-create.mjs` is in the list because each page build imports `page.css`. `DSH_SMOKE_FIRST_RUN=1` is in the list because the setup sheet changes.

## App runs `skins.clean_parts.lock`

The last five commands start the app or a host. Follow `head.smoke_queue` of `CLAUDE.md` and `smoke_queue.requester` of `docs/specs/smoke-queue.md` for each one. Do not run `mkdir` or `rmdir` on the lock. Run a granted command with `BERBERINE_SMOKE_LOCK_HELD=1`.

When no grant comes in 90 minutes, or a call of `smoke-queue` fails, do not start the run. Open the PR as a draft, and write under `Findings` each command that did not run.

Under machine load, the watchdog can stop a healthy host. Run a failed host check one more time before you report it.

## Pull request `skins.clean_parts.pr`

Follow `tasks.protocol.pull_request`. The title is `skins.clean_parts: each part and each sheet of the shell reads skin tokens`. In `Findings`, give these items:

- The result of each mutant run

- Each token that you added, with its value in each skin and its measured ratio

- Each value of `skins.light` or `skins.dark` that you changed, and the pair that failed

- Each fact of `CLAUDE.md` outside the items that you can change, that this unit makes wrong

## Report `skins.clean_parts.report`

Report in at most 200 words. Give the PR link or the stop reason, each check with its exit code, the paths of the screenshots, and each open question.
