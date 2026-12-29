# How to enforce design rules on parts and pages `enforce`

This report answers one question. How can berberine check Material 3 and the Apple guide (HIG) on its parts and on the pages that agents write?

The research ran on 2026-12-30. "Ran" means that I ran it. "Read" means that I read the primary source. "Inferred" means that I concluded it.

## The answer `enforce.answer`

Measure the drawn page with one small script of our own. Use the same script for the parts in Storybook and for agent pages at install. Put a ready-made class linter in front of it, and axe beside it.

- **The script works and is cheap.** It took 1.5 ms per page (median) on 309 stories at two widths. It found 395 of 425 faults that I planted. axe found 1 of the same 425 (ran).

- **It found a real fault in a shipped part.** The title of `Card` touches its frame. `CardHeader` has no side padding, and `CardContent` and `CardFooter` have 24 px (ran, and read in `berberine/shell/src/ui/card.tsx`).

- **Most rules are quiet. Four are not.** The 19 quiet rules raised 29 story flags on the parts. 23 of them are true by the rule text, and 6 are false. The four noisy rules raised 31 flags, and I found no real fault among them (ran, and I alone judged them).

- **No tool that I found checks layout well enough alone.** axe checks accessibility. Class linters do not see the drawn result. Vision models flag too many clean pages.

- **Agent pages can get hints only.** `design.agents` in `docs/specs/design.md` says that design is advice, and that no page gate warns about it. Even hints in the install answer need a change of that decision by the owner.

## The angles side by side `enforce.angles`

| Angle | What it can decide | False alarms | Effort | Tool and version | Verdict |
|---|---|---|---|---|---|
| Wrong thing cannot be written | Colors, radii, and type sizes outside the theme | None, but the class fails with no message | Small | Tailwind 4 `@theme` reset | Yes, together with the linter |
| Lint of class names | Raw colors, fixed values, restyled parts | Low with 3 rules, high with all 6 | Small | `@shadcn/lint` 0.2.5, MIT, 2026-11-02 | Yes, for both |
| Lint of CSS | Fixed values, and a token on the wrong property | High for fixed values, low for wrong property | Small | `@earendil-works/stylelint-plugin-design-tokens` 0.1.2, MIT, 2026-12-10 | Take one idea, see `enforce.elanor` |
| Accessibility scan | Names, roles, text contrast | Low | Small | `axe-core` 4.14.1, MPL-2.0, 2026-12-17 | Yes, for parts first |
| Geometry of the drawn page | Cut, overlap, target size, gutters, frames | Low for 19 rules, high for 4 | Medium | Own script, 138 lines | Yes, the main check |
| Contract for each part | The widths and texts that a part supports | None (inferred) | Medium | Tags in the JSDoc of the part | Yes, for parts, second step |
| Model as judge | Taste, hierarchy, tone | High | Medium, and a cost per page | None is reliable enough | Never pass or fail with it |
| Rule at the right moment | Nothing. It prevents the fault | None | Small | `widget_guide`, `askFirst`, the install answer | Yes, for agent pages |
| Test of the rules by planted faults | If a rule still works | None | Small | Own script | Yes, for the rules themselves |

## Recommended stack for the parts `enforce.parts`

A failure here can be hard, because we own the code.

- **`parts.probe`**: add the geometry script to `berberine/storybook/check.mjs`. That check already opens each story in both skins at 320 px. Add the width 672, because long lines showed only there.

- **`parts.baseline`**: record today's findings in a file, and fail only on new ones. `tools/slop-check.mjs` already uses this pattern.

- **`parts.axe`**: run axe in the same page. It took 47 ms per story. It reported 28 of 323 stories: 16 for a scroll area with no focus, 6 for tab roles, and 6 for contrast. The contrast cases that I opened are parts that are off, and WCAG excuses that case.

- **`parts.lint`**: run `@shadcn/lint` with `no-raw-colors` and `no-arbitrary-values`. It found 69 fixed values in the parts.

- **`parts.small_text`**: add a theme token for 11 px text first. The class `text-[11px]` causes about half of the 69 findings, so the theme lacks a value that the parts need.

- **`parts.contract`**: move limits that are prose today into a tag. The JSDoc of `ListRow` says that a `Badge` with many words is cut off. The probe found exactly that cut. A tag makes the limit known to the check and to the guide for agents.

