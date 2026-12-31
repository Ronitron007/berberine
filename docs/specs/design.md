# Design language `design`

This spec sets the design language of the parts that berberine ships as its default. The operator gave the direction on 2026-12-02 (`design.decisions`). The rules come from the HealForm write-up `docs/design/frosted-glass-neumorphism.md` in `Ronitron007/healform`, on the branch `rohan/clear-glass-hero`. That write-up measured each number on rendered pixels in Chromium. This spec adapts its rules to the surfaces of berberine.

The names in this spec use the prefix `brne` of `rename.decisions`. Before the rename lands, each unit writes `dw` in place of `brne`. Thus one rename pass covers the new names too (`rename.places.code`).

## Terms `design.terms`

| Term | Meaning |
|---|---|
| frosted glass | A translucent surface that blurs what is behind it. It has a light rim, a faint grain, and a soft light bloom. |
| clear glass | A thinner glass for large type only. More of the backdrop shows through it. |
| soft depth | The neumorphic look of a control. A light shadow up and to the left, and a darker warm shadow down and to the right, make the control look raised. |
| raised | A control with the soft depth pair outside it, such as a button |
| pressed | A raised control with both shadows inside it, and 1 px lower. It shows `:active`, `aria-pressed="true"`, and a selected option. |
| well | An inset area that holds an input, a track, or a toggle |
| line | The 1 px outline of a well |
| mist | The tint colour of the glass fill |
| stack | One glass surface and all the elements in it |
| backdrop root | An element that limits what a child `backdrop-filter` sees. An element with `backdrop-filter`, `opacity` below 1, `filter`, `mask`, `clip-path`, or `mix-blend-mode` is a backdrop root. |
| material | The blur that the operating system draws behind a window: `vibrancy` on macOS and `backgroundMaterial` on Windows 11 |
| backdrop set | The fixed images that a check paints behind a page in place of the material and the desktop |
| surface | One place where berberine draws UI. `design.surfaces` lists them. |

## Decisions `design.decisions`

The operator decided these points on 2026-12-02:

- Frosted glass and neumorphic soft depth are the design language of the parts that berberine ships as its default. On 2026-12-31 the operator replaced this point with the flat look of the skin Plain (`skins.default`). The parts of this spec about soft depth describe the skin `berberine`, which stays in Storybook.

- The colours come from the name (`rename.colours`). Berberine is a bright yellow plant alkaloid, and people used it as a yellow dye. Under UV light it glows yellow-green. Barberry berries are red.

- No colour value is chosen yet. The colours are the open point `design.open.colours`.

These points follow from earlier decisions:

- Agents get the design language as advice, not as a rule, as they get the parts library (`ui_sdk.decisions`). No page gate checks it, warns about it, or refuses a page for it.

- CSS gives the look. HealForm tested two refraction libraries and chose CSS only (`design.research`).

## The surfaces `design.surfaces`

The table gives what the code does today (verified by a read of the named files on base `5e3abdf2ab`).

| Surface | Code | Today |
|---|---|---|
| Widget window | `apps/desktop/src/deepwidgets-windows.ts`, `open()` | A `BrowserWindow` with `frame: false`. It sets no `transparent`, no `vibrancy`, and no `backgroundColor`, so Electron paints its default white. The page sets `background: transparent` on `html` and `body` (`page.css`). Its default size is 320 by 300 points (`window_manager.data`). |
| Menu bar panel | `apps/desktop/src/deepwidgets-menu-bar.ts` | `electron-menubar` 11.1.1 makes a `BrowserWindow` with `show: false` and `frame: false` (read in its `lib/index.cjs`). The options add no `vibrancy` and no `transparent`. The size is 420 by 600 pixels (`main_widget.provisional`). |
| Pill and menu | `apps/desktop/src/deepwidgets-window-bar.ts`, `BAR_PAGE` | A `WebContentsView` over the page, with `setBackgroundColor('#00000000')`. Its sheet has fixed light values, such as `--pop: rgb(255,255,255)`. It does not use the token map. |
| Chip | `deepwidgets-window-bar.ts`, `openChip()` and `CHIP_PAGE` | A `BrowserWindow` with `transparent: true`, `hasShadow: false`, and `frame: false`. Its sheet has the same fixed light values as the pill. |
| Agent page and shared shell | `deepwidgets/shell/page.css`, `deepwidgets/shell/src/styles.css` | Tailwind on the token map of `body`, which points at the DSH aliases `--dsw-alias-*`. The page sets no dark theme. |
| DSH window and welcome window | `apps/desktop/src/main.ts`, `welcome-window.ts` | `vibrancy: 'sidebar'` with `visualEffectState: 'active'` and `backgroundColor: '#00000000'` on macOS. The welcome window has `vibrancy: 'menu'`, and `backgroundMaterial: 'acrylic'` on Windows. This spec does not change these windows. |

