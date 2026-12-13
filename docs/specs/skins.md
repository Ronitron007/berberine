# Skins `skins`

This spec gives berberine two skins, `light` and `dark`. It also sets the rule that lets a person add more skins later. The operator gave the direction on 2026-12-12 (`skins.decisions`). This spec takes the dark mode from `design.later`.

## Terms `skins.terms`

| Term | Meaning |
|---|---|
| part | A component that berberine ships as its default, in `berberine/shell/src/ui/` and `berberine/shell/src/components/` |
| surface | One place where berberine draws UI. `skins.surfaces` lists them. |
| skin | One named look of the parts and the surfaces. This spec has the skins `light` and `dark`. |
| skin token | A CSS custom property that gets its value from a skin. `skins.tokens` lists the groups. |
| skin map | The block of CSS that gives each skin token its value for one skin |
| skin setting | The choice of the operator: `system`, `light`, or `dark` |
| palette | The fixed colours of the brand, such as Hive and Ink (`docs/brand/README.md`) |

## Decisions `skins.decisions`

The operator decided these points on 2026-12-12:

- The cream background goes. The light skin has a white background, black text, and yellow accents.

- The first version is a dark mode.

- The end goal is larger. A person can make a skin and give it to other persons. A person can also change the component library or the style. This spec does not build the end goal. It builds the seam for it.

- In this version, an agent cannot change the skin setting. Later, an agent can (`skins.later`).

- In this version, berberine does not build an agent page again by itself (`skins.old_pages`). The goal is that a new look for a built page is as easy as one more run of the build (`skins.later`).

The session settled these points, because the operator did not decide them. The operator can change each one:

- The skin setting has three values. The default is `system`, which follows the appearance of macOS.

