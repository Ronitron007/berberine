# Kit components in programs `kit_in_programs`

**Status: direction decided on 2026-12-18. Not built.** The plan is `docs/plans/kit-in-programs.md`. This spec changes `kit_components.out`, which left new catalog entries out.

A program can use each component of the widget kit by its name. The agent writes no `defineComponent` for it.

## Direction `kit_in_programs.direction`

| Direction | Source |
|---|---|
| Each component of the widget kit works in each OpenUI program, with no work from the agent. | The operator, 2026-12-18 |
| A component that an agent makes for one widget stays the work of that agent. The agent adds it to the program. | The operator, 2026-12-18 |

## Terms `kit_in_programs.terms`

| Term | Meaning |
|---|---|
| part | One file of `berberine/shell/src/ui/`, such as `avatar.tsx`. |
| entry | One component of the catalog `shadcn-widgets@1`. A program uses it by its name. |
| Node | Each entry that can stand in the children of another entry. |
| Query field | A value that a program reads from a `Query`, such as `s.tone`. |

## What a widget gets `kit_in_programs.result`

- A widget on the shared page gets each new entry with the app update.

- A widget with its own `page/` gets them at its next install, when its library extends `widgetLibrary`. Until then, its built page keeps the old set.

- A page that makes its own library with `createLibrary` gets none. That is the choice of the page.

- The catalog id stays `shadcn-widgets@1`, because each old program still works.

## The entries `kit_in_programs.entries`

The arguments stand in the order of the program. A `?` marks an argument that can be left out.

### Facts and content `kit_in_programs.entries.facts`

| Part | Entry |
|---|---|
| `text` | `Text(text, size?, heading?, muted?, heavy?)` |
| `icons` | `Icon(name, label?)` |
| `status-dot` | `StatusDot(label, tone?, pulse?, hideLabel?)` |
| `status-line` | `StatusLine(text)` |
| `time-text` | `TimeText(value, kind?, action?)`. The action runs when a countdown ends. |
| `key-value` | `KeyValue(items)`. An item is `{label, value}`, and the value is a text or a Node. |
| `list` | `ListRow(title, note?, action?, trailing?, leading?, selected?, wrap?)`, in a `List` |
| `message` | `Message(author, text, time?, actions?, quote?, avatar?)` |
| `skeleton` | `Skeleton(label, shapes?)`. The shapes are `"line"`, `"box"`, and `"mark"`. |
| `code-editor` | `CodeEditor(label, value?, language?, action?, choice?, height?, line?)` |

### Press, type, and choose `kit_in_programs.entries.controls`

| Part | Entry |
|---|---|
| `switch` | `Switch(label, value?, action?, choice?)` |
| `toggle` | `Toggle(label, value?, action?, choice?, icon?, iconOnly?)` |
| `segmented-control` | `SegmentedControl(label, options, value?, action?, choice?, hideLabel?)` |
| `chip-group` | `ChipGroup(label, options, value?, action?, choice?, multiple?, hideLabel?)` |
| `number-input` | `NumberInput(label, value?, action?, choice?, min?, max?, step?, unit?)` |
| `date-picker` | `DatePicker(label, value?, action?, choice?, range?, min?, max?)` |
| `textarea` | `Textarea(label, value?, action?, choice?, placeholder?, rows?, help?, error?)` |
| `composer` | `Composer(label, value, action, placeholder?, sendLabel?, note?)` |
| `confirm-button` | `Button(label, action, variant?, size?, icon?, confirm)`. With `confirm` true, the first press asks, and the second press runs the action. |
| `copy-button` | `Button(label, null, variant?, size?, icon?, null, copy)`. A press copies the text `copy`. |
| `prev-next` | `PrevNext(label, position, previous?, next?, now?, nowLabel?)` |
| `player-bar` | `PlayerBar(label, playing, position, duration, toggle, seek?, choice?)` |

On 2026-12-20 the operator kept `chip-group`, `composer`, and the two kinds of `Button` of this table for the unit `programs.controls`. A confirm button and a copy button are one `Button` entry: one entry for each button. The other rows of this table wait for his choice.

### Charts `kit_in_programs.entries.charts`

