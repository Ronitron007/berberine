# Berberine: look and feel review

Reviewed December 14, 2026, against the repo at commit b2921fbc (Dec 14 merge).

Note: this review does not cover whether widgets use widget-kit components. That finding came from the Dec 14 design system plan, not from this review.

## In one paragraph

The parts of Berberine that people see first, the widget windows, were never given a finished surface. Each widget is an opaque white window, with an always-on white 28px header, holding a beige card with 12px rounded corners. That creates a seam, white corners and three different off-whites side by side, and none of it changes when macOS is in Dark Mode. Fixing that one surface is the change that most improves the first impression. After that, the biggest daily win is giving widgets a large hero number and trend pieces, so a glance is enough. The rest is lighter lines, better loading and error states, chart colours that read on white, a little purposeful motion, and one brand decision that only Rohan can make.

## What was and wasn't checked

- Read the UI code: tokens, page and shell CSS, the soft-depth utilities, the main panel, the widget catalog, charts, widget-kit states, the widget window and header code, the menu-bar panel, the dock and the first-run setup.
- Looked at the repo's mocks (docs/brand/mocks/story-dark.png) and the macOS app icon.
- Did not run the app or take screenshots (Linux environment, headless render blocked). Everything below comes from the code, so visual impressions such as the size of the seam are inferred from values, not seen.
- Quickest way to check: three screenshots from a release build (a widget in light mode, the same widget with macOS in Dark, and the menu-bar panel).

## Ranked fixes

Ranked by effect on first impression, then on daily glanceability. "Judgement" marks taste calls that no source settles.

### 1. Give every widget one surface, in light and dark

Now:
- `apps/desktop/src/berberine-windows.ts` creates each widget as a frameless BrowserWindow with no backgroundColor, transparent or vibrancy option, so it is Electron's default white (#FFF). The page view also gets `page.setBackgroundColor('#FFFFFF')`.
- `apps/desktop/src/berberine-window-bar.ts` draws the 28px header (BAR_PAGE) with hard-coded light colours: `--surface rgb(255,255,255)` and `--secondary rgb(97,102,107)`. Always visible.
- The widget page body uses `.brne-surface` (`berberine/shell/page.css` and `styles.css`): background `var(--card)`, #EDE8DC in the cream skin, 12px radius, 12px padding, on top of that white window.
- Result: white header above a beige card, white wedges behind the card's rounded corners, plus the dock (#FBFAF7 in `dock/dock.css`) and panel cream (#F3F0E6). Four near-whites in one glance.
- Dark mode is unreachable. `berberine-tokens.css` has a charcoal skin under `body[data-ds-dark-theme]`, but nothing sets that attribute; no `prefers-color-scheme` rule and no `nativeTheme` listener anywhere. In Dark Mode every widget is a bright cream rectangle.
- The repo's plans already say what to do: `docs/specs/skins.md` (Dec 12) replaces cream with a white light skin and adds a dark skin following the system; `docs/specs/design.md` (Dec 2) plans window vibrancy. Neither is built.

Change:
1. One surface token per skin. Light: #FFFFFF as skins.md decides. Dark: the charcoal plate from berberine-tokens.css. Use the same value for the window backgroundColor, `page.setBackgroundColor`, the header's `--surface` and `.brne-surface`'s background.
2. Drop the inner card shape: `.brne-surface` border-radius 0, let macOS round the window. Keep 12px padding. The same block exists with `!important` in `berberine/mcp/widget/template/page/styles.css` and `seed/canvas/page/styles.css` (brne-core), and the installer compares against the template, so change all three together.
3. Make dark follow the system: apply the charcoal skin under `@media (prefers-color-scheme: dark)` as well as the data attribute. In the main process, listen to `nativeTheme` `updated` and call `setBackgroundColor` on every widget window and page view, so there is no white flash.
4. Move the header's colours onto tokens with a dark variant, remove any line between header and page, title at 11-12px in the secondary colour.
5. Judgement: header controls at opacity 0 at rest, fading in over ~150ms on pointer enter; always visible while a menu is open or the window is locked or pinned. Keep the 28px drag area.
6. Material (vibrancy) is a later experiment. Judgement: ship solid surfaces now, then try `'popover'` on the menu-bar panel first.
7. skins.md plans a System/Light/Dark setting. Apple recommends against an app-only appearance setting. Default to System; an override can stay, tucked away.

Files: `apps/desktop/src/berberine-windows.ts`, `berberine-window-bar.ts`, `berberine-menu-bar.ts`, `berberine/shell/src/berberine-tokens.css`, `berberine/shell/page.css`, `berberine/shell/src/styles.css`, `berberine/shell/src/dock/dock.css`, and the two brne-core page styles.

### 2. Add glanceable pieces to the widget catalog

Now: the largest number any widget can show is Stat's value, text-2xl (24px), in `berberine/shell/src/library.tsx`. No hero number, trend, sparkline, ring or status tone. The repo's own mock (story-dark.png) already shows a large "48 s" hero value, so the mocks are ahead of the code.