Thus no berberine surface has a material today, and no berberine sheet sets `backdrop-filter` (verified by `grep`).

## The window material `design.material`

CSS `backdrop-filter` blurs only what the page paints. It cannot blur the desktop or another app behind a window. For that, a window needs its material. Inside the window, the material takes the place of the photo of the HealForm rules.

| Surface | macOS | Windows 11 22H2 and later | Other systems |
|---|---|---|---|
| Widget window | `vibrancy` with `visualEffectState: 'active'` and `backgroundColor: '#00000000'` | `backgroundMaterial: 'acrylic'` | No material. The page paints the opaque fill of `design.fallbacks`. |
| Menu bar panel | The same as a widget window | The same as a widget window | The same as a widget window |
| Pill and menu | No material | No material | No material |
| Chip | No material until `design.open.chip_material` closes | No material | No material |

- Electron 44.7.0 types `vibrancy`, `visualEffectState`, `backgroundMaterial`, `setVibrancy(type, { animationDuration })`, and `setBackgroundMaterial()` (verified by a read of its `electron.d.ts`). Its notes say that `backgroundMaterial` works only on Windows 11 22H2 and later.

- The kind of `vibrancy` for each surface is the open point `design.open.material_kind`.

- A `WebContentsView` has no `setVibrancy` in the types (verified by a read). The pill is a separate view, so its CSS `backdrop-filter` cannot see the page under it (inferred). Thus the pill gets a solid soft surface with no blur.

- A material fills the whole window rectangle. Electron gives no mask for its shape (inferred). The chip is a rounded pill, so a material can show square corners around it.

- Electron main tells the page which material it has. The page core sets `data-brne-material` on `html` to `vibrancy`, `acrylic`, or `none`. The sheet uses it to choose between the glass fill and the opaque fill.

- `main.ts` has a fix for `electron/electron#25368`. After a window comes back from the Dock, macOS attaches the material late (verified by a read of the comment). For a short time, the desktop shows through. Minimise and Open of a widget window can meet the same gap (inferred). The unit `design.material` tests it.

## The blur stack `design.blur`

- Each stack has one blur. In a window with a material, the material is that blur. No page element sets `backdrop-filter` over the material.

- Over a material, the page pixels are transparent. A CSS blur there sees nothing. The DSH `MenuSurface` found the same result, and it puts an opaque backing under a blurred menu on macOS (verified by a read of `packages/client/ui-primitives/src/MenuSurface.module.css`).

- A popup over page content can set `backdrop-filter`. Examples are the list of a Select, a Dialog, and a Popover. The popup puts the blur on a child layer behind its content, as `MenuSurface` does. Thus the popup itself is not a backdrop root for its own children.

- The controls on a glass surface never set `backdrop-filter`. They get their depth from tint and the soft depth pair (`design.depth`).

- No ancestor of a glass element has `opacity` below 1, `filter`, `mask`, `clip-path`, or `mix-blend-mode`. Each of these makes a backdrop root, and the blur goes flat.

- A Card in a widget window is not a second glass layer. It is a plate with tint and soft depth, and no blur.

## Glass densities `design.density`

The values are those of HealForm. The fill uses the mist of `design.colours`. The unit `design.measure` measures each value again on berberine surfaces. A value that fails changes, and the spec records the new value.