- The dark skin keeps the charcoal values of [Ronitron007/berberine#244](https://github.com/Ronitron007/berberine/pull/244). Its text stays Bone, a warm off-white.


## What exists today `skins.today`

A read at commit `63792a826f` verified each line.

| Item | State |
|---|---|
| The parts | They hold no colour value. Each colour comes from a custom property. |
| The cream | It is the skin map of `body` in `berberine/shell/src/berberine-tokens.css`. |
| The charcoal | It is a second skin map in the same file, under `body[data-ds-dark-theme]`. |
| The attribute `data-ds-dark-theme` | No widget page sets it. Thus the charcoal never shows (`berberine/shell/tests/contrast.spec.mjs`, finding `dark_tokens_unreachable`). |
| The header, the menu, and the chip | Their sheets hold fixed light values (`apps/desktop/src/berberine-window-bar.ts`, `BAR_PAGE` and `CHIP_PAGE`). |
| The fill of a widget window | It is `#FFFFFF` (`apps/desktop/src/berberine-windows.ts`). |
| The red on charcoal | The Berry fill gives 2.65:1 on the charcoal plate. Text needs 4.5:1. |
| `glass.css` and `main-widget/main.css` | They read some palette colours directly, such as `var(--bb-bark)`. These values do not change with the skin. |

## The rule `skins.rule`

- A part, a sheet of the shell, and a sheet of Electron main read each colour from a skin token. They hold no colour value, and they read no palette colour directly.

- A skin is one skin map. A new skin adds one skin map and changes no part.

- Each skin map gives a value to each skin token. A check proves it (`skins.checks`).

- This rule is the seam for the end goal. A skin that a person makes later is a skin map from another source.

## Skin tokens `skins.tokens`

A skin token is each custom property that a skin map sets. These are the groups:

| Group | Tokens |
|---|---|
| Fills | the page, a card, a popover, the secondary fill, the muted fill, the hover fill, the well |
| Text | the text, the muted text, and the text on each fill |
| Accent | the accent fill, its text, and its border |
| Lines | the hairline, the line of a field, the focus outline |
| States | error, warning, success, and idle, as a fill and as text |
| Depth | the light and the dark of the soft depth pair (`design.depth`) |
| Charts | the five chart colours |

- The skins of this spec set only colours and depth. The radius, the fonts, and the spacing stay the same in each skin.

- The token map of `page.css` and of `src/styles.css` stays. It gives the shadcn names, such as `--card`, from the skin tokens.

- The border of the accent fill and its pressed fill become skin tokens. Today `glass.css` reads Bark and Root for them.

## The light skin `skins.light`

The light skin replaces the cream. The values in this table are a proposal. The operator judges them on screenshots (`skins.open.values`).

| Role | Cream today | Light skin |
|---|---|---|
| The page and a card | `#F3F0E6`, `#EDE8DC` | `#FFFFFF` |
| A popover, the secondary fill, the muted fill | `#E8E2D2` | `#F4F4F5` |
| The well | `#F7F4EC` | `#FAFAFA` |
| The hairline | `#D4CFC0` | `#E4E4E7` |
| The line of a field | `#7A766C` | `#76767C` |
| The muted text | `#5A574E` | `#5C5C61` |
| The text | Ink `#0A0A0B` | Ink `#0A0A0B` |
| The accent fill | Hive `#FFC41F` with a Bark border | The same |
| Error | Berry `#8E1D1D` | The same |
| The dark of the soft depth pair | A warm shadow, `rgba(40, 32, 16, 0.18)` | A neutral shadow, `rgba(0, 0, 0, 0.14)` |

The session measured these ratios with the contrast formula of WCAG 2:

- Ink on white gives 19.79:1.

- The muted text gives 6.65:1 on white and 6.05:1 on the muted fill.

- The line of a field gives 4.51:1 on white and 4.32:1 on the well.

- Hive on white gives 1.59:1. Thus yellow stays a fill, and no text is yellow on the light skin.

- Bark on white gives 5.27:1. Thus the accent fill keeps its Bark border.

Flashbang stays in the palette only as the text colour on Berry. `docs/brand/README.md` records that it is no longer a background.

## The dark skin `skins.dark`

- The dark skin is the charcoal skin map that exists. The page is Ink `#0A0A0B`, a card is `#1A1A1D`, and the text is Bone `#E8E2D2`.

- Bone on a card gives 13.43:1 (measured).

- The accent fill is Hive with Ink text. The brand allows yellow text on charcoal.

- The dark skin gets a new red for error text. It must give 4.5:1 on a card. A candidate is `#E5766C`, which gives 5.90:1 (measured).

- Each pair of the contrast check passes on the dark skin. The mark `light only` of the check goes away.

## The skin setting `skins.switch`

```mermaid
flowchart LR
  A[Settings tab: Appearance] --> B[action setSkin of main]
  B --> C[mcpSettings writes settings.json]
  C --> D[host sends berberine-skin]
  D --> E[Electron main sets nativeTheme.themeSource]
  E --> F[each page: prefers-color-scheme]
```

- The Settings tab of the main widget gets the section "Appearance", before "MCP modes". It has the choices System, Light, and Dark.

- The action `setSkin` of `main` writes the key `skin.mode` of `settings.json` through `mcpSettings`, the only writer of that file. It keeps the other keys. It refuses each value that is not `system`, `light`, or `dark`.

- A missing key means `system`.

- The host sends the skin setting to Electron main with the IPC message `berberine-skin`, at each host start and at each change.

- Electron main sets `nativeTheme.themeSource` to the skin setting. Nothing else writes `nativeTheme.themeSource`. The handler of the DSH window for `nativeThemeSet` goes off with a `berberine-trim` comment.

- Electron main knows the skin setting before it makes the first widget window. Thus no window shows the wrong skin at its first paint.

- Each surface gets its skin from the media query `prefers-color-scheme`, which follows `nativeTheme.themeSource`. A surface needs no script and no message for the skin.

- A change of the skin setting shows in each open window with no reload.

- A CLI host has no Electron main. It stores the skin setting and does nothing more.

## The surfaces `skins.surfaces`

| Surface | With this spec |
|---|---|
| The shared shell and an agent page | `berberine-tokens.css` keeps the light skin map on `body`. The dark skin map moves into `@media (prefers-color-scheme: dark)`. |
| The shadcn `dark:` classes | The `@custom-variant dark` lines go away. The default `dark:` variant of Tailwind uses the same media query. |
| The chart part | Its `dark` theme uses the same media query, not the class `.dark`. |
| The panel of the main widget | It gets both skins from the same sheets. `main-widget/main.css` reads only skin tokens. |
| The header, the menu, and the chip | `BAR_PAGE` and `CHIP_PAGE` get a light block and a dark block with the same roles as the skin maps. |
| The fill of a widget window | Electron main sets it to the card colour of the active skin, and sets it again when the skin changes. |
| A native menu | It follows `nativeTheme` (inferred). |
| `widget_screenshot` | It gives the skin that the operator sees. |
| The DSH token sheets | Their own dark values stay under `data-ds-dark-theme` and never show. The check of `skins.checks` proves that no part reads a token with no value in both skin maps. |
| The DSH window, the welcome window, the trace window | This spec does not change them. |
| The board of the canvas | The paper and the shapes keep their colours (`skins.later`). The parts around the board get the skin. |

## Pages built before `skins.old_pages`

- The CSS of an agent page comes from its build. Thus a page built before this spec keeps the cream, and it stays light in the dark skin.

- The name of a page build also hashes the skin sheets of the shell (`skins.foresight`). Then the next install of a page builds it again with both skin maps (`kit.gates`).

- The operator or an agent runs `widget_reload` for each agent widget after the update. The seed widget `canvas` in a profile that exists needs the same step.

- In this version, berberine does not do this step by itself. `skins.later` records the goal of the operator.

## What agents get `skins.agents`

- The guide of the mode `library` tells an agent to use the parts and the skin tokens. A page that does so gets both skins with no more work.

- A page with its own fixed colours keeps them in each skin. No gate checks it, as with the design language (`design.agents`).

- In this version, no tool sets the skin setting. Only the operator changes it. A tool for agents comes later (`skins.later`).

## Checks `skins.checks`

Each check can fail.

- `berberine/shell/tests/contrast.spec.mjs` runs each pair on the light skin and on the dark skin. No pair has the mark `light only`.

- A new check with no host reads the sheets and the parts of the shell and of `widget-kit`. It fails when a file holds a colour value or reads a palette colour directly. It also fails when a colour token that a file reads has no value in one of the two skin maps.

- The vitest specs of Electron main check that the message `berberine-skin` sets `nativeTheme.themeSource`, and that the fill of a widget window follows the skin.

- `tools/widgets-main.mjs` checks `setSkin`: each of the three values, a refused value, and the other keys of `settings.json`.

- `tools/page-rebuild.mjs` checks that a change of a skin sheet gives a new page build for the same sources.

- A new smoke flag, `DSH_SMOKE_SKIN=1`, checks the app. With `dark`, the page of `sample`, its header, its chip, and the panel must have the dark card colour. With `light`, the card must be `rgb(255, 255, 255)` and the text must be Ink.

- In the same run, a change of the setting must show with no reload. With `system`, the page must follow `nativeTheme.shouldUseDarkColors`. The check saves a screenshot of each surface in each skin in `$TMPDIR/berberine-skins/`.

## Foresight `skins.foresight`

The operator asked on 2026-12-12 for a little foresight in this version. The session chose these points. Each one keeps a later goal cheap, and each one is small.

- One method of `mcpSettings` writes the skin setting, and `setSkin` calls it. A later tool for agents calls the same method.

- The key is `skin.mode`, not `skin`. A later skin can have a light skin map and a dark skin map. Then a second key, `skin.name`, names the skin, and `skin.mode` stays.

- The name of a page build hashes the content of the skin sheets of the shell. Today it hashes only the version of each core package (`berberine/mcp/src/page-gate.ts`, verified by a read). Thus each later change of a skin makes the next install build the page again, with no version to raise by hand.

- The host keeps the source folder of each agent widget, which `widget_describe` gives as `source`. Thus a later action can run the build again for each slug. This version adds no such action.

## Later `skins.later`

- A tool that lets an agent change the skin setting. The operator decided on 2026-12-12 that an agent gets this later.

- A new look for a built page with one more run of the build. The operator set this goal on 2026-12-12. This spec does not choose how.

- More than two skins, with a name for each skin

- A file format for a skin that a person can give to another person. The Design Tokens format is a candidate (not checked).

- A skin sheet that berberine serves at run time. Then a new skin reaches a built page with no new build.

- A different component library behind the same skin tokens

- The radius, the fonts, and the spacing as parts of a skin

- A skin for one widget only

- A dark board for the canvas

- The window material of `design.material` in the dark skin

- Windows and Linux

## Open points `skins.open`

- `skins.open.values`: the values of `skins.light` and the red of `skins.dark`. The unit shows the screenshots of each surface in each skin, and the operator judges them.
