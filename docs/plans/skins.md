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
| `skins.build_source` | `skins.source`, `skins.tokens`, `skins.light`, and `skins.dark`, with the tool of `skins.plan.tool`. The dark skin map goes under `@media (prefers-color-scheme: dark)`. The `@custom-variant dark` lines go away. The chart part uses the media query. The token map gets the name of the error text. Electron main sets `nativeTheme.themeSource` to `light` at its start, and the handler `nativeThemeSet` goes off (`skins.plan.order`). The unit also adds `skins.md` to `head.map` in `CLAUDE.md`. | The install with `--frozen-lockfile`, the builds, and the typecheck pass. `corepack pnpm exec vitest run --root berberine/shell` passes. `contrast.spec.mjs` runs each pair on both skins, with no mark `light only`, and with the error fill and the error text as two pairs. A new spec runs the script and compares each output with the file in git. It also fails when one skin gives no value for a skin token. `tools/brand-classes.mjs` and `tools/ui-sdk-load.mjs` pass. `corepack pnpm exec vitest run apps/desktop/tests` checks that the theme source is `light` at the start, and that the message `nativeThemeSet` changes nothing. `DSH_SMOKE_WIDGET=sample` sets the theme source to `dark` and then to `light` over the inspector. After each change, the card of `sample` must have the card colour of that skin. | One token goes out of the dark skin. The muted text of the light skin becomes `#9A9A9A`. One value changes by hand in `berberine-tokens.css`. The error text of the dark skin becomes `#A33A32`. The handler `nativeThemeSet` stays on. | None |
| `skins.clean_parts` | `skins.rule` in the shell. The two Alerts, the Badge, the Switch, the Slider, the Dialog, and the Button read only skin tokens. Each `text-destructive` class becomes the class of the error text. `glass.css`, `main-widget/main.css`, `setup/setup.css`, and `dock/dock.css` read only skin tokens. The dock loads the token map. No part has a `dark:` class. `tools/brand-classes.mjs` gets the scan of `skins.checks` for the shell and `widget-kit`. | `tools/brand-classes.mjs` scans `src/ui`, `src/components`, `src/main-widget`, `src/setup`, `src/dock`, each sheet of the shell, and `widget-kit`. It fails on each case of `skins.checks`. The specs of the shell pass. `DSH_SMOKE_MAIN=1`, `DSH_SMOKE_UISDK=1`, and `DSH_SMOKE_WM=1` pass. | `bg-blue-50` in `components/alert.tsx`. `var(--bb-bark)` in `glass.css`. A `dark:` class in `ui/button.tsx`. `text-destructive` in `main-widget/settings.tsx`. `#FBFAF7` in `dock/dock.css`. | `skins.build_source` |
| `skins.main_pages` | The rows of `skins.surfaces` for Electron main. The page of the header, the menu, and the tips gets a light block and a dark block under `prefers-color-scheme`, from the JSON file of the shell. The fill of a widget window and of the panel is the card colour of the active skin. Electron main sets the fill again when `nativeTheme` changes. `tools/brand-classes.mjs` also scans each page of Electron main. | `corepack pnpm exec vitest run apps/desktop/tests` checks that each block has the values of the skin source. The fill must follow `nativeTheme.shouldUseDarkColors`, and it must change on the event `updated`. `tools/brand-classes.mjs` fails on a colour value in a page of Electron main. The build of the desktop app passes. `DSH_SMOKE_WM=1` passes. | `rgb(255,255,255)` as a fixed value in the header page. The fill stays `#FFFFFF`. The dark block gets the values of the light skin. | `skins.clean_parts` |
| `skins.hover_fill` | The hover fill of `skins.light` and `skins.dark`. The skin source gets one palette colour for the hover fill of each skin, `#DCDFE4` and `#28282C`. The token `dsw-alias-interactive-bg-hover` points at it, and the script writes the two outputs. The well keeps its value. `tests/contrast.spec.mjs` gets the pairs of the hover fill with the limit 1.1:1. | `corepack pnpm exec vitest run --root berberine/shell` passes: the hover fill gives at least 1.1:1 on a card and on a popover in each skin, and the outputs are the outputs of the script. `tools/brand-classes.mjs` passes. `DSH_SMOKE_UISDK=1` passes, and the session judges a screenshot of a list with an item under the pointer. | The hover fill of the light skin points at the well. The hover fill of the dark skin is `#141416`. A hand edit of the value in `berberine-tokens.css` only. | `skins.clean_parts` |
| `skins.setting` | `skins.switch`: the one write method of `mcpSettings` for `skin.mode`, the action `setSkin` of `main`, and the section "Appearance" as the first section. Electron main reads `skin.mode` at its start, in place of the fixed `light` of `skins.build_source`. It obeys the message `berberine-skin`, and stays the only writer of `nativeTheme.themeSource`. The unit adds the smoke flag `DSH_SMOKE_SKIN=1` and changes the section order in `DSH_SMOKE_MAIN`. `CLAUDE.md` gets the skin lines in `head.status`, `head.checks`, and `head.commands`. The docs PR of the unit changes `main_widget.settings` and the light base in `docs/brand/README.md`. | The specs of Electron main check the four points of `skins.checks`. `tools/widgets-main.mjs` checks `setSkin`: each of the three values, a refused value, and the other keys of `settings.json`. `DSH_SMOKE_SKIN=1` checks each surface in each skin, the change with no reload, the value `system`, and the two images of `widget_screenshot`, as `skins.checks` tells. `DSH_SMOKE_MAIN=1` passes. | The message `berberine-skin` sets nothing. `setSkin` takes the value `sepia`. `setSkin` drops the key `kit.refuseBuilds`. The theme source stays `light` with `skin.mode` `dark`. Electron main reads `skin.mode` after the first window. | `skins.main_pages` |
| `skins.stale_pages` | `skins.old_pages` and the hash points of `skins.foresight`. The name of a page build hashes the shell files. The page gates store the shell hash for each build. The query `widgets` of `main` marks a stale page, and the row shows Reload. The action `reload` of `main` runs as the app. The seed install installs a stale seed page again. The docs PR of the unit changes `kit.gates`. | `tools/page-rebuild.mjs`: a change of one token value and a change of one part each give a new build. `tools/widgets-main.mjs`: the query marks a stale page, and `reload` clears the mark, also with the mode `library` off. `DSH_SMOKE_CANVAS=1` starts one time with a stale page of `canvas`, and the start builds it again. `DSH_SMOKE_MAIN=1`: the row of a widget with a stale page shows Reload. `tools/widgets-create.mjs` passes. | The hash leaves out `src/ui`. The gates write no record. `reload` keeps the mode check. The seed install skips a stale page. A removed seed widget comes back. | None |
| `skins.guide_text` | `skins.agents`, in the room that the guide has (`skins.plan.review`). The guide of the mode `library` gets one short line: use the parts and the skin tokens, and find the names in `page/styles.css`. A comment in `page/styles.css` of the page template names each skin token and the class of the error text. The example child of the template uses them. | `tools/widgets-mcp.mjs` checks the line of the guide, and the guide keeps at most 8,000 characters. `library_template` gives the comment with each token name of the skin source. `tools/widgets-create.mjs` installs a page from `library_template` with 0 warnings. `tools/brand-classes.mjs` also scans the page files of the template. | The guide has no line about the skin tokens. The comment leaves one token out. The example child gets `text-destructive`. | `skins.clean_parts` |