| | Frosted (default) | Clear |
|---|---|---|
| Use | Each surface with inputs, hints, or small text. This is each widget window and the panel. | Only large type, such as one big number of a widget |
| Fill | Diagonal, 0.78 at the top left to 0.64 at the bottom right | Vertical, 0.20 at the top, 0.30 at 40 %, and 0.54 at the bottom |
| CSS blur, where `design.blur` allows it | `blur(22px) saturate(120%)`, and 14 px under 640 px of width | `blur(30px) saturate(150%) brightness(1.14)`, and 24 px under 640 px of width |
| Muted text | One step darker than on a solid surface | Two steps darker than on a solid surface |

- Each widget window of default size and the panel are under 640 px wide. Thus a popup in them uses the small radius.

- The page sets the darker text values as custom properties on the glass element. Each muted role inside it then gets them, for example `--muted-foreground: var(--brne-text-muted-on-glass)`.

- Clear glass holds only large text, which is 24 px and up, or 18.66 px bold and up. A part does not use clear glass for a hint, a label, or a placeholder.

## Soft depth `design.depth`

The light comes from the top left. The soft depth pair needs a light field, so a control sits on a glass fill or a plate. It never sits directly on the material.

| Part | Look |
|---|---|
| Button | Raised. The one primary action of a view is the accent: raised, with the accent fill and light text. |
| Select trigger, Combobox trigger | Raised |
| Input, Combobox text field | A well with its line. The placeholder is text, and it needs 4.5:1. |
| Checkbox, Switch | A well with its line. The knob of the Switch is raised, with a 1 px dark ring. On, the track takes the accent fill. |
| Slider | A well track with its line, an accent fill, and a raised thumb |
| Tabs | A segmented control. The list is a well with its line, and the chosen tab is raised. |
| Progress | A well track with its line, and an accent data fill |
| Card | A plate (`design.blur`) |
| Dialog, Popover, Select list | Frosted glass on a child layer (`design.blur`). The items inside are flat until hover, and the chosen item is pressed. |
| Alert, Badge, Table, Separator | Tint only. They get no soft depth. |
| Collapsible trigger | Raised |

- A pressed control has both shadows inside, and it moves down 1 px. A raised control and a pressed control use the same tokens.

- Each control has a 2 px solid accent outline for focus, with an offset of 3 px. The shadows are not a focus mark.

- Over glass, the dark shadow is warmer and darker than over a solid fill. HealForm used `rgb(92 72 48 / .2)` over glass and `rgb(196 180 158 / .32)` over solid mist. `design.colours` gives the berberine values.

## Text and well contrast `design.contrast`

- Each text run passes 4.5:1 on its rendered pixels. Large text passes 3:1. The worst pixel under the run counts, not the average.

- A placeholder is a text run.

- The line of each well passes 3:1 against the glass next to it and against the fill of the well. This is WCAG 1.4.11. Plain neumorphism fails it, and HealForm measured 1.15:1 for a well with no line.

- The muted colour that passes on a solid fill fails on glass. Thus `design.density` gives a darker muted value for glass.

- The accent fill passes 4.5:1 with its text.

## Fallbacks `design.fallbacks`

| Condition | What happens |
|---|---|
| No material (`data-brne-material="none"`) | The glass fill becomes 0.95 opaque mist. |
| No `backdrop-filter` support | A popup glass becomes 0.9 opaque mist. |
| `prefers-reduced-transparency: reduce` | No blur, 0.95 opaque mist, and no grain |
| `prefers-contrast: more` | 0.9 opaque mist, and a solid 1 px outline on each glass surface and each raised control |
| `forced-colors: active` | The glass becomes `Canvas` with no blur. The rim and the grain go. Each surface and control gets a 1 px `CanvasText` border. Each data fill gets `Highlight` with `forced-color-adjust: none`. |
| `prefers-reduced-motion: reduce` | No transitions and no hover lift |

- The data fills are the bars and lines of a chart, the Progress fill, and the Slider fill. The track of a Switch that is on is a data fill too. Forced colours remove background images. Without the repaint, these fills show nothing.

- Each variant rule inside a `@utility` class uses `:where()`, so it keeps the base specificity. The fallback block comes after each variant.

- The fallbacks go in the layer `brne-core` with `!important`. That layer comes first, so its `!important` declarations win over the parts and over agent styles (`page.css`). Each fallback sits in the `@utility` class of its look, so it applies only to elements that carry that class.

