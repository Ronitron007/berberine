# Guideline record: codebook `guidelines.codebook`

This file tells how each agent writes a guideline record. The record holds the design guidelines of Google Material 3 (`m3`) and Apple Human Interface Guidelines (`hig`), for the component library of berberine.

## The source text `guidelines.codebook.source`

`node berberine/guidelines/scripts/fetch.mjs` and then `scripts/extract.mjs` put each page in `~/.cache/berberine-guidelines/read/<guide>/<slug>.md`. A line starts with its passage number: line `[6]` of `read/hig/buttons.md` has the ref `hig:buttons#6`. The marks `(rule)`, `(do)`, `(dont)`, and `(caution)` come from the guide itself. A line `figure:` under a passage describes its picture.

`berberine/guidelines/data/pages.json` lists the pages in scope, by guide. berberine draws small windows on a Mac desktop, from 320 by 300 points, with a pointer and a keyboard. Pages about phones only, watches, TVs, headsets, cars, payments, and games are out of scope.

## Two hard limits `guidelines.codebook.limits`

- The text of both guides is copyrighted, and this repository is public. Write each record in your own words. Never copy a sentence. Never use 7 or more words in a row from the source. The script `scripts/check-sources.mjs` refuses it.

- Each record names the passages that it comes from. Never write a rule that no passage says. Never invent a number.

## One record `guidelines.codebook.record`

One JSON object on one line.

| Field | Type | Meaning |
|---|---|---|
| `id` | string | `m3.<words>` or `hig.<words>`: 2 to 5 plain words with `-` between them, such as `hig.button-hit-region`. Unique and stable. |
| `rule` | string | The guideline as one command, at most 25 words. With its number, when the source has one. |
| `why` | string | The reason that the guide gives, at most 30 words. `""` when it gives none. |
| `category` | string | One category of the table below |
| `also` | string[] | At most 2 more categories, when it really is in both |
| `topic` | string | 1 to 3 words inside the category, such as `target size`, `line length`, `button emphasis`. Use the same words for the same topic. |
| `parts` | string[] | The kit parts that it touches, by file name, such as `button`. `["*"]` for each part, `["page"]` for a rule on the full page |
| `numbers` | object[] | `{ "what": "hit region", "value": 44, "unit": "pt", "bound": "min" }`, with `bound` one of `min`, `max`, `exact`, `default`. `[]` when none |
| `refs` | string[] | The passages, the best one first |
| `figures` | string[] | The refs of the passages whose picture shows the rule best, at most 4. Prefer a do and dont pair. `[]` when no picture shows it |
| `strength` | string | `must`, `should`, or `may`, as the guide says it |
| `check` | string | `static`: code or a token file decides it. `render`: a browser decides it at one or more sizes. `states`: a run through the states decides it. `declared`: decidable only when the author names the purpose. `judgment`: a person must judge. |
| `fit` | string | `part`: a component can have it built in, so that each widget gets it for free. `page`: only the page that uses the parts can obey it. `platform`: the app or the OS owns it. |

The kit parts are the file names in `berberine/shell/src/ui/`, without `.tsx`.

## The categories `guidelines.codebook.categories`

| Category | What goes in |
|---|---|
| `component-styling` | Shape, corner, size, border, fill, and emphasis of one part, and how variants differ |
| `layout` | Spacing, grids, margins, alignment, grouping, density, window sizes, what goes where |
| `typography` | Typeface, size, weight, line height, line length, type scale, numerals, truncation |
| `color` | Roles, contrast, accent use, meaning of a colour, light and dark |
| `depth` | Elevation, shadow, material, blur, layers, dividers as separators of layers |
| `icons-images` | Icons, pictures, illustrations, avatars, their size and their pairing with text |
| `motion` | Duration, easing, transitions, reduced motion |
| `states` | Hover, focus, pressed, selected, disabled, loading, empty, error, and how the part shows them |
| `controls` | Which control to use for which choice, how many options, defaults |
| `input` | Pointer, keyboard, hit region, drag, gestures, shortcuts |
| `structure` | Navigation, tabs, sidebars, split views, modality, dialogs, popovers as places |
| `words` | Labels, capitals, tone, error text, placeholder text, length |
| `data` | Lists, tables, charts, numbers, progress of a value |
| `flow` | Undo, confirmation, onboarding, saving, interruption, help |
| `access` | Screen readers, text scaling, colour blindness, language, right to left. Only when no other category fits better |

When a rule fits no category, use the nearest one and write `"proposed": "<name>"`.

## What to leave out `guidelines.codebook.out`

- A sentence that only describes a part, tells what is new, or explains a tool or an API.

- A rule about an Apple or Google service, an app store, or hardware that a Mac window does not have.

- A second record for the same rule on another page. Add the second passage to `refs`.

## What good looks like `guidelines.codebook.good`

A record is good when a designer can act on it without the source page, and when a reader who opens the passage agrees with it. Prefer one exact rule with a number to three vague ones. Keep a vague rule only when it changes what a person would draw.