## Order `skins.plan.order`

```mermaid
flowchart LR
  A[skins.build_source] --> B[skins.clean_parts]
  B --> C[skins.main_pages]
  C --> D[skins.setting]
  B --> E[skins.guide_text]
  B --> G[skins.hover_fill]
  F[skins.stale_pages]
```

- The order is `skins.build_source`, `skins.clean_parts`, `skins.main_pages`, and `skins.setting`.

- `skins.stale_pages` needs no other unit, and it can start at once. A page with no record is a stale page, so the order of the merges does not change the result.

- `skins.stale_pages` and `skins.setting` both change `berberine/widget-main/src/index.ts` and `tools/widgets-main.mjs`. Thus they do not run at the same time.

- `skins.clean_parts`, `skins.main_pages`, and `skins.guide_text` all change `tools/brand-classes.mjs`. Thus they run one after the other.

- `skins.hover_fill` changes only the skin source, its two outputs, and `tests/contrast.spec.mjs`. No other open unit changes these files. Thus it can run at the same time as `skins.main_pages`. The session added it on 2026-12-15: on the first render of the header, the fill of a control under the pointer did not show.

- From `skins.build_source` until `skins.setting` merges, the theme source is `light`. Thus each surface of `main` shows the light skin, also on a Mac with the dark appearance. `main` never shows a mix of the two skins. A release build can start between two units. Such a build has the light skin only.

