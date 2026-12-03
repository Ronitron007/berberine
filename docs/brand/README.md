# Berberine Brand Guidelines

## Name

**Berberine** (pronounced "BER-ber-een") is a natural compound known for its functional medicinal properties. The name reflects the app's ethos: a **functional small dose** — dark, bitter, and nothing cutesy.

## Ethos

The Berberine design system embodies:
- **Functional**: Purpose-driven, no decoration for decoration's sake
- **Small dose**: Minimal, precise, effective
- **Darker, bitter**: Severe aesthetic, not playful or rounded
- **Nothing cutesy**: No emoji, no rounded shapes, no whimsy

This is a tool for professionals, not a toy.

## Logos

Berberine has two logo marks:

### Dose (Primary)
The **scored tablet mark** is the lead logo. It represents a pharmaceutical dose — a pill with a score line for splitting. The mark uses Hive yellow (#FFC41F) on dark backgrounds or with a border on light backgrounds.

Files:
- `logos/logo-dose-scored.svg` — Lead version (scored pill)
- `logos/logo-dose-capsule.svg` — Capsule alternative
- `logos/logo-dose-hex.svg` — Hexagonal variant

Rendered versions in `mocks/`:
- `logo-dose-scored.png`
- `logo-dose-capsule.png`
- `logo-dose-hex.png`
- `logos-dose.png` (comparison sheet)

### Tiles (Secondary)
The **four-tile mark** shows a grid pattern with one yellow tile highlighted. It represents a modular system — widgets that can be arranged and activated.

Files:
- `logos/logo-tiles-dose.svg` — Lead version (single yellow in top-right)
- `logos/logo-tiles-raceme.svg` — Raceme pattern variant
- `logos/logo-tiles-tight.svg` — Tight spacing variant

Rendered versions in `mocks/`:
- `logo-tiles-dose.png`
- `logo-tiles-raceme.png`
- `logo-tiles-tight.png`
- `logos-tiles.png` (comparison sheet)

## Wordmark

The wordmark uses **Bricolage Grotesque** (OFL licensed), a geometric grotesque with variable weight. The font files are in `deepwidgets/shell/src/fonts/`.

Characteristics:
- Variable weight (400–800)
- Optical size axis for precise tuning
- Functional, not decorative
- Works well at small sizes

## Color Palette

Berberine uses a limited palette derived from natural tones:

### Core Colors

- **Hive #FFC41F**: Lead yellow, the accent color
  - **FILL ONLY** — never use yellow text on light backgrounds
  - Use with Ink (#0A0A0B) text for buttons and highlights
  - Requires border (Root or Bark) on light backgrounds for visibility

- **Root #C99A0E**: Mid-tone yellow
  - Derived from Hive
  - Used for borders, focus rings, and secondary accents
  - Warmer tone that harmonizes with Hive

- **Bark #8A6608**: Dark accent yellow
  - Derived from Hive
  - Used for button borders and darker accents
  - Deepest tone in the yellow scale

- **Ink #0A0A0B**: Near-black charcoal
  - Primary text color on light backgrounds
  - Base color for dark theme (Charcoal)
  - Text on yellow buttons and highlights

- **Flashbang #F3F0E6**: Warm off-white
  - Base color for light theme
  - Warm, not pure white
  - Softer on the eyes than stark white

- **Berry #8E1D1D**: Danger red
  - Used for warnings, errors, and destructive actions
  - Fill variant #A33A32 for dark theme

### Retired Colors

- **Lit #E1D861**: Retired from active use (was an intermediate yellow tone)
  - Defined in early palette iterations
  - No longer mapped to any component or token
  - Kept in documentation for historical reference

### Design Rules

1. **No gradients**: All fills are solid colors
2. **Yellow is fill only**: Never use yellow text on Flashbang or other light backgrounds (fails WCAG contrast)
3. **Glass depth tokens**: Use soft shadows, well lines, and raised/pressed states from [glass tokens spec #230](https://github.com/Ronitron007/deepWidgets/pull/230)
4. **Functional aesthetic**: Severe, not playful; no rounded shapes beyond necessary radii

## Contrast Ratios

See the [PR #244 description](https://github.com/Ronitron007/deepWidgets/pull/244) for full contrast calculations. Key takeaways:

- Hive on Ink: ~14.6:1 ✅ (excellent)
- Root on Ink: ~8.2:1 ✅ (focus rings pass WCAG AA)
- Ink on Hive: ~14.6:1 ✅ (button text passes)
- Hive on Flashbang: ~1.2:1 ⚠️ (yellow text prohibited on light)

Full contrast data in `mocks/contrast.json`.

## Mocks & References

### Storybook Mock
`mocks/storybook.html` — Interactive component gallery showing all UI parts in both themes

### Component Screenshots
- `mocks/story-dark.png` / `mocks/story-light.png` — Storybook in both themes
- `mocks/settings-dark.png` / `mocks/settings-light.png` / `mocks/settings-both.png` — Settings pane mockups

### Palette Swatches
- `mocks/palette.png` — Light theme palette
- `mocks/palette-dark.png` — Dark theme palette

### Build Scripts
- `mocks/build_mocks.py` — Generates component screenshots
- `mocks/logos.py` — Generates logo variations

### Design Inspiration

The `inspiration/` folder contains reference-only screenshots from other sites that informed the Berberine aesthetic. These are **reference screenshots only** and not redistributable assets:

- `r0.png`, `r1.png`, `r2.png` — Design revision screenshots
- `s-bartender.png`, `s-gumroad.png`, `s-linear.png`, `s-perch.png`, `s-playdate2.png` — Third-party design references

**Note**: Screenshots in `inspiration/` are for internal reference only and may contain copyrighted material from other websites. Do not redistribute them outside the team.

## Related Documentation

- [Berberine Rebrand PR #244](https://github.com/Ronitron007/deepWidgets/pull/244) — Implementation of the design system
- [Distribution Plan](../distribution/plan.md) — Release strategy and packaging
- [Release Pipeline PR #247](https://github.com/Ronitron007/deepWidgets/pull/247) — Build and distribution infrastructure (draft)

## Implementation

The Berberine design tokens are implemented in:
- `deepwidgets/shell/src/berberine-tokens.css` — CSS custom properties
- `deepwidgets/shell/src/ui/*.tsx` — React components styled with tokens
- All UI SDK components updated to match Berberine aesthetic

For component usage and patterns, see the storybook mock and the shell source code.
