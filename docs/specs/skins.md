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
| skin source | The one file that holds the value of each skin token for each skin (`skins.source`) |
| stale page | An agent page whose build is older than the shell of the app (`skins.old_pages`) |
| skin setting | The choice of the operator: `system`, `light`, or `dark` |
| palette | The fixed colours of the brand, such as Hive and Ink (`docs/brand/README.md`) |

## Decisions `skins.decisions`

The operator decided these points on 2026-12-12:

- The cream background goes. The light skin has a white background, black text, and yellow accents.

- The first version is a dark mode.

- The end goal is larger. A person can make a skin and give it to other persons. A person can also change the component library or the style. This spec does not build the end goal. It builds the seam for it.

- In this version, an agent cannot change the skin setting. Later, an agent can (`skins.later`).

- In this version, berberine does not build the page of an agent widget again by itself (`skins.old_pages`). The goal is that a new look for a built page is as easy as one more run of the build (`skins.later`).

The operator decided this point on 2026-12-15:

- The white of the light skin is `#F4F5F6`. It replaces the `#FFFFFF` of the first proposal.

The session settled these points, because the operator did not decide them. The operator can change each one:

- The skin setting has three values. The default is `system`, which follows the appearance of macOS.

- The dark skin keeps the charcoal values of [Ronitron007/berberine#244](https://github.com/Ronitron007/berberine/pull/244). Its text stays Bone, a warm off-white.

- A widget with a stale page shows Reload in the panel. A seed widget with a stale page installs again at a host start (`skins.old_pages`).

- Reload in the panel is an act of the operator. Thus the action `reload` of `main` does not need the mode `library` (`skins.old_pages`).

- One file, the skin source, holds each colour value (`skins.source`).

A fresh reviewer read this spec on 2026-12-14 at commit `994edb5249`. The parts `skins.today`, `skins.rule`, `skins.source`, `skins.tokens`, `skins.dark`, `skins.switch`, `skins.surfaces`, `skins.old_pages`, `skins.checks`, and `skins.foresight` hold the fixes for its findings. A second fresh reviewer verified the fixes at commit `86b2a5de87`, and the same parts hold the fixes for its gaps.


## What exists today `skins.today`

A read at commit `d8ea684e71` verified each line.

| Item | State |
|---|---|
| The parts | Most colours come from a custom property. Some parts hold a fixed colour. `components/alert.tsx` uses Tailwind blue, green, and amber classes with `dark:` classes. `ui/alert.tsx`, `ui/badge.tsx`, `ui/switch.tsx`, `ui/slider.tsx`, `ui/dialog.tsx`, and `ui/button.tsx` use palette classes, such as `border-berry`, `text-flashbang`, `border-ink`, and `bg-ink/40`. `ui/button.tsx` also has `dark:` classes. |
| The cream | It is the skin map of `body` in `berberine/shell/src/berberine-tokens.css`. |
| The charcoal | It is a second skin map in the same file, under `body[data-ds-dark-theme]`. |
| The attribute `data-ds-dark-theme` | No widget page sets it. Thus the charcoal never shows (`berberine/shell/tests/contrast.spec.mjs`, finding `dark_tokens_unreachable`). |
| The header, the menu, and the tips | One sheet with fixed light values (`apps/desktop/src/berberine-window-bar.ts`, `BAR_PAGE`, and `berberine-window-tips.ts`, `TIP_SHEET`). The page is a `data:` page with the policy `default-src 'none'`. Thus it cannot load a sheet of the shell. |
| The dock | A page of the shell with its own sheet, `berberine/shell/src/dock/dock.css`. The sheet has fixed light values and `color-scheme: light`. It does not load the token map. |
| The panel and the setup window | They load `src/styles.css`, so they use the token map. `setup/setup.css` reads palette colours directly and holds fixed `rgb()` values. Its dark blocks are under `body[data-ds-dark-theme]`, so they never show. |
| The fill of a widget window | It is `#FFFFFF` (`apps/desktop/src/berberine-windows.ts`). |
| The error colour | One token, `--dsw-alias-state-error-primary`, gives the error fill (`--destructive`) and the error text. The parts and the panel write error text with the class `text-destructive`, which reads the fill. |
| The red on charcoal | The Berry fill gives 2.65:1 on the charcoal plate. Text needs 4.5:1. |
| `glass.css` and `main-widget/main.css` | They read some palette colours directly, such as `var(--bb-bark)`. These values do not change with the skin. |
| The name of a page build | It hashes the kit version, the name and the version of each core package, and the page files (`berberine/mcp/src/page-gate.ts`, `buildHash`). The version of `@berberine/shell` and of `@berberine/widget-kit` is always `0.0.0`. |
| Reload in the panel | It shows only for a widget that needs attention (`berberine/shell/src/main-widget/list-row.tsx`). |

## The rule `skins.rule`

- A part, a sheet of the shell, and a page of Electron main get each colour from a skin token.

- They hold no colour value, no palette class, and no Tailwind colour class, such as `bg-blue-50`.

- A part has no `dark:` class. The skin map gives the value for each skin.

- One file, the skin source, holds each colour value (`skins.source`).

- A new skin adds one entry to the skin source. It changes no part, no sheet, and no page of Electron main.

- Each skin gives a value to each skin token. A check proves it (`skins.checks`).

- This rule is the seam for the end goal. A skin that a person makes later is one more entry of the skin source.

## The skin source `skins.source`

- The skin source is one data file in `berberine/shell`. For each skin, it gives the value of each skin token.

- The build of the shell writes the skin maps of `berberine-tokens.css` from the skin source. The copy in `dist/tokens/`, which a page build reads, comes from the same step.

- Electron main reads the skin source for the colours of the header, the menu, the tips, and the fill of each window. These surfaces cannot load a sheet of the shell (`skins.today`).

- No second copy of a colour value exists. A check proves it (`skins.checks`).

- The plan chooses the tool that writes the skin maps. Style Dictionary is a candidate, and a script of the shell is another (not checked).

## Skin tokens `skins.tokens`

A skin token is each custom property that a skin map sets. These are the groups:

| Group | Tokens |
|---|---|
| Fills | the page, a card, a popover, the secondary fill, the muted fill, the hover fill, the well, the backdrop of a Dialog |
| Text | the text, the muted text, and the text on each fill |
| Accent | the accent fill, its text, its border, and its pressed fill |
| Lines | the hairline, the line of a field, the border of a thumb, the focus outline |
| States | error, warning, success, info, and idle. Error has two tokens: the error fill with its text, and the error text on a page or a card. |
| Depth | the light and the dark of the soft depth pair (`design.depth`) |
| Charts | the five chart colours |

- The skins of this spec set only colours and depth. The radius, the fonts, and the spacing stay the same in each skin.

- The token map of `page.css` and of `src/styles.css` stays. It gives the shadcn names, such as `--card`, from the skin tokens.

- The error fill and the error text are two skin tokens. Today one token gives both (`skins.today`).

- The token map gives the error text its own shadcn name. Each `text-destructive` class of the shell changes to the class of that name. The class `bg-destructive` keeps the error fill.

- The Alert gets the tokens of info, success, and warning in place of its Tailwind colour classes.

- The palette classes of the Alert of `ui/`, the Badge, the Switch, the Slider, the Dialog, and the Button become skin tokens.

- The border of the accent fill and its pressed fill become skin tokens. Today `glass.css` reads Bark and Root for them.

## The light skin `skins.light`

The light skin replaces the cream. The operator chose the white, `#F4F5F6` (`skins.decisions`). Each other value in this table is a proposal of the session. The operator judges them on screenshots (`skins.open.values`).

| Role | Cream today | Light skin |
|---|---|---|
| The page and a card | `#F3F0E6`, `#EDE8DC` | `#F4F5F6`, the white of the operator |
| A popover, the secondary fill, the muted fill | `#E8E2D2` | `#E8EAED` |
| The well | `#F7F4EC` | `#FCFCFD` |
| The hover fill | `#F7F4EC`, the value of the well | `#DCDFE4` |
| The hairline | `#D4CFC0` | `#D9DCE0` |
| The line of a field | `#7A766C` | `#76767C` |
| The muted text | `#5A574E` | `#5C5C61` |
| The text | Ink `#0A0A0B` | Ink `#0A0A0B` |
| The accent fill | Hive `#FFC41F` with a Bark border | The same |
| Error | Berry `#8E1D1D` | The same |
| The dark of the soft depth pair | A warm shadow, `rgba(40, 32, 16, 0.18)` | A neutral shadow, `rgba(0, 0, 0, 0.14)` |

The first proposal had `#F4F4F5` for the fills and `#FAFAFA` for the well. On the new white, those fills do not show, because they are almost the colour of the page. Thus the session chose new values. The fills are darker than the page, and the well is lighter than the page, as in the cream skin.

The hover fill had the value of the well until 2026-12-15. On the white, a lighter fill does not show: it gave 1.06:1 on a card. The cream gave 1.11:1 there. Thus the hover fill gets a value of its own, darker than a card and darker than a popover. The well keeps its value, for the fill of a field and for a pressed control.

The session measured these ratios with the contrast formula of WCAG 2:

- Ink gives 18.13:1 on the page, 16.42:1 on the muted fill, and 19.30:1 on the well.

- The muted text gives 6.09:1 on the page, 5.52:1 on the muted fill, and 6.48:1 on the well.

- The line of a field gives 4.13:1 on the page, 4.40:1 on the well, and 3.74:1 on the muted fill.

- The hover fill gives 1.22:1 on a card and 1.11:1 on a popover. Ink gives 14.81:1 on the hover fill, and the muted text gives 4.98:1.

- Hive gives 1.46:1 on the page. Thus yellow stays a fill, and no text is yellow on the light skin.

- Bark gives 4.83:1 on the page. Thus the accent fill keeps its Bark border.

- Berry gives 8.21:1 on the page. Flashbang on Berry gives 7.86:1.

- The hairline gives 1.26:1 on the page, and the muted fill gives 1.10:1. No rule sets a least ratio for them. The operator judges them on the screenshots.

Flashbang stays in the palette only as the text colour on Berry. `docs/brand/README.md` records that it is no longer a background.

## The dark skin `skins.dark`

- The dark skin is the charcoal skin map that exists. The page is Ink `#0A0A0B`, a card is `#1A1A1D`, and the text is Bone `#E8E2D2`.

- Bone on a card gives 13.43:1 (measured).

- The accent fill is Hive with Ink text. The brand allows yellow text on charcoal.

- The error text gets a new red on the dark skin. It must give 4.5:1 on a card. A candidate is `#E5766C`, which gives 5.90:1 (measured).

- The new red is never a fill. Flashbang text on it gives 2.58:1 (measured).

- The error fill of the dark skin stays the Berry fill `#A33A32`. Flashbang text on it gives 5.74:1 (measured).

- Each pair of the contrast check passes on the dark skin. The mark `light only` of the check goes away.

- The hover fill of the dark skin is `#28282C`, a proposal of the session (`skins.open.values`). It gives 1.18:1 on a card and 1.27:1 on a popover (measured). Bone gives 11.36:1 on it. The value before, `#141416`, gave 1.06:1 on a card and 1.02:1 on a popover, so a menu item under the pointer did not show.

## The skin setting `skins.switch`

```mermaid
flowchart LR
  A[Settings tab: Appearance] --> B[action setSkin of main]
  B --> C[mcpSettings writes settings.json]
  C --> D[host sends berberine-skin]
  D --> E[Electron main sets nativeTheme.themeSource]
  E --> F[each page: prefers-color-scheme]
```

- The Settings tab of the main widget gets the section "Appearance" as its first section. It has the choices System, Light, and Dark. The unit changes the section order in the check `DSH_SMOKE_MAIN`, and its docs PR changes `main_widget.settings`.

- The action `setSkin` of `main` writes the key `skin.mode` of `settings.json` through `mcpSettings`, the only writer of that file. It keeps the other keys. It refuses each value that is not `system`, `light`, or `dark`.

- A missing key means `system`.

- Electron main reads the key `skin.mode` from `settings.json` at its start, before it makes a window. It only reads the file. It gets the data home from `resolveDshHome`, as the host does.

- The host sends each later change to Electron main with the IPC message `berberine-skin`.

- Electron main sets `nativeTheme.themeSource` to the skin setting. Nothing else writes `nativeTheme.themeSource`. The handler of the DSH window for `nativeThemeSet` goes off with a `berberine-trim` comment.

- Thus Electron main knows the skin setting before it makes the first window, and no window shows the wrong skin at its first paint.

- Each surface gets its skin from the media query `prefers-color-scheme`, which follows `nativeTheme.themeSource`. A surface needs no script and no message for the skin.

- A change of the skin setting shows in each open window with no reload.

- A CLI host has no Electron main. It stores the skin setting and does nothing more.

## The surfaces `skins.surfaces`

| Surface | With this spec |
|---|---|
| The shared shell, an agent page, the panel, and the setup window | `berberine-tokens.css` keeps the light skin map on `body`. The dark skin map moves into `@media (prefers-color-scheme: dark)`. `main-widget/main.css` and `setup/setup.css` read only skin tokens. |
| The shadcn `dark:` classes | The `@custom-variant dark` lines go away, and no part has a `dark:` class (`skins.rule`). |
| The chart part | Its `dark` theme uses the same media query, not the class `.dark`. |
| The dock | `dock.css` loads the token map and reads only skin tokens. Its line `color-scheme: light` goes away. |
| The header, the menu, and the tips | `BAR_PAGE` gets a light block and a dark block under `prefers-color-scheme`. Electron main writes both blocks from the skin source. |
| The fill of a widget window and of the panel | Electron main sets it to the card colour of the active skin, from the skin source. It sets the fill again when `nativeTheme` changes. |
| A native menu | It follows `nativeTheme` (inferred). |
| `widget_screenshot` | It gives the skin that the operator sees. |
| The DSH token sheets | Their own dark values stay under `data-ds-dark-theme` and never show. Each colour token that the shell, `widget-kit`, and the page template read has a value in both skin maps (the reviewer ran a script). The check of `skins.checks` keeps this true. |
| The DSH window | macOS does not show it (`main_widget.provisional`). Its own DSH dark theme follows `prefers-color-scheme` (inferred, `packages/client/ui-theme/src/boot-theme.ts`). This spec checks nothing there. |
| The welcome window and the trace window | This spec does not change them. |
| The board of the canvas | The paper and the shapes keep their colours (`skins.later`). The parts around the board get the skin. |

## The default skin `skins.default`

On 2026-12-31 the operator decided that Plain is the look of berberine. It is always on, for each person. No skin picker comes with it: the operator holds that back until the look is stable. The setting `skins.switch` stays, because light and dark are the two modes of Plain.

| Place | How it gets Plain |
|---|---|
| A widget built after the skins | Electron main adds the marks of the skin to `<html>` and one sheet to the start of `<head>` when it serves the page. |
| A widget built before the skins | It gets the same, and a second sheet that maps the old names of the parts to Plain. |
| The panel, the setup window, the dock, and the switcher | The same marks and the same sheet |
| The message window | The same marks and the same sheet, on `dsh-app://shell/` |
| The header, its menu, its tips, and each window fill | Electron main reads the colours of Plain from `default.json`. |
| Storybook | It starts with Plain. |

- `berberine/shell/src/skin/default.ts` names the default skin. That line is the one place to change it.

- `corepack pnpm --filter @berberine/shell run skins` writes `src/skin/default.json`. It holds the marks, the paths of the two sheets, and the colours for light and dark. Electron main reads only this file.

- The build of the shell writes the sheets `skin.css` and `skin-old-page.css` into `dist/widget/`.

- `apps/desktop/src/berberine-skin-door.ts` is the one place that dresses a page. No file of a widget changes on the disk, and no widget builds again.

- A page is an old page when no style sheet of its build has the word `brne-skin`.

- The map for old pages is `berberine/shell/src/skin/old-page.ts`. It finds an old part by the marks that the part has in the page, such as `data-slot="button"`. It takes the values from the skin, so a change of Plain reaches old pages too.

- What an agent drew itself stays as it is, in an old page and in a new one. The colours follow Plain where the agent used the token names.

- A person can turn on Reduce Transparency in macOS. Then glass has no blur. The see-through fill of a popup and of a groove gets the full colour that it has on a Card. Thus the groove of tabs keeps its shade, and its labels stay easy to read. On an old page, a popup gets the same colour. A groove there stays see-through, and it looks the same.

- `tools/skin-default.mjs` builds one page on the parts of release 0.3.18 and one on the parts of today. It serves both through the code of Electron main. Each part must have the same colours and shadows on both pages, in light and dark. With Reduce Transparency, each groove must keep its colour, and a label that is not chosen must have a contrast of 4.5.

## Pages built before `skins.old_pages`

A stale page is about the build. The look of a page does not wait for a new build (`skins.default`).

- The CSS of an agent page comes from its build. Without `skins.default`, a page built before this spec kept the cream in each skin, also in a dark frame. Now it gets the colours of Plain.

- The page gates write the shell hash of each build in a record in the folder of the slug, outside the served build (`skins.foresight`). Today the gates keep only the name of the build, which mixes the page files in (`skins.today`).

- When the shell hash of the live build is not the shell hash of the app, the page is a stale page. A build with no record is a stale page.

- The query `widgets` of `main` marks a widget with a stale page. Its row in the panel shows Reload, as the row of a failed widget does.

- Reload calls the action `reload` of `main`. That action builds the page again from the source folder of the widget and keeps the state.

- The action `reload` of `main` runs as the app, as a seed install does. Thus it works when the mode `library` is off. Today it gives `mode-off` for a page widget in that case (`berberine/mcp/src/creation.ts`, `installNow`). The tool `widget_reload` keeps the mode check.

- At a host start, the seed install also installs a seed widget again when its page is stale. It also does this when the source of the seed widget changed (`canvas.ship.update`). Thus `canvas` gets both skins with no step of the operator. A seed widget that the operator removed stays removed.

- The seed install does this only when the source folder of the installed widget is a seed folder. A seed folder is a path that ends in `widget/seed/<slug>`. When an agent installed the slug from another folder, the seed install does not replace it. That widget shows Reload, which builds from its own source folder.

- The record of the seed install keeps its form.

- An agent can run `widget_reload` for a slug when the modes `create` and `library` are on.

- berberine does not build the page of an agent widget again by itself. `skins.later` records the goal of the operator.

## What agents get `skins.agents`

- The guide of the mode `library` tells an agent to use the parts and the skin tokens. A page that does so gets both skins with no more work.

- A page with its own fixed colours keeps them in each skin. No gate checks it, as with the design language (`design.agents`).

- In this version, no tool sets the skin setting. Only the operator changes it. A tool for agents comes later (`skins.later`).

## Checks `skins.checks`

Each check can fail.

- `berberine/shell/tests/contrast.spec.mjs` runs each pair on the light skin and on the dark skin. No pair has the mark `light only`. The error fill and the error text are two pairs.

- The same spec checks that the hover fill shows. In each skin, the hover fill must give at least 1.1:1 on a card and on a popover.

- A new check with no host reads each sheet and each part of the shell and of `widget-kit`, and each page of Electron main. The shell folders are `src/ui`, `src/components`, `src/main-widget`, `src/setup`, and `src/dock`.

- That check fails on a colour value outside the skin source, a palette read, and a Tailwind colour class. It fails on a `dark:` class and on a `text-destructive` class. It also fails when a colour token that a file reads has no value in one of the skins.

- The vitest specs of Electron main check the start and the message. Electron main must read `skin.mode` before it makes a window. Each of the three values must give the same value of `nativeTheme.themeSource`. The message `nativeThemeSet` of the DSH window must change nothing. The fill of a widget window must follow the skin.

- `tools/widgets-main.mjs` checks `setSkin`: each of the three values, a refused value, and the other keys of `settings.json`. It also checks that the query `widgets` marks a stale page, and that `reload` clears the mark, also with the mode `library` off.

- `tools/page-rebuild.mjs` checks the name of a page build for the same sources. A change of one token value must give a new build, and a change of one part must give a new build.

- `DSH_SMOKE_CANVAS=1` also starts one time with a stale page of `canvas`. The start must build that page again.

- `DSH_SMOKE_WIDGET=sample` checks the app. It sets the skin through the action `setSkin` of `main`. With `dark`, the page of `sample`, its header, and the fill of its window must have the dark card colour. With `light`, the card must be `rgb(244, 245, 246)`. A change of the setting must show with no reload. With `system`, `nativeTheme.themeSource` must be `system`. The check saves a screenshot of the window in each skin in `$TMPDIR/berberine-widget-skin/`.

- `DSH_SMOKE_MAIN=1` checks that the section "Appearance" is the first section of the Settings tab.

- No check covers a native menu or the render check window. The session accepted this.

## Foresight `skins.foresight`

The operator asked on 2026-12-12 for a little foresight in this version. The session chose these points. Each one keeps a later goal cheap, and each one is small.

- One method of `mcpSettings` writes the skin setting, and `setSkin` calls it. A later tool for agents calls the same method.

- The key is `skin.mode`, not `skin`. A later skin can have a light skin map and a dark skin map. Then a second key, `skin.name`, names the skin, and `skin.mode` stays.

- The name of a page build hashes the content of each file of `@berberine/shell` and of `@berberine/widget-kit` that a page build reads. The first group is `page.css` and each file that an `@import` or an `@source` line of `page.css` names. The second group is each file that a file of the first group imports with a relative path. The `@source` lines name the source of `widget-kit` and each file of the shell that a page can import, because Tailwind must read the classes of these files. The list in this spec has no file names, because `page.css` is the authority.

- The hash does not follow the `exports` of the shell. The entry `./dist/*` names the built page of the panel, which no page build reads. With that entry in the hash, a change of the panel only makes each page a stale page.

- Today the name hashes only the version of each core package, and these two versions are always `0.0.0` (`skins.today`). Thus each later change of a skin or of a part makes the next install build the page again. No person raises a version by hand.

- This hash of the shell files is the shell hash. The page gates store it for each build, apart from the name of the build. Thus the host knows a stale page with no build (`skins.old_pages`).

- The host keeps the source folder of each agent widget, which `widget_describe` gives as `source`. Thus a later action can run the build again for each slug. This version adds no such action.

## Later `skins.later`

- A tool that lets an agent change the skin setting. The operator decided on 2026-12-12 that an agent gets this later.

- berberine builds each stale page again by itself, or with one action for all pages. The operator set the goal on 2026-12-12: a new look for a built page is as easy as one more run of the build. This version gives the stale mark and Reload for one widget (`skins.old_pages`).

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

- `skins.open.values`: the values of `skins.light` and the red of `skins.dark`. The unit shows the screenshots of each surface in each skin, and the operator judges them. The white, `#F4F5F6`, is not open.

- The chart colours are part of `skins.open.values`. Hive is the first chart colour today, and it gives 1.46:1 on the page of the light skin.