- macOS sets `prefers-reduced-transparency` from "Reduce transparency", and `prefers-contrast` from "Increase contrast" (inferred). macOS has no forced colours. Windows has them in its contrast themes (inferred).

## Motion `design.motion`

- A fade or a move goes on the glass element itself, never on an ancestor. An ancestor with `opacity` below 1 is a backdrop root, so the blur goes flat during the fade.

- A popup animates its children, not its container, as `MenuSurface` does (verified by a read).

- Only `transform` and `opacity` animate. The blur radius, `top`, and `height` never animate.

- A glass panel that fades out stays in the keyboard order. It hides with `opacity`, and `:focus-within` shows it again.

## Measure on pixels `design.measure`

Static checkers, such as axe, compare text with the declared background colour. They cannot see through `backdrop-filter` or a material. Thus the checks of this spec measure rendered pixels. The method comes from HealForm:

1. Record the computed colour and the `Range` box of each visible text run. Skip a run that another element covers, and a run in a closed `<details>`.

2. Put `*{color:transparent!important}` on the page, and capture the page.

3. Compare the text colour with each second pixel under the box of the run. Keep the worst ratio.

4. Pass at 4.5:1, or at 3:1 for large text.

For each well, the check compares the pixels of the line with the pixels of the glass next to it and of the well.

- The check captures with `webContents.capturePage()` and reads the pixels with `toBitmap()`. This capture holds only the page, not the material (inferred). Also, this Mac gives a script no screen capture (verified by a read of a comment in `tools/smoke-desktop.mjs`).

- Thus the check paints the backdrop set behind the page in place of the material. The backdrop set holds black, white, and a busy photo (`design.settled`).

- The check measures each surface at its own size. A widget window is 320 by 300, and the panel is 420 by 600. The pill, the menu, and the chip have their fixed sizes. It measures each state where the operator can stop, not a frame of an animation.

- The check computes the WCAG 2 luminance ratio itself. It is a short formula, and the check needs no package for it.

## Tokens and owners `design.tokens`

- The operator decided on 2026-12-02 that each part keeps its look in its own file, as Tailwind classes (`ui_sdk.theme`). The parts share the glass through the Tailwind theme, not through a separate style sheet.

- A new file `deepwidgets/shell/src/glass.css` holds only Tailwind definitions: `@theme` tokens, `@custom-variant` variants, and `@utility` classes. `page.css` and `src/styles.css` import it. Thus an agent page and the shared shell get the same classes from one file.

- The theme gets these token groups:

  - `--brne-glass-*` for the fill, the blur, the rim, and the radius

  - `--brne-clear-*` for clear glass

  - `--brne-soft-*` for the soft depth pair, the well, and the accent

  - `--brne-text-muted-on-glass`, `--brne-text-muted-on-clear`, and `--brne-line-on-glass`

- `glass.css` adds the variant `reduced-transparency:` with `@custom-variant`, as `page.css` adds `dark:` today. Tailwind 4.3.3 already has `contrast-more:` and `forced-colors:` (verified by a read of `deepwidgets/shell/package.json` and `page.css`).

- `glass.css` defines one `@utility` class for each look. The surfaces are `brne-glass`, `brne-clear`, and `brne-plate`. The depths are `brne-raised`, `brne-accent`, `brne-pressed`, and `brne-well`. Each class holds its multi-layer shadow, its rim, and its fallbacks in one place. A part writes the class in its own file, for example `className="brne-glass p-3"`.

- A `@utility` body can hold nested media queries (inferred from the Tailwind 4 docs, not run). The unit `design.tokens` proves it. Its check builds the shell and reads the output CSS for each fallback of each class.

- `page.css` does not import the DSH sheet `gradient-shadow-text.css` today (verified by a read). Thus a widget page has no DSH elevation tokens and no menu blur token. `glass.css` defines its own tokens and does not need that sheet.

The units of `ui_sdk` own the behaviour of each part. The units of this spec own the look. They do not change the same thing at the same time:

| Work | Owner |
|---|---|
| The move of the parts onto UI SDK, with no change of the look | `ui_sdk.existing` |
| The controls of the main panel through parts, with no change of the look | `ui_sdk.main_panel` |
| The tokens, the variants, and the classes of `glass.css` | `design.tokens` |
| The look of each part | `design.parts`, after `ui_sdk.existing` and `ui_sdk.controls` |
| The look of the main panel | `design.panel`, after `ui_sdk.main_panel` |
| The pill, the menu, and the chip | `design.chrome` |
| The colour values | `design.colours` |