| Part | Entry |
|---|---|
| `heatmap` | `Heatmap(label, rows, columns, values, unit?)`. `values` has one list for each row, with one number or `null` for each column. One hue, from pale to full. The operator asked for it on 2026-12-20. |
| `stage` | `Stage(label, shapes, width?, height?)` scales a drawing from a positive view box (default 160 by 90). Each shape has a `kind` of `rect`, `ellipse`, `line`, `path`, `text`, or `image`. Shapes paint in list order and can come from a Query. Images use inline base64 raster data. Colors can use skin tokens. |

### Frame and move `kit_in_programs.entries.frame`

| Part | Entry |
|---|---|
| `page` | `Page(children, top?, bottom?, flush?)`, as the root |
| `tabs` | `Tabs(tabs, value?)` and `Tab(label, children)`. The value is the label of the open tab. |
| `closable-tabs` | `ClosableTabs(label, tabs, value?, action?, choice?, close?, add?, rename?, move?, change?)` |
| `collapsible` | `Collapsible(title, children, note?, open?)` |
| `split-view` | `SplitView(label, children, side, height?, open?)` |
| `toolbar` | `Toolbar(label, children)`. A `Separator` in it is the line of a Toolbar. |

### Old entries that grow `kit_in_programs.entries.old`

A new argument stands after the old ones.

| Entry | New |
|---|---|
| `Button` | `icon?`, `confirm?`, and `copy?` (built). `iconOnly?`, `disabled?`, the variant `"link"`, and the sizes `"xs"` and `"lg"` wait. |
| `Input` | `action?`, which runs on Enter, and `choice?` |
| `Checkbox` | `checked` also takes a `$variable`. |
| `Stat` | `unit?`, `change?`, `tone?`, `size?` |
| `Empty` | `icon?` and `button?`, which takes one `Button` |
| `Badge` | the variants `"info"`, `"success"`, and `"warning"` |
| `Table` | A cell can hold a Node, such as a `Badge`. |
| `Card` | `title?`, `note?`, `footer?`. See `kit_in_programs.names`. |

`Alert`, `Combobox`, `Dialog`, `Popover`, `Progress`, `Select`, `Separator`, and `Slider` do not change.

## Parts with no entry `kit_in_programs.none`

| Part | Reason |
|---|---|
| `chart` | It is the frame of a chart that code draws. `BarChart` and `LineChart` are the charts of a program. |
| `tooltip` | It holds one button. `iconOnly` of a button entry shows the label as a tooltip. |
| `avatar` | The operator left it out on 2026-12-20. A `Message` still draws one for its author. |
| `clamped-text` | The operator left it out on 2026-12-20. `Text` shows a long text whole. |

The sub-parts of `alert`, `card`, and `table` are inner pieces. The arguments of `Alert`, `Card`, and `Table` give their text.

An entry has no `className`. `Row`, `Card`, `Page`, and `SplitView` give the layout.

## Names that exist two times `kit_in_programs.names`

| Name | Old entry | Part | Rule |
|---|---|---|---|
| `Card` | the body of the widget, with no box | a box with a title | With a `title`, a `Card` is the box of the part. With no title, it is as before. |
| `List` | a column with thin lines | a list of `ListRow` | `List` stays. `ListRow` is a new entry for its children. |
| `Text` and `TextContent` | `TextContent(text, size?)` | `Text` | `Text` is new. `TextContent` still works, and the guide no longer lists it. |
| `Table` | data in columns and rows | the pieces of a table | `Table` stays. |
| `Stat`, `Empty` | fewer arguments | more props | The entry gets the missing arguments at its end. |

## Rules of an entry `kit_in_programs.rules`

### Values `kit_in_programs.rules.value`

- Each control keeps the value rule of `ui_sdk.value`. `value` is a `$variable` or a Query field. `choice` is a `$variable` that gets the new value before `action` runs.

- A field for text keeps a draft. With a Query field as `value`, the field shows the typed text until the person ends the change. A host write does not replace the draft.

- With a `$variable` as `value`, the action of a text field runs on Enter, or on Command+Enter in a field of more lines. It does not run when the person leaves the field, because a half-written new item must not go out.

- With a Query field as `value`, the action also runs when the person leaves the field after a change.