## Recommended stack for agent pages `enforce.pages`

Nothing here refuses a page. Each result is a hint in the style of `kitHints`: grouped, with a switch, and apart from the warnings.

- **`pages.theme`**: remove the default colors and radii of Tailwind from `page.css`. With the reset, `bg-pink-500` makes no CSS. The sources of our shell lose one class out of 539, `rounded` (ran).

- **`pages.lint`**: run `@shadcn/lint` in the gate `page-types`. That gate already starts oxlint 1.81.0, and the plugin works on that version (ran). Use `no-raw-colors`, `no-arbitrary-values`, and `no-restyle`. The linter gives the message that the theme reset cannot give.

- **`pages.probe`**: call the geometry script in `probeScript` of `apps/desktop/src/berberine-render-check.ts`. The window is open already, so the added time is a few milliseconds (inferred from 3 to 8 ms on built pages).

- **`pages.few_hints`**: return at most three hints, each with the element, the number, and the correction. Start with the rules that gave no false alarm on the parts.

- **`pages.guide`**: return the rules of a part together with that part in the brief of `askFirst`. The data already comes from JSDoc through `dist/parts.json`.

## Layout rules that a script can decide `enforce.rules`

The ids in the source column are records of `berberine/guidelines/data/guidelines.jsonl`. "None" means that I found no record, and the rule is common practice.

"Noise" gives the stories that the rule flagged out of 309, and my judgment.

| Rule | Threshold | Source | How to measure in the DOM | Noise and false alarms |
|---|---|---|---|---|
| `overflow_x` | 0 px | None | `scrollWidth` of the document minus `innerWidth` | 0 |
| `scroll_x` | 1 px in the main area | None | `scrollWidth` minus `clientWidth` on a scroller wider than 80% of the window | 2, both by design (picture at real size, open side) |
| `text_cut` | 1.5 px | `m3.top-bar-title-complete` | `Range` boxes of the text against each ancestor that hides | 1, true |
| `cut_no_full_text` | any ellipsis with no `title` or label | `hig.field-overflow-choice` | As `text_cut`, with `text-overflow` or a line clamp | 2, true |
| `text_cut_y` | 10% to 85% of the line shows | `hig.layout-text-growth` | Middle 76% of the line box against the clip box | 0. A scroller is not a cut |
| `text_overlap` | 2 by 2 px | `both.separate-overlapping-layers` | Visible parts of two text lines in the same layer | 0 after the scroll fix |
| `target_small` | Under 20 px, or under 24 px with a near neighbor | `both.pointer-target-size` | Box of the control, its label, and its `::before` or `::after` area | 14, true by the number. The cause is 3 parts |
| `target_overlap` | 1 px | `both.space-between-targets` | Visible boxes of two controls. Skip a small one inside a big one | 1, false, during a drag |
| `control_cut` | 1.5 px | None | Control box against each ancestor that hides | 0 |
| `text_small` | Under 10 px | `both.base-text-size` | Computed `font-size` of each text | 0 |
| `line_long` | 80 characters | `both.limit-line-length` says 60 | Characters divided by the count of line boxes | 5, true, all at 672 px |
| `line_tight` | Under 1.2 for 2 lines or more | `hig.type-tight-leading-limit` | `line-height` divided by `font-size` | 0. Large titles can go lower |
| `space_step` | Steps of 2 px to 16, then steps of 4 | `m3.spacing-base-eight`, `m3.spacing-small-steps` | Computed padding and gap | 0 in the parts. Hand-written CSS uses 7 and 18 |
| `edge_gutter` | 8 px for text, 6 px for controls | `both.window-margin-sixteen` says 16 | First and last visible pixel of text against the window | 0. Full-width pictures are allowed |
| `frame_inset` | 5 px from text to the line of its frame | `m3.card-padding` | Left edge of text against the nearest framed ancestor | 4: `Card` true, 3 tab stories false |
| `frames_nested` | 3 frames deep | `both.no-nested-boxes` says 1 | Count ancestors with a border or a filled rounded box | 0 |
| `radius_nested` | Inner radius larger than outer, 8 px apart or less | `both.nested-corners-concentric` | Two `border-radius` values and the gap | 0 |
| `row_height` | 1 to 3 px of difference in one row | `both.emphasis-by-style-or-size` | Heights of sibling controls on one line | 0. A step of 4 px is a size, not a fault |
| `image_ratio` | 3% | None | Box ratio against `naturalWidth / naturalHeight`, with `object-fit: fill` | 0, but I planted no fault |
| `contrast` | 4.5 to 1, and 3 to 1 for large text | `both.text-contrast-minimum` | axe for flat fills. Screenshot pixels for glass, as `design.md` describes | Parts that are off need an exception |
| `one_primary` | 1 filled button | `both.one-prominent-button` | Buttons whose fill equals `--primary` | 8, all from demo stories. Pages only |
| `type_sizes` | 4 sizes | `hig.type-few-typefaces` is near | Count the computed sizes | 2, both by design. Hint only |
| `segments_many` | 5, or 7 in a wide window | `both.segments-at-most-five` | Count the radios in a group. Skip tabs | 4, all false (file tabs scroll) |
| `near_align` | 1 to 3 px between left edges | `both.align-to-scan` | Left edges of text and filled controls, one below the other | 17, no real fault. Do not ship yet |