Add to library.tsx (and to wherever the catalog is described to agents):
- Hero: one value at 40-56px, semibold, tabular-nums, tracking ~-0.02em, optional unit at half size in secondary colour, caption under it.
- Delta: change with sign, arrow and tone. Never colour alone.
- Sparkline: no axes or grid, 1.5px line, dot on the last point.
- Ring or gauge: progress toward a target.
- Countdown or relative time ("in 12 min"); avoid "last updated" wording.
- Tone tokens: positive, negative, warning, neutral, each with light and dark values.
- Icon: a Lucide icon at text size, for row leads.

Judgement: tell the agent to lead every widget with one hero value or one chart, and at most three other facts.

### 3. Swap heavy outlines for hairlines

Now: `--border` and `--input` map to #7A766C (border-l2), a mid grey, so every Card, Input, Table and Separator draws a heavy line. The main panel (`main-widget/main.css`) already overrides these to ~10% of foreground.

Change in styles.css and page.css: `--border` ~10% foreground, `--input` ~14%, using `color-mix` so it works in both skins. Inside a widget, drop borders from nested cards and use spacing. Same files as fix 1; do them together.

### 4. Tighten type and spacing

Now: body 13px on 18px line height, system font (matches macOS Body 13pt). Headings use Bricolage. No named small scale, so sizes drift.

Change:
- Scale on macOS sizes: 10/13 caption, 11/14 label, 13/16 body, 15/20 title, 22/26 large title, 40+ hero. Nothing under 10pt.
- Apple's tracking: slightly negative from 13pt up (~-0.08pt at 13, -0.3pt at 16), more on hero sizes.
- No light weights for small text.
- Judgement: Bricolage for hero numbers and widget titles only, SF for everything else.
- Keep 12px widget padding; make inner radii concentric with the window corner.

### 5. Better loading, empty and error states

Now (`berberine/widget-kit/src/index.tsx`): loading is two generic skeleton bars; an error replaces the widget with "Could not load data" and a tiny underlined Retry link.

Change:
- Skeletons shaped like the final layout (hero block, two short lines), so nothing jumps.
- On a failed refresh, keep the last good data and show a small stale marker; replace with an error only when there has never been data.
- Errors: icon, short plain cause, a real Retry button.
- Empty: the catalog's Empty component with icon, one line, one action.

### 6. Make chart colours readable on white

Now (`charts-impl.tsx`): series chart-1 to chart-5; chart-1 is Hive yellow (#FFC41F), ~1.6:1 on white, below the 3:1 needed for chart marks. Grids on, animation off.

Change: on the light skin lead series with Ink and Bark; use Hive as a fill for one highlighted series with a darker stroke (brand README already says Hive is fill-only). Keep Hive as a line colour on dark. Drop gridlines in small widgets or make them hairlines. Judgement: one 200-300ms draw-in on first render, none on updates.

### 7. Add a little purposeful motion

Now: almost none (120ms chevrons, dock jiggle, 240ms setup fades).

Change (judgement on timings): widget show/hide as a 160-200ms fade with slight scale from 0.98; value changes as a 200ms crossfade or digit roll; hover ~120ms. All off under `prefers-reduced-motion`. Nothing that runs on every refresh.

### 8. Bring the dock, panel and menus onto the same tokens

- `dock/dock.css` hard-codes #FBFAF7 and other colours; route them through tokens.
- Menu-bar panel (`berberine-menu-bar.ts`, 420x600) has no material. Judgement: try vibrancy `'popover'` here first.
- The header's ellipsis menu is custom HTML (184px wide, 26px items). Judgement: native Electron `Menu.popup` gets macOS look, dark mode and keyboard handling for free.

### 9. Decide what "delightful" means for the brand (Rohan's call)

`docs/brand/README.md` says "functional small dose, dark, bitter, nothing cutesy", "no gradients", minimal rounding. The first-run setup uses a radial yellow and red gradient. These conflict. Judgement: get delight from craft (one clean surface, big confident numbers, precise motion, dark mode that works) rather than decoration. Then either allow the setup gradient as the named exception in the brand README, or remove it.

## Suggested order

1. Fixes 1 and 3 together (same files, biggest visible change).
2. Fix 2, then update what agents are told about the catalog.
3. Fixes 5 and 6.
4. Fixes 7 and 8.
5. Fix 9 once Rohan decides; it only touches the brand README and the setup screen.

Record the demo after steps 1 and 2.

## Sources

- Apple HIG, Widgets: https://developer.apple.com/design/human-interface-guidelines/widgets
- Apple HIG, Materials: https://developer.apple.com/design/human-interface-guidelines/materials
- Apple HIG, Dark Mode: https://developer.apple.com/design/human-interface-guidelines/dark-mode
- Apple HIG, Motion: https://developer.apple.com/design/human-interface-guidelines/motion
- Apple HIG, Typography: https://developer.apple.com/design/human-interface-guidelines/typography
- Apple WWDC20, Design great widgets: https://developer.apple.com/videos/play/wwdc2020/10103/
- Electron BaseWindowOptions: https://www.electronjs.org/docs/latest/api/structures/base-window-options
- Raycast, A fresh look and feel: https://www.raycast.com/blog/a-fresh-look-and-feel
- Übersicht: https://github.com/felixhageloh/uebersicht

In the repo: docs/specs/design.md, docs/specs/skins.md, docs/brand/README.md, docs/brand/mocks/story-dark.png, and the code files named in each fix.
