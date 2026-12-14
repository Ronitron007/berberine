# Plan for skins `skins.plan`

This plan implements `docs/specs/skins.md`. The process is `widget_mvp.plan.process`. Each smoke run needs a granted ticket of the widget `smoke-queue` (`head.smoke_queue`).

## The tool `skins.plan.tool`

`skins.source` left the tool for the plan. The planning session ran a spike on 2026-12-15 and chose Style Dictionary `5.8.0`.

- The skin source is one file in the Design Tokens format, in `berberine/shell`. It holds the palette and the two skins. A skin points at a palette colour with an alias.

- A script of the shell runs Style Dictionary. It writes the colour properties of `berberine-tokens.css`, and one JSON file with the value of each skin token for each skin.

- Both outputs are in git. A spec of the shell runs the script again and fails when an output in git differs. Thus a hand edit of an output cannot stay.

- Electron main imports the JSON file at build time, so the bundle holds the values. A packaged app reads no skin file at run time.

- Style Dictionary is a dev dependency of the shell, with an exact version.

The spike gave these facts:

| Fact | Evidence |
|---|---|
| One file with two skins gives one sheet with a `body` block and a block under `@media (prefers-color-scheme: dark)` | ran, 16 lines of script with two formats |
| An alias from one token to another resolves | ran |
| The same run gives the JSON file | ran |
| The package has the Apache-2.0 license, needs Node 22, and its registry entry changed on 2026-11-03 | read the registry |
| The install adds 106 packages | ran `npm install` in a new folder |
| Two skins with the same token names in one run give a name warning | ran. The script builds each skin on its own, or it sets a name transform |
| The import of a JSON file through `tsdown` in Electron main | inferred, not run |

The package reads the Design Tokens format. That format is the candidate for a skin that a person gives to another person (`skins.later`). A script with no package needs its own code for the aliases and the format.