## What agents get `design.agents`

- The guide of `widget_guide` and the library guide of `library_template` advise an agent to build each part of its page from the parts library. The parts carry the look, so a page gets it with no work. The three reasons of `ui_sdk.decisions` apply.

- The library guide gives four rules in short form:

  - one blur per stack

  - a line on each well

  - no fade on an ancestor of glass

  - clear glass for large type only

- The page template uses a glass surface with parts on it.

- No page gate checks the design. An agent can write its own look, and it can set its own `backdrop-filter`. The fallbacks of `brne-core` still apply to each part on its page.

## Colours `design.colours`

This spec chooses no colour value. This part gives the method to choose them.

The roles that need a value are these:

- the mist, the ink, the muted text on glass, and the muted text on clear glass

- the accent fill, its text, and the accent text on clear glass

- the light and the dark of the soft depth pair, and the line of a well

- the focus outline

- the five chart colours and the colours of error, warning, and success

The name gives three key colours: the yellow of the dye, the yellow-green of the UV glow, and the red of the berries. A bright yellow is light, so yellow text on a light mist fails 4.5:1 (inferred). Thus yellow fits a fill, a glow, or a data fill better than text.

The method has these steps:

1. Write three candidate sets. Each set is a config of `@adobe/leonardo-contrast-colors` with the key colours and a target ratio for each role. Leonardo makes a colour for each role at its target ratio against the mist.

2. Refuse a target ratio below the rule of `design.contrast`.

3. Render each set on each surface over the backdrop set, and run the check of `design.measure`. Drop each set that fails.

4. Show the sets that pass side by side to the operator, with their screenshots and their worst ratios.

5. The operator chooses a set. The decision trail records it, and the unit `design.colours` writes its values.

Until then, the colour roles keep their DSH alias values of today, and the mist and the shadows use neutral greys. The checks run on these values too.

## Research `design.research`

The notes are in the scratch folder of the spec author. These are the results:

- HealForm chose CSS only. `liquid-glass-react` refracts only in Chromium, and it centres itself with a transform. `@samasante/liquid-glass` refracts only content that it owns, not a live backdrop.

- DSH `MenuSurface` already follows `design.blur` and `design.motion` for menus. The DSH spec `elevation-styles.client.spec.ts` checks CSS rules for a menu fill with no blur. The checks of `design.tokens` reuse these patterns.

- `@adobe/leonardo-contrast-colors` 1.1.0 (Apache-2.0, updated 2026-10-01) makes colours at a target ratio. `colorjs.io` 0.7.1 (MIT) measures WCAG 2 and APCA ratios. The palette script uses both (verified by `npm view`).

- No maintained tool measures contrast through `backdrop-filter` or a material. Thus the pixel check of `design.measure` is new code.

## Open points `design.open`

- `design.open.colours`: the colour values. Another agent of the operator owns them. `design.colours` gives the method.

- `design.open.material_kind`: the kind of `vibrancy` for a widget window and for the panel, such as `popover`, `menu`, `hud`, or `under-window`. The unit `design.material` shows each kind to the operator in screenshots.

- `design.open.chip_material`: the chip gets a material, or it keeps a solid soft surface as the pill does. The operator decides by eye after a few tries (2026-12-03).

## Settled details `design.settled`

The master session settled these details on 2026-12-03, because the operator did not want to decide them:

- The backdrop set has black, white, and the busy photo. No capture of the material by hand is needed.

- The corner radius of a window with a material matches the radius of a macOS window. The operator judges it in the screenshots of `design.material`.

## Later `design.later`

- A dark mode for the window material. The spec `skins` gives the dark skin of the parts and the surfaces. The HealForm values are for a light surface.

- Windows and Linux. No test on this Mac covers them.

- Refraction, as in `liquid-glass-react`

- A light sheen that follows the pointer

- A contrast report for an agent page in the install answer

- The new look for the DSH window and the welcome window

- A fade of the material with `setVibrancy(type, { animationDuration })`
