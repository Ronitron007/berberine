# Widget kit components `kit_components`

**Status: direction decided on 2026-12-16 and 2026-12-17. The first set of 33 components is in the kit since 2026-12-17.** The plan is `docs/plans/kit-components.md`. The full list of components is `docs/explore/widget-system/page-parts.md` (`page_parts`).

The kit gets one standard set of components. Agents import them, combine them, and use them in new widgets.

## Direction `kit_components.direction`

| Direction | Source |
|---|---|
| Create a set of reusable components that agents can import and combine in new widgets. | The operator, 2026-12-16 |
| For now, only the operator adds a component, through a PR. Later, the level "shared" of `component_reuse.promote` comes too. | The operator, 2026-12-16 |
| Each component that we make is a wrapper on UI SDK. | The operator, 2026-12-17 |
| The page components come first. The components with a host half are the second stage. | The operator, 2026-12-17 |
| A Storybook server shows each component, so that the operator sees what comes in. | The operator, 2026-12-17 |

## The three types `kit_components.types`

The type depends on what the widget must supply for the component to work.

| Type | What it needs | Examples | Stage |
|---|---|---|---|
| `page_only` | Nothing. It takes props and gives callbacks. | Button, Tabs, Textarea, Icon | First |
| `page_calls_host` | An action that the widget already has. The component calls it, and shows the wait and the refusal. It adds no host code. | Action button, form that sends | Next |
| `page_and_host` | Its own state and its own actions in the host. | Canvas board, thread | Later |

- A `page_only` component can take `busy` or `error` as a prop. It calls no action by itself.

- `page_calls_host` uses the helper `useCall` of `component_reuse.use.call`. The helper is in `@berberine/widget-kit`. No component of this type exists yet.

- `page_and_host` needs a spec of its own. The kit has no way today to carry a host half.

## Rules of a page component `kit_components.rules`

- The file is `berberine/shell/src/ui/<name>.tsx`. A page imports it as `@berberine/shell/ui/<name>.tsx`.

- A component with behavior wraps a control of UI SDK. `ui_sdk.surface` and `ui_sdk.theme` apply: the props are ours, no UI SDK type goes out, and UI SDK keeps its keys and its focus.

- A component that only draws is plain markup. `page_parts` says "markup only" for it.

- The colours and the depth come from the tokens of `page.css`. The table `design.depth` gives the look of each part.

- The outer element has `data-brne="<name>"`.

- A component works in a window of 320 by 300 points, and in each skin.

- A visible text or `label` gives each control its name. A control with only an icon must have a `label`.

- The component has a `/** */` comment with one line that says what it is for. The guide for agents shows this line. The build of the shell fails when a file has no such line (`component_reuse.use.guide`).

- The tag `@internal` keeps an inner piece out of the guide.

- The tag `@program` names the catalog entry of the component, or gives the reason why it has none (`kit_in_programs.check`).

## Classes `kit_components.classes`

`page_parts.classes` gives the 11 classes: Press, Type, Choose, Move, Layout, Popups, State, Facts, Records, Charts, and Content. Storybook shows the same classes.

The order of the work is the column "Order" of `page_parts`. "First" means that agents made the component by hand in two or more widgets, or that it blocks others.

## Storybook `kit_components.storybook`

- The package `berberine/storybook` holds one story file for each component. `corepack pnpm --filter @berberine/storybook dev` starts it on port 6016 of this computer only.

- It uses the source sheet of the shell, so a component looks as it looks in a widget. A switch sets the light or the dark skin.

- It is a tool for people. The app, the page gates, and the release do not load it.

- `berberine/storybook/check.mjs` opens each story in headless Chrome in both skins. A story fails when it gives an error, draws nothing, is wider than 320 points, or when its interaction test fails.

- Telemetry is off.

## Status card `kit_components.status_card`

| Direction | Source |
|---|---|
| Add a component for the status card, because agents make it by hand. | The operator, 2026-12-18 |

### Why `kit_components.status_card.why`

- Two agents made the same box by hand. The Message Board has it, and a trial agent made it again from a plain description of that board.

- The box is one item of a feed. It has a colour edge for the state, a top row, a title, a body, and a row of actions.

- The kit Card did not fit. Its padding is for a large panel, and it has no state colour.

- Kit matching did not give the Card to either agent. The Card has `@match-none`, and the search did not find it for "container/card enclosure for each post".

### The part `kit_components.status_card.part`

- The file is `berberine/shell/src/ui/status-card.tsx`, with the export `StatusCard`. It only draws, so it is plain markup.

- The outer element is an `<article>` with `data-brne="status-card"` and `data-slot="status-card"`.

| Prop | Type | Use |
|---|---|---|
| `status` | `{ label, tone }` | The state of the item in a word or two, such as "Claimed". It shows first in the top row, as a pill in the colour of `tone`. |
| `top` | React node | The rest of the top row, such as a Badge of the kind and a TimeText. |
| `title` | React node | The title of the item. It is a heading, so a screen reader can go from card to card. |
| `level` | `2`, `3`, or `4` | The level of the heading. The default is 3. |
| `children` | React node | The body, such as a ClampedText and the refs. |
| `actions` | React node | The bottom row, such as buttons and a Select. |
| `muted` | boolean | Shows an archived item with less contrast. |

- The other props of an `<article>` pass through. Use `className` only for layout.

- `tone` is `"default"`, `"info"`, `"success"`, `"warning"`, or `"destructive"`, the tones of StatusDot. The pill takes the colours of the Badge of that tone. These colours have the contrast checks of the Alert.

- The state is a word in a pill, so the colour never tells the state alone.

- The card has no colour edge. The skills `audit` and `critique` of impeccable found a colour edge on one side of a round box to be a sign of a generated design. Also, the warning edge had a contrast of 1.46 to 1 on the light skin.

- The padding is 10 points, so a list of cards fits a window of 320 points.

- The tag `@program` is `later: programs.frame`.

### Kit matching `kit_components.status_card.match`

- The words of `@match-words` include "status card", "post card", and "item card". They also include "task card", "card for each item", "container", and "enclosure".

- The rule is `@match-rule tag=article`. Both cards that agents made were an `<article>`.

- The search of "Ask first" must give `status-card` first for "card for each post" and for "container/card enclosure for each post".

- The scan at install must give `status-card.tsx` for an `<article>`. A copied part with `data-slot="status-card"` gets no hint.

## Image upload `kit_components.image_upload`

`ImageUpload` takes images by button, paste, and drop. The page makes each image small before it goes to the host. The state of a widget holds the id, the name, and the size of an image, and never the picture.

The host half keeps the picture as a file, as the recipe in `berberine/mcp/widget/recipes/image-upload/` shows. Text in a paste always wins. One paste goes to one part.

The Remove of the main widget does not delete the folder `widget-files/<slug>/`, because the host does not know these files.

## Not in this spec `kit_components.out`

- The move of Button, Input, Checkbox, Switch, Tabs, Progress, and Separator to UI SDK is `ui_sdk.existing`.

- The entries of the catalog `shadcn-widgets@1`. Since 2026-12-18, `kit_in_programs` gives each component an entry, or a reason why it has none.

- The match of hand-made components with the kit at an install.
