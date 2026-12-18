# Plan for widget kit components `kit_components.plan`

This plan implements `docs/specs/kit-components.md`. Each unit is one PR with a check that can fail. The check of each unit with components is `node berberine/storybook/check.mjs`, the specs of the shell, the type check, and the lint.

| Unit | Change | Mutant that must fail the check | Needs |
|---|---|---|---|
| `kit_components.storybook` | The package `berberine/storybook`, with one story file for each of the 17 parts of today, and `check.mjs` | Throw in the render of one part. Then its story fails. | none |
| `kit_components.base` | Textarea, Tooltip, SegmentedControl, Collapsible, ChipGroup, Toggle, and the icons | Remove the arrow keys of SegmentedControl. Then its interaction test fails. | `kit_components.storybook` |
| `kit_components.press_type` | Toolbar, CopyButton, ConfirmButton, Composer, NumberInput, DatePicker | Send the Composer on each Enter. Then its test fails. | `kit_components.base` |
| `kit_components.frame` | Page, SplitView, ClosableTabs, PrevNext, Skeleton, StatusLine, Empty | Let the top of Page scroll away. Then its test fails. | `kit_components.base` |
| `kit_components.facts_records` | StatusDot, Avatar, TimeText, KeyValue, Stat, List, ListRow, Message, Text, ClampedText, and the tones of Badge | Show "Show more" on a short text. Then its test fails. | `kit_components.base` |
| `kit_components.content` | CodeEditor, PlayerBar, Stage | Let the thumb of PlayerBar call back on each step of a drag. Then its test fails. | `kit_components.base` |
| `kit_components.guide` | The guide for agents lists each component. It is the unit `reuse.guide` of `component_reuse`. | Add a file with no entry. Then the check fails. | `kit_components.base` |
| `kit_components.status_card` | StatusCard, its story, its guide line, its match words and rule, and the cases of kit matching for it (`kit_components.status_card`) | Remove the rule `tag=article`. Then the scan case of the real parts fails. | `kit_components.guide` |

- The units before `kit_components.status_card` landed on 2026-12-17, in [Ronitron007/berberine#446](https://github.com/Ronitron007/berberine/pull/446) to [Ronitron007/berberine#456](https://github.com/Ronitron007/berberine/pull/456).

- The Field is not in `kit_components.base`. It puts its label and its error on the control inside it, so it waits for the older controls to move to UI SDK (`ui_sdk.existing`).

- The widgets that exist keep their own controls until an agent builds their page again.

- `reuse.icons` of `component_reuse` and the Textarea of `reuse.parts` are part of `kit_components.base`.

- The components with "Next" in `page_parts` get their units after these.

- The check of `kit_components.status_card` also runs `corepack pnpm exec vitest run --root berberine/mcp`, which runs the cases of kit matching on the real `dist/parts.json`.