## Units `skins.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `skins.build_source` | `skins.source`, `skins.tokens`, `skins.light`, and `skins.dark`, with the tool of `skins.plan.tool`. The dark skin map goes under `@media (prefers-color-scheme: dark)`. The `@custom-variant dark` lines go away. The chart part uses the media query. The token map gets the name of the error text. The unit also adds `skins.md` to `head.map` in `CLAUDE.md`. | The install with `--frozen-lockfile`, the builds, and the typecheck pass. `corepack pnpm exec vitest run --root berberine/shell` passes. `contrast.spec.mjs` runs each pair on both skins, with no mark `light only`, and with the error fill and the error text as two pairs. A new spec runs the script and compares each output with the file in git. It also fails when one skin gives no value for a skin token. `tools/brand-classes.mjs` and `tools/ui-sdk-load.mjs` pass. `DSH_SMOKE_WIDGET=sample` reads `prefers-color-scheme` in the page, and the card of `sample` must have the card colour of that skin. | One token goes out of the dark skin. The muted text of the light skin becomes `#9A9A9A`. One value changes by hand in `berberine-tokens.css`. The error text of the dark skin becomes `#A33A32`. | None |
| `skins.clean_parts` | `skins.rule` in the shell. The two Alerts, the Badge, the Switch, the Slider, the Dialog, and the Button read only skin tokens. Each `text-destructive` class becomes the class of the error text. `glass.css`, `main-widget/main.css`, `setup/setup.css`, and `dock/dock.css` read only skin tokens. The dock loads the token map. No part has a `dark:` class. `tools/brand-classes.mjs` gets the scan of `skins.checks` for the shell and `widget-kit`. | `tools/brand-classes.mjs` scans `src/ui`, `src/components`, `src/main-widget`, `src/setup`, `src/dock`, each sheet of the shell, and `widget-kit`. It fails on each case of `skins.checks`. The specs of the shell pass. `DSH_SMOKE_MAIN=1`, `DSH_SMOKE_UISDK=1`, and `DSH_SMOKE_WM=1` pass. | `bg-blue-50` in `components/alert.tsx`. `var(--bb-bark)` in `glass.css`. A `dark:` class in `ui/button.tsx`. `text-destructive` in `main-widget/settings.tsx`. `#FBFAF7` in `dock/dock.css`. | `skins.build_source` |
| `skins.main_pages` | The rows of `skins.surfaces` for Electron main. The page of the header, the menu, and the tips gets a light block and a dark block under `prefers-color-scheme`, from the JSON file of the shell. The fill of a widget window and of the panel is the card colour of the active skin. Electron main sets the fill again when `nativeTheme` changes. `tools/brand-classes.mjs` also scans each page of Electron main. | `corepack pnpm exec vitest run apps/desktop/tests` checks that each block has the values of the skin source. The fill must follow `nativeTheme.shouldUseDarkColors`, and it must change on the event `updated`. `tools/brand-classes.mjs` fails on a colour value in a page of Electron main. The build of the desktop app passes. `DSH_SMOKE_WM=1` passes. | `rgb(255,255,255)` as a fixed value in the header page. The fill stays `#FFFFFF`. The dark block gets the values of the light skin. | `skins.clean_parts` |
| `skins.setting` | `skins.switch`: the one write method of `mcpSettings` for `skin.mode`, the action `setSkin` of `main`, and the section "Appearance" as the first section. Electron main reads `skin.mode` at its start, obeys the message `berberine-skin`, and is the only writer of `nativeTheme.themeSource`. The handler `nativeThemeSet` goes off. The unit adds the smoke flag `DSH_SMOKE_SKIN=1` and changes the section order in `DSH_SMOKE_MAIN`. `CLAUDE.md` gets the skin lines in `head.status`, `head.checks`, and `head.commands`. The docs PR of the unit changes `main_widget.settings` and the light base in `docs/brand/README.md`. | The specs of Electron main check the four points of `skins.checks`. `tools/widgets-main.mjs` checks `setSkin`: each of the three values, a refused value, and the other keys of `settings.json`. `DSH_SMOKE_SKIN=1` checks each surface in each skin, the change with no reload, the value `system`, and the two images of `widget_screenshot`, as `skins.checks` tells. `DSH_SMOKE_MAIN=1` passes. | The message `berberine-skin` sets nothing. `setSkin` takes the value `sepia`. `setSkin` drops the key `kit.refuseBuilds`. The handler `nativeThemeSet` stays on. Electron main reads `skin.mode` after the first window. | `skins.main_pages` |
| `skins.stale_pages` | `skins.old_pages` and the hash points of `skins.foresight`. The name of a page build hashes the shell files. The page gates store the shell hash for each build. The query `widgets` of `main` marks a stale page, and the row shows Reload. The action `reload` of `main` runs as the app. The seed install installs a stale seed page again. The docs PR of the unit changes `kit.gates`. | `tools/page-rebuild.mjs`: a change of one token value and a change of one part each give a new build. `tools/widgets-main.mjs`: the query marks a stale page, and `reload` clears the mark, also with the mode `library` off. `DSH_SMOKE_CANVAS=1` starts one time with a stale page of `canvas`, and the start builds it again. `DSH_SMOKE_MAIN=1`: the row of a widget with a stale page shows Reload. `tools/widgets-create.mjs` passes. | The hash leaves out `src/ui`. The gates write no record. `reload` keeps the mode check. The seed install skips a stale page. A removed seed widget comes back. | None |
| `skins.guide_text` | `skins.agents`: the guide of the mode `library` names the skin tokens and the class of the error text. The example child of the template uses them. | `tools/widgets-mcp.mjs` checks the text of the guide. `tools/widgets-create.mjs` installs a page from `library_template` with 0 warnings. `tools/brand-classes.mjs` also scans the page files of the template. | The guide has no line about the skin tokens. The example child gets `text-destructive`. | `skins.clean_parts` |

## Order `skins.plan.order`

```mermaid
flowchart LR
  A[skins.build_source] --> B[skins.clean_parts]
  B --> C[skins.main_pages]
  C --> D[skins.setting]
  B --> E[skins.guide_text]
  F[skins.stale_pages]
```

- The order is `skins.build_source`, `skins.clean_parts`, `skins.main_pages`, and `skins.setting`.

- `skins.stale_pages` needs no other unit, and it can start at once. A page with no record is a stale page, so the order of the merges does not change the result.

- `skins.stale_pages` and `skins.setting` both change `berberine/widget-main/src/index.ts` and `tools/widgets-main.mjs`. Thus they do not run at the same time.

- `skins.clean_parts`, `skins.main_pages`, and `skins.guide_text` all change `tools/brand-classes.mjs`. Thus they run one after the other.

- Until `skins.setting` merges, `nativeTheme.themeSource` is `system`. On a Mac with the dark appearance, `main` then shows the surfaces that have a dark block as dark and the others as light. The plan accepts this state on `main`. No release build starts between `skins.build_source` and `skins.setting`.

- Each unit that changes `berberine/widgets` or `berberine/mcp` runs the install, action, and crash replays. Each unit that changes a file under `widget_state_models.coverage` gets the review of the skill `widget-state-models`.

## The values `skins.plan.values`

`skins.open.values` stays open until `skins.setting` merges.

- `DSH_SMOKE_SKIN=1` saves a screenshot of each surface in each skin in `$TMPDIR/berberine-skins/`.

- The planning session reads the screenshots first and fixes each fault that it sees.

- Then the operator judges the values. A change of a value is a change of one file, the skin source, in one PR.