## The rules to build first `enforce.first`

- `text_cut` and `cut_no_full_text`

- `text_overlap` and `target_overlap`

- `overflow_x` and `scroll_x`

- `target_small`

- `edge_gutter` and `frame_inset`

- `frames_nested`

- `space_step`

`scroll_x`, `target_overlap`, and `frame_inset` need three small exceptions first: a picture at real size, a drag, and file tabs.

These rules show faults that a person sees at once. Each one also gives a number, so an agent can correct the page without a guess.

## What I tried `enforce.spikes`

The code is in `/private/tmp/claude-501/s/469977659299/scratchpad/enforce/`. A cleanup of the Mac can delete that folder. The script is `render/rules.js`.

### Geometry on the stories `enforce.spikes.stories`

- The first version ran on 323 stories at 320 px. It raised about 270 findings, and most were false. The rules did not know about scrolled text, tooltips, or a small button in the corner of a picture.

- The later version ran on 309 stories at 320 and 672 px, which is 646 runs. It flagged 49 stories. One of them was my error, and the correction left 48. The time in the page was 1.5 ms (median), 6.9 ms (95%), and 91 ms (longest).

- A story takes about 220 ms to load. Thus the rules add less than 1% to the check. Other work kept the Mac busy, so all times are rough.

- Other sessions changed `preview.css` and `preview.tsx` of the Storybook during my runs. The counts can move by a few stories.

### Planted faults `enforce.spikes.planted`

I took 40 stories with no finding. I planted 16 kinds of layout fault, one at a time, where the story had a place for it.

| Kind of fault | Found / planted |
|---|---|
| Sideways overflow, small text, wrong spacing, two primary buttons | 160 / 160 |
| Too many sizes, tight lines | 22 / 22 |
| Three frames, wrong inner radius | 78 / 80 |
| Text cut, cut with no full text | 34 / 38 |
| Target too small, targets overlap | 35 / 39 |
| Near alignment, row height | 21 / 25 |
| Text overlap | 16 / 21 |
| Text at the window edge | 29 / 40 |
| **All** | **395 / 425** |

axe found 1 of the 425. It found 31 of 38 planted low-contrast texts, which my script does not check.

I wrote both the rules and the faults, so the true rate on real pages is lower (inferred). Some misses are faults that the story did not really show.

### Built pages `enforce.spikes.pages`

I built 7 pages with Vite: 3 clean ones, the template, the seed page `handoff` with false data, and 2 with faults.

- The clean pages gave no layout finding, except for the size of `Switch` (18 px) and `Checkbox` (16 px).

- At 320 px, the 2 bad pages gave 14 and 10 findings. They showed two gaps in my rules, and I closed both. A page in a `fixed` box was skipped, and a sideways scroll inside a box was not seen.

- `handoff` uses hand-written CSS. The script found padding of 3, 7, and 18 px, and round buttons of 16 px. My test frame caused its overflow and its narrow gutter, so I do not count these.

- Impeccable 4.13.22 took 3 to 5 s per page. It gave no finding on 2 clean pages. It found 5 faults on one bad page and 1 on the other. It missed the cut text, the overlaps, the small targets, and the narrow gutter.

### Class and CSS lint `enforce.spikes.lint`

