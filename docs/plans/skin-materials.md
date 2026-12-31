# Plan for skin materials `materials.plan`

This plan implements `docs/specs/skin-materials.md`. All units land in one PR, because this work has one branch. Each unit is one commit or more, and each unit has a check that can fail.

## Prior work `materials.plan.prior`

- `docs/explore/skins/levels.md` has the study of the levels and the outside systems.

- No package compiles a skin of materials, and no package limits a skin that a person shares. That part is ours, and it is small.

- `zod` checks a skin file. The shell depends on it already. A recipe holds numbers and role names, not CSS text. Thus the check needs no CSS parser.

- `style-dictionary` keeps the colours of the base look (`skins.plan.tool`).

## Units `materials.plan.units`

| Unit | Change | Check | Mutant that must fail the check |
|---|---|---|---|
| `materials.contract` | `berberine/shell/src/skin/contract.ts` and `compile.ts`: the materials, the states, the tones, the roles, the schema, and the CSS | A new spec of the shell compiles each skin and compares each material and state with the contract | A state goes out of a recipe. A shadow has a blur of 9999. |
| `materials.base_look` | The base look as a skin file. The script `skins` writes its sheet, and `page.css` and `styles.css` import it. | The spec compares the sheet in git with a new run | A hand edit of the sheet |
| `materials.parts` | Each part takes its surfaces from a material. The copied class strings go away. | The pixel check of `materials.base` for all stories in both modes. `tools/brand-classes.mjs` refuses a part that draws its own surface. | A Button gets `bg-card` back. The shadow of `plate` changes by one point. |
| `materials.looks` | Four skins that differ as much as possible: `ink`, `bevel`, `frost`, and `terminal` | The contrast spec runs each pair on each skin in both modes. `berberine/storybook/check.mjs` runs each story in each skin. | The muted text of a skin becomes lighter |
| `materials.demo` | Storybook: a dropdown for the skin, one for the mode, and one for each layer. A page with all the skins next to each other. | The stories render with no error. The session looks at each skin. | None |
| `materials.proof` | No code in the app. A page that an agent built before this work gets a served sheet. | A screenshot of a real built page in each skin, with no new build | None |

## The first improvement round `materials.plan.first_round`

A test of the framework asked for these units. Each one is a commit or a part of one.

| Unit | Change | Check | Mutant that must fail the check |
|---|---|---|---|
| `materials.refusals` | `load.ts` and `measure.ts` refuse a skin that a person cannot read | A case for each refusal in the contract spec, and each mix of the five looks in the contrast spec | The grey text of a skin becomes lighter |
| `materials.chart_axis` | The axis of a chart reads the colours of the skin | A story reads the colour of the axis text in Chrome | The fixed grey comes back |
| `materials.scroll_mark` | The scroll mark of a window has a class name of its own | A test reads the hand-made sheets for the class of each material | The old name comes back |
| `materials.bars` | The material `bar` with the state `scrolled`, and a Page that lets content go below it | The stories `ContentBelowTheBars`, `NothingToScroll`, `GrowsInside`, `OverlayOfAnAuthor`, and `Keyboard` | The `scroll-padding` of the Page goes away |
| `materials.finer_looks` | `check`, `tip`, and `dialog`, and the roles `control`, `divider`, and `chosen` | The contract spec, and `tools/skin-served.mjs` with a page that does not know the role | The fallback of the role goes away |
| `materials.part_sizes` | `shape.sizes` for each kind of part | The order of each class in Tailwind, the bounds, and the size of a field in a served page | A class has square brackets |

## The second improvement round `materials.plan.second_round`

The operator agreed to text styles and motion as the next step. A trial with a real skin asked for the last two units.

Other systems have the same two ideas. The Design Tokens format has a typography token and a transition token. Material, Fluent, Carbon, and Atlassian give a popup one time to come and a shorter time to go. No package limits such values for a skin that a person shares. Thus the fields follow these systems, and the bounds are ours.

| Unit | Change | Check | Mutant that must fail the check |
|---|---|---|---|
| `materials.type_styles` | `text.ts`: 12 text styles, and each part reads one | The pixel check shows no change in the default look. The contract spec finds each style in a part, and Tailwind puts a class of an agent after it. | A part gets `text-sm` back. A style loses its default line. |
| `materials.motion_layer` | `motion.ts`: the layer `motion`, and one class for each popup that comes in | The story `Motion` reads the time and the movement of an open popup in each look | A popup has a time of its own |
| `materials.still` | With Reduce Motion, no part moves | `berberine/storybook/check.mjs` reads the transitions of each part in the dark run, which has Reduce Motion | The fixed rule goes away |
| `materials.two_knobs` | `knob` and `handle` | The contract spec, with a skin that gives only one of them | The Switch loses the class `brne-knob` |
| `materials.note_fills` | The roles `errorNote`, `errorNoteLine`, and `clearFill` | The contract spec, and `tools/skin-served.mjs` with a page that does not know the roles | The fallback of a role goes away |

## The fourth improvement round `materials.plan.fourth_round`

A score of the framework on `main` gave two lists. The first list names what a skin cannot set yet, in the order of its gain. The second list names 25 kinds of bad skin that still load. A new field gains more than a new check. Thus a unit adds fields, and it also takes the checks of the area that it touches.