- A `CodeEditor` with no `$variable` and no `action` is for reading only.

### Actions `kit_in_programs.rules.action`

- An `action` of `null` turns a button of `PrevNext` off. A program can write `$i > 1 ? Action([...]) : null`.

- `ClosableTabs` has more than one event. `change` is a `$variable` that gets the data of the event before its action runs: `{tab, next}` for close, `{tab, label}` for rename, and `{tab, index}` for move. The data has no key `value`, because OpenUI takes an object with that key apart.

- `Composer` needs a `$variable` as `value`. After each step of its action ends well, the box empties. After a refusal, the text stays, and the box says that it was not sent.

- `PlayerBar` plays nothing. The host plays, and the Query gives `playing`, `position`, and `duration`. While it plays, the entry moves the position on by itself. Each new position from the host corrects it.

### Children `kit_in_programs.rules.children`

- Each `children` argument takes each Node. There is one list of Nodes for all entries.

- `Page`, `Tab`, `Col`, and `Series` are not Nodes. `Page` is a root. The other three stand only in their own parent.

- The root of a program can be a `Page` or a `Card`. The error view of the page core lies over a `Page`.

### Icons `kit_in_programs.rules.icons`

- An icon is a text with a Lucide name, such as `"trash-2"`. `window.icon` uses the same names.

- All icons are in one data file that the build of the shell makes. It is one lazy chunk, so a page with no icon does not load it.

- A name that Lucide does not have draws nothing, and the page logs the name.

## The own component of a page wins `kit_in_programs.own`

- `extend` of OpenUI throws when a page adds a component with a name that the set has. The spike showed it. Studio, Lab, and Darkroom have an own `Toggle`, so they would fail at their next install.

- Thus `extend` of `widgetLibrary` puts the component of the page in the place of the entry. It replaces the entry in each parent. The entry of the shared page does not change.

## Load `kit_in_programs.load`

`ui_sdk.lazy` stays. An entry with UI SDK or CodeMirror loads its part from a lazy chunk of its own. A part that is plain markup loads at the start.

The spike measured one page build of the template on a busy Mac:

| Build | Start load, gzip | Files | Size on disk | Time |
|---|---|---|---|---|
| The set on `main` | 158 KB | 18 | 1.2 MB | 3.0 to 4.3 s |
| Each entry, with no `CodeEditor` | 173 KB | 73 | 1.4 MB | 3.4 to 4.1 s |
| Each entry | 173 KB | 192 | 3.0 MB | 4.5 to 5.2 s |

- The `CodeEditor` adds half of the disk size, most of it for the colours of the languages. It stays in the set, because each part must work with no import.

- The icon data adds 0.4 MB to each build. The spike did not build it into a page.

- `tools/ui-sdk-load.mjs` refuses CodeMirror in each build today. It must refuse CodeMirror only in the start load. It also gets a limit of 180 KB gzip for the start load of the template.

## The guide `kit_in_programs.guide`

- The guide lists the entries in groups. A group says one time what its entries share, such as `value`, `action`, and `choice`. The line of an entry does not repeat it.

- The list of children prints as `Node`. Today five entries print the whole list.

- `dist/guide.md` has 17,882 characters on `main`. The entries of the spike add 4,500 characters, before groups. The limit is 23,000 characters, and the build fails above it. `kit_in_programs.count` tells what to do then.

- The guide says that the root can be a `Page`.

## How many entries fit `kit_in_programs.count`

The operator asked on 2026-12-18 if a long list of components makes something slow, for example 200. A script measured three sets on a busy Mac with no app run. The sets have the 24 entries of `main`, 60 entries, and 200 entries. The entries above the 55 of the spike are copies of real entries, each with a copy of its part file.

**The answer.** OpenUI has no limit. Nothing that a person sees gets slow at 200 entries when the heavy parts stay lazy. The guide that an agent reads is the first limit, and it comes at about 60 entries.

### What was measured `kit_in_programs.count.numbers`