- `@shadcn/lint` checked 45 files of 6 agent pages in 0.55 s. It gave 126 findings. Its rule `no-unknown-classes` caused 107 of them, all false, because pages have class names of their own.

- On the bad pages it found 10 fixed values and raw colors. It did not see the cut text, the overlaps, or the negative margin on a `Button`.

- Impeccable read the source of our parts in 0.4 s and found nothing.

### One pitfall that cost the most time `enforce.spikes.motion`

Stop all transitions before you measure. The buttons use `transition-all`, so a changed height was half done when the script read it. Before that correction, the script found 9 of 26 small targets. After it, and with a cleaner test, the script found 23 of 26. A slow Mac makes the same error on real pages.

## The Elanor plugin `enforce.elanor`

I read the source of `packages/stylelint-plugin-design-tokens` in `earendil-works/elanor`, and I ran version 0.1.2 from npm.

**Verdict: write our own small rule, and take the idea of a role for each property.** The plugin accepts our token names through a JSON catalogue, so names are no obstacle. The fixed-value rule gave 278 findings on our four seed pages, because most sizes there have no token. The plugin also needs stylelint 17, and the current major version is 18.

The property rule is the good half. It refused `color: var(--border)` and gave the reason. A version of about 10 lines, on the CSS that Tailwind builds, covers classes and hand-written CSS together. It ran on the CSS of our shell and seed pages in about 12 ms. It found 3 of 3 planted errors. It gave 0 findings in the shell and 2 in the seed pages, both acceptable uses.

## One more angle: test the rules, not only the pages `enforce.own_angle`

A design rule rots without a sign. A new part or a new browser makes it blind, and the check stays green.

Keep the planted faults as a test of the checker. Each rule ships with the code that plants its fault. A rule that misses its fault too often, or flags more than 10% wrongly, becomes a hint or goes away. The spec `kit_matching` uses the same 10% limit for wrong hints.

This also gives a fair way to add rules from the 160 records that the collection marks as `render`. No person must argue about a rule. The numbers decide.

## Rejected, and why `enforce.rejected`

- **A vision model that passes or fails a page.** ScreenProof (arXiv 2611.10234, read) tested current models. The large models flagged 18% to 82% of clean generated pages. Their best F1 score was 0.37, where 1 is perfect. A small model as a first filter cuts the false alarms to 1% to 4%, and it also loses faults. Use a model for a person who asks for an opinion, never as a check.

- **StyleX 0.19.2 and Panda 2.8.0.** Both give typed styles. Both replace Tailwind in each part and in each page. Panda also lets a value in brackets pass. The gain over the theme reset is small (inferred).

- **Types that limit what a part can hold.** TypeScript cannot limit the children of a JSX element (read in earlier research).

- **`no-unknown-classes`.** See the 107 false alarms above.

- **`eslint-plugin-better-tailwindcss` 4.12.0 and `eslint-plugin-tailwindcss` 4.4.0.** Both are active. We run oxlint, and `@shadcn/lint` knows what a part is.

- **`oxlint-tailwindcss` 1.18.0.** It is active, MIT, and has 27 rules. It is the first alternative if `@shadcn/lint` stops. I did not run it.

- **The linter of Google's `design.md` 0.5.0.** It checks the tokens of one file. It has no layout rule.

- **Pixel comparison of screenshots.** It shows that a part changed, not that it is wrong.

- **Impeccable as a gate.** It is good and active (Apache-2.0, 2026-12-29). It needs seconds per page and a native program. Its rule list is a good source for ours.

- **The analyzers of Android Studio.** They run only on Android layouts. I took the ideas of overlap, bounds, and long text from their source.

- **Touch sizes of 44 and 48.** They are for fingers. The Apple guide gives 28 by default and 20 as the minimum for the Mac.

## What I did not check `enforce.open`

- Larger text, right-to-left text, and long translations. The tests used the fixed texts of the stories.

- The dark skin. Geometry does not depend on it, but contrast does.

- Contrast on glass from pixels. `design.md` describes the method, and I did not build it.

- The IBM engine (`accessibility-checker-engine` 4.0.36). I installed it and did not run it.

- Real pages of agents. The bad pages are my own, so the hint limit of 10% has no proof on real pages yet.

- The effect of hints on agents. The authors of `@shadcn/lint` report that nearly all runs reach zero findings in one round. Those are their own numbers.