| Unit | Change | Checks that go with it | Mutant that must fail the check |
|---|---|---|---|
| `materials.inner_sizes` | The spaces and the sizes inside a part: the gap between an icon and its text, the label of a field, the gaps of a row, an Avatar, a StatusDot, a KeyValue, a Stat, and a Heatmap | Buttons in a group stand 6 points apart or more. A look at rest does not move its control. | A part gets its fixed gap back |
| `materials.arrangement` | A layer of its own. berberine writes the forms, and a skin picks one by its name. | Each form keeps the reading order and the keyboard order | A form changes the order of the page |
| `materials.layer_order` | No new field | A popup stands out from its ground. A dark popup or Card is not darker than the page. A veil makes the page darker. The shadow of a Card is not wider than the shadow of a Dialog. | Each check goes away one time |
| `materials.true_grounds` | Roles for a link, for a message that informs, and for each series of a Chart | The text, the focus mark, and the edge of a control are measured on each ground where they lie | A ground leaves the list |
| `materials.small_text` | Weights and lines for each size of text | A small text is not too heavy or too light. The lines of a Textarea do not touch. | A bound goes away |
| `materials.icon_set` | The size of an icon in each part, and the weight of its line | An icon is as strong as the text beside it | An icon takes a fixed size back |

`materials.inner_sizes` is first, because each other unit can use its fields.

## The fifth improvement round `materials.plan.fifth_round`

Two things were left from the fourth round. A skin could not say how a row, an Alert, or a chart moves. It also could not set the text of a chart, a Heatmap, and an Avatar.

A trial in Chrome gave the way to do the first one. A new row must come in, but the rows that open together with their List must stay still. The trial used a switch in the sheet that goes on 600 ms after the List shows. A review found that a row which comes just before that moment jumps when the switch goes on. Thus the part itself decides now, one time, when the row comes in.

| Unit | Change | Checks that go with it | Mutant that must fail the check |
|---|---|---|---|
| `materials.arrive` | `motion.arrive`: a new row of a List or of a Table, and an Alert, come in | A row that opens with its List does not move. With Reduce Motion, nothing moves. | The 600 ms go away |
| `materials.chart_motion` | `motion.chart`: the bars and the lines of a chart go to their new value, and its small box follows the pointer | A chart in a window that nobody sees shows its last value at once. A bar does not run past its value. | The hook does not look at the window |
| `materials.data_text` | The text styles `axis` and `initials` | Two wide letters fit in the smallest Avatar. Small letters are not too heavy. | The share of the small Avatar goes away |

## The sixth improvement round `materials.plan.sixth_round`

The fifth score of the framework gave a list of needs. This round takes the needs that the rounds before it do not cover.

Other libraries have the first two things of `materials.press_and_wait`. The advice for a Card that a person can press is the same in each source. It has one real button, no other control lies inside that button, and the whole box shows the pointer. Radix Themes and Primer give a busy Button a turning mark in place of its text. The Button keeps its size and the focus. berberine does the same.

| Unit | Change | Checks that go with it | Mutant that must fail the check |
|---|---|---|---|
| `materials.unreached` | The materials `row` and `link`. The line of a SplitView reads `divider.thick`, a widget with no Page reads `page.side`, and the colour marks of a Chart get a corner. | A person sees which row the pointer is on. A skin that gives `flat` and no `row` has one look for both. | The loader keeps the `row` of the base look for that skin |
| `materials.press_and_wait` | `onPress` on a Card, with the looks `hover`, `focus`, and `pressed` of `plate`. `busy` on a Button and a Toggle. | A press on a control in the Card does not press the Card. A busy Button keeps its width, its name, and the focus, and a press does nothing. | The Card does not look at the control below the pointer |
| `materials.more_states` | `inactive` for `bar`, `pressed` for `knob`, and a corner for a chosen row | A pressed knob does not look as it does at rest. A bar with content behind it keeps its `scrolled` look. | The knob reads its own press, which never comes |
| `materials.two_values` | A second value where one value did two jobs: the gap of a Tooltip, the space below the text of a popup and of a Tooltip, the gap before the end of a row, and the gap between the Buttons of a Dialog. A skin also says how a popup lines up with its button. | Without the second value, the first one counts for both | A part does not fall back to the first value |
| `materials.wider_ranges` | More room for `group.gap`, `option.height`, `tabs.height`, `badge.height`, and the thumb of a Slider | Two Buttons that touch still look like two Buttons | The check of the two Buttons goes away |
| `materials.last_looks` | Checks for the looks that still load although nobody can tell or read them | A focus mark that a shadow hides or that a box cuts. A control that is off and looks stronger than one that is on. A look that a narrow control does not show. An inner shadow over the text of a small part. An icon between two pixels. A look that a skin leaves out. | Each check goes away one time |

`materials.last_looks` is last, because it measures the fields of the other units too.

## Order `materials.plan.order`

```mermaid
flowchart LR
  A[materials.contract] --> B[materials.base_look]
  B --> C[materials.parts]
  B --> D[materials.looks]
  D --> E[materials.demo]
  C --> F[materials.proof]
  D --> F
```