| Cost | 24 | 60 | 200 |
|---|---|---|---|
| Make the library, its schema, and the parser, first time | 4.2 ms | 6.2 ms | 19.2 ms |
| First draw of a small program, first time | 13.8 ms | 14.5 ms | 16.6 ms |
| Draw a large program again | 2.3 ms | 2.2 ms | 2.1 ms |
| Start of the built page, with lazy parts | 35 ms | 41 ms | 51 ms |
| Start of the built page, with no lazy parts | 66 ms | 96 ms | 110 ms |
| Start load, gzip, with lazy parts | 158 KB | 174 KB | 181 KB |
| Start load, gzip, with no lazy parts | 349 KB | 534 KB | 598 KB |
| Page build at an install, best time | 2.8 s | 4.0 s | 4.6 s |
| Type check at an install, best time | 0.3 s | 0.2 s | 0.2 s |
| OpenUI text of the guide | 18,400 characters | 23,600 characters | 49,900 characters |
| Full answer of `widget_guide` with the mode `create` | 27,600 characters | about 33,000 | about 59,000 |

- The source of `@openuidev/lang-core` and `@openuidev/react-lang` has no limit on the number of components. A set of 10,000 made-up components parsed a program with 0 errors, in 0.5 s for all steps.

- Most of the build time between 24 and 60 comes from CodeMirror, not from the count.

- The copies compress well. Thus the start load at 200 real entries is larger than 181 KB. It stays small only when each heavy part is lazy.

### What each count needs `kit_in_programs.count.steps`

- **Up to about 60 entries.** The guide gives the full line of each entry. The limit of 23,000 characters for `dist/guide.md` keeps the full answer at about 33,000 characters. Claude Code warns above 10,000 tokens, and 33,000 characters are 8,000 to 10,000 tokens by estimate.

- **Above about 60 entries.** The build fails at the limit. Then the guide changes to a list of names in groups, and `widget_guide` with the mode `create` gets the argument `entries`. An agent sends the names that it wants, and the answer gives their full lines. The argument `parts` of the mode `library` works in this way today.

- With the names only, the OpenUI text at 200 entries is about 16,000 characters by calculation. That is less than the text of the 24 entries today. An agent makes one more call for each widget.

- The unit `programs.guide_names` builds this change. It starts when a new part reaches the limit, not before. The set of this spec is near the limit, so the first few parts after it can start the unit.

- **At each count.** An entry with a heavy part stays lazy. The start limit of `kit_in_programs.load` finds a part that is not.

### Open `kit_in_programs.count.open`

- The time of the render gate and the time to open a real window. Only a run of the app can answer this.

- Whether an agent picks worse components from 200 names than from 24. Only paid agent runs can answer this.

- What Codex, Gemini, and Cursor do with a long tool answer. Not tested. The limits of Claude Code come from its documentation, and this spec did not test them.

## The check for the next part `kit_in_programs.check`

- The comment of each part has the tag `@program`. It names the entry, such as `@program Avatar`, or gives a reason, such as `@program none: It holds a drawing that code makes.`

- `berberine/shell/scripts/parts.ts` fails when a part has no tag, when the catalog has no entry of that name, or when `none` has no reason. Thus a new part can not be forgotten.

- `widget_guide` shows the tag with the props of a part.

## Not in this spec `kit_in_programs.out`

- An agent tool that changes the program of a live widget. The operator has not decided it.

- Parts with a host half (`page_and_host` of `kit_components.types`).

- The speed button and the skip length of `PlayerBar`, and `disabled` for each control other than `Button`. A later PR can add an argument at the end.

## Evidence `kit_in_programs.evidence`

A spike on 2026-12-18 ran 55 entries in jsdom with the real renderer. The session scratchpad holds it.

| Question | Result |
|---|---|
| Can the root be a `Page`? | Yes |
| Can a Node stand in an object, such as an item of `KeyValue`? | Yes |
| Does a `ListRow` from `@Each` run its own action? | Yes |
| Does `null` turn an action off? | Yes |
| Does `Composer` keep its text after a refusal? | Yes |
| Can one list of Nodes hold entries that hold Nodes? | Yes, and `extend` still adds to it |
| Does an own component of a page win? | Yes, with the rule of `kit_in_programs.own` |

Not tested: the look of each entry, the draft rule of a text field, and a run in the app.

OpenUI has its own component sets. Their entries are hand-written too, with another look and another value rule, so this spec takes only patterns from them.