- The dark skin shows in the app only after `skins.setting` merges. Until then, only the checks show it.

- Each unit that changes `berberine/widgets` or `berberine/mcp` runs the install, action, and crash replays. Each unit that changes a file under `widget_state_models.coverage` gets the review of the skill `widget-state-models`.

## The review of the plan `skins.plan.review`

Another session reviewed this plan on 2026-12-15 against the comments of the operator on the design system plan ([Ronitron007/berberine#402](https://github.com/Ronitron007/berberine/pull/402)). The planning session checked each point against the code and took these changes:

| Point of the review | Evidence | Change |
|---|---|---|
| The guide of the mode `library` has 1 free character of its 8,000 (2026-12-17) | `tools/widgets-mcp-library-guide.mjs` checks the limit, without the list of the parts. It measured 7,999. Thus a new line must take the place of an old one. | The row `skins.guide_text` puts the token names in `page/styles.css` of the template, and one short line in the guide. |
| A release build between two units shows a mix of the two skins | `apps/desktop/src/main.ts` sets the theme source from the message `nativeThemeSet` (read) | `skins.build_source` sets the theme source to `light` and turns that handler off. The review named this way as one of three. The session chose it, and the operator can change it. |
| The seed install can replace a widget that an agent installed under a seed slug | `seedWidgets` of `berberine/mcp/src/seed.ts` reads only the slug (read) | `skins.old_pages` has the rule of the seed folder. |

The task file of each unit also takes these points:

| Unit | Point |
|---|---|
| `skins.build_source` | The skin source has the state tokens of `skins.tokens`, each with a value in each skin. The script writes each token that a skin has, with no fixed list of names. A scale for the type, the spacing, or the motion is not in this unit. |
| `skins.clean_parts` | The scan of `tools/brand-classes.mjs` is one function. It takes a list of files and gives the findings. The tool sets the exit code. Thus a later check of an agent page can use the scan. The error text of `main-widget/main.css`, and the rule `.brne-state--error` of `src/styles.css` and of the two page sheets, change to the error text token. `skins.build_source` leaves them. |
| `skins.setting` | One function of Electron main draws a widget in a named skin, and `DSH_SMOKE_SKIN=1` uses it. `tools/widgets-main.mjs` also checks that `widget_call` on `main` with `setSkin` gives `unknown-widget`. The docs PR of the unit adds `setSkin` to the permission gaps of `docs/explore/widget-system/where-we-stand.md`, because the host half of a widget can call an action of `main` (`gap.main_actions` of `docs/specs/grants.md`). |
| `skins.stale_pages` | The record of the seed install keeps its form. The docs PR of the unit adds `reload` with the mode `library` off to the same permission gaps. |

The review also names three open calls of the operator: design as a gate, the brand file against `design.md`, and programs first. This plan changes none of them.

## The values `skins.plan.values`

The operator chose the white of the light skin, `#F4F5F6`, on 2026-12-15. Each other value of `skins.open.values` stays open until `skins.setting` merges.

- `DSH_SMOKE_SKIN=1` saves a screenshot of each surface in each skin in `$TMPDIR/berberine-skins/`.

- The planning session reads the screenshots first and fixes each fault that it sees.

- Then the operator judges the values. A change of a value is a change of one file, the skin source, in one PR.
