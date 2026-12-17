# Page-only components for the berberine widget kit `page_parts`

This list is the input of `docs/specs/kit-components.md`. A sub-agent made it on 2026-12-17 from a read of the code at `78975cd877` and of the widgets of the operator. It ran no app and no control.

On 2026-12-17, the units of `kit_components.plan` put 33 of these components into the kit (`1424a90baa`). The column "Today", the counts, and the gaps below show the state after them. The other notes keep the state before them.

## How to read the tables `page_parts.key`

**Page-only**: the component takes props and gives callbacks. It calls no widget action and needs no host code. A component can take `busy` or `error` as a prop and still be page-only.

| Column | Values |
|---|---|
| UI SDK control | The module of `@ui-sdk/react` 0.1.0-beta.20 that our wrapper uses. Each name was checked against `dist/`. "markup only" means that no control fits. |
| Today | `in kit`, `file exists, not in the set`, `on Radix, must move`, or `missing`. "(program only)" means that the component is in the catalog `shadcn-widgets@1` for OpenUI programs, but a React page has no file to import. |
| Made by hand in | Agent widgets whose page code draws it by hand. |
| Order | `first`: made by hand in two or more widgets, or it blocks others. `next`: one widget, or a clear need in small widgets. `later`: only prior art has it. |

- For an `in kit` row, the order shows how much widgets need it, not work to do. Thus `in kit` + `later` needs nothing now.

- "The panel" is the app's own menu bar panel (`berberine/shell/src/main-widget/`). It is not an agent widget, so it never counts as "made by hand in".

- 13 widgets have a page and count here: `ask`, `board`, `canvas3d`, `code-viewer`, `codex-chess`, `council`, `health-compass`, `mulla-daily`, `music`, `notes`, `portrait`, `tracker`, `visualizer-3d`. The widgets `smoke-queue`, `openui-example`, and `openui-todo` have no page.

## The classes `page_parts.classes`

| Class | What belongs in it |
|---|---|
| Press | The person presses it to run a callback or to hold one button on. |
| Type | The person types a value or a text. |
| Choose | The person picks a value from given options or on a scale. |
| Move | The person goes to another view, file, or position. The data does not change. |
| Layout | A box that places, groups, or folds other parts, and shows no data of its own. |
| Popups | A box that opens over the page and closes again. |
| State | It tells what the page or a task does now, or what went wrong. |
| Facts | It shows one fact as a small mark: a name, a number, a time, or a status. |
| Records | It shows many items of one kind, in a list, a tree, or columns. |
| Charts | It draws numbers as shapes, so that the eye can compare them. |
| Content | It shows or edits something long or drawn: text, code, sound, or a canvas. |

| Class | first | next | later | Total |
|---|---|---|---|---|
| Press | 5 | 1 | 1 | 7 |
| Type | 6 | 5 | 3 | 14 |
| Choose | 5 | 4 | 5 | 14 |
| Move | 3 | 1 | 1 | 5 |
| Layout | 5 | 3 | 1 | 9 |
| Popups | 1 | 2 | 3 | 6 |
| State | 4 | 2 | 1 | 7 |
| Facts | 6 | 3 | 0 | 9 |
| Records | 3 | 3 | 1 | 7 |
| Charts | 0 | 2 | 6 | 8 |
| Content | 5 | 4 | 1 | 10 |
| **All** | **43** | **30** | **23** | **96** |

Of the 43 `first` rows, 40 are in the kit, 2 must move from Radix, and 1 is missing: the Field. In total, 47 are in the kit, 5 must move from Radix, and 44 are missing. 2 kit rows are program only: BarChart and LineChart. A page can draw them as children of its own component.

## Press `page_parts.press`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Button | Runs a callback. Variants, sizes, icon only, link look, busy state. | `button` | in kit | ask, board, canvas3d, codex-chess, council, health-compass, mulla-daily, music, notes, tracker, visualizer-3d | first |
| Toggle | One button that stays pressed until the next press. | `toggle` | in kit | music, notes, tracker, visualizer-3d | first |
| Toolbar | Row of controls with one tab stop and arrow keys. | `toolbar` | in kit | code-viewer, music, notes, tracker, visualizer-3d | first |
| CopyButton | Copies a text, then says "Copied" for a moment. | `button` | in kit | health-compass, mulla-daily | first |
| ConfirmButton | Asks once more in place, then gives the callback. | `button` | in kit | council, tracker | first |
| Menu | List of actions from a button or a right click. | `menu` | missing | none | next |
| CommandPalette | Search field over a list of actions. | `command` | missing | none | later |

- `Button` and `Badge` import `@radix-ui/react-slot` for `asChild` only. `ui_sdk.existing` moves the Button and lets the slot stay.

- The panel has `CopyButton` (`settings.tsx`) and a menu (`row-menu.tsx`). Both can be the start of the shared part.

## Type `page_parts.type`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Field | Label, help text, and error around any control. | `field` | missing | health-compass, tracker | first |
| Input | One line of text, with optional icon, unit, or clear button. | `input` | in kit | ask, board, health-compass, notes, tracker | first |
| Textarea | Many lines of text. Grows with the text. | `textarea` | in kit | ask, board, council, health-compass, tracker | first |
| Composer | Textarea with send button, Command+Enter, and a slot for a quote. | `textarea` | in kit | ask, board, council, tracker | first |
| NumberInput | Number with step buttons, limits, and a unit. | `number-input` | in kit | ask, health-compass | first |
| DatePicker | One date or a range, typed or picked from a month. | `date-picker` | in kit | ask, health-compass | first |
| SearchInput | Input that filters: icon, clear, match count, Escape to empty. | `input` | missing | tracker | next |
| TimeInput | Time of day, typed one part at a time. | `time-input` | missing | health-compass | next |
| TagInput | Several values as chips, picked or typed, each removable. | `combobox` | missing | board | next |
| InlineEdit | Text that becomes an input. Enter keeps, Escape cancels. | `input` | missing | notes | next |
| Question | One question with the control for its kind. Gives the answer. | markup only (composes other parts) | missing | ask | next |
| Autocomplete | Text field with suggestions. Any text is valid. | `autocomplete` | missing | none | later |
| MentionInput | Suggestions at the caret after `@` or `/`. | `trigger-menu` | missing | none | later |
| FileDrop | Choose, drop, or paste files. Gives the files to the page. | `file-input` | missing | none | later |

- `board` takes its refs as one text with commas, and `health-compass` takes the dinner time as plain text. These are the gaps behind `TagInput` and `TimeInput`.

- `TagInput` uses `multiple`, `ComboboxChips`, and `ComboboxCreate`. The single `Combobox` of the kit stays its own part.

## Choose `page_parts.choose`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Checkbox | Box with a label: on, off, or partly on. | `checkbox` | on Radix, must move | ask, health-compass | first |
| Select | One value from a popup list. | `select` | in kit | board, health-compass, visualizer-3d | first |
| SegmentedControl | One of 2 to 5 short options. Exactly one is on. | `segmented-control` | in kit | board, council, health-compass, mulla-daily, music, tracker | first |
| ChipGroup | Wrapping chips: none, one, or many on. Optional dot and count. | `toggle` | in kit | board, health-compass, music | first |
| Slider | Number in a range, with a thumb. | `slider` | in kit | ask, visualizer-3d | first |
| Switch | Turns one setting on or off at once. | `switch` | on Radix, must move (file exists, not in the set) | none | next |
| CheckboxGroup | Several answers from a short list, with one value. | `checkbox` | missing | ask | next |
| Listbox | List that stays open. Arrow keys move, Enter picks. | `listbox` | missing | visualizer-3d | next |
| Knob | Round dial: drag, wheel, keys. Double-click resets. | markup only | missing | music | next |
| Combobox | Select with a text field that filters the options. | `combobox` | in kit | none | later |
| RadioGroup | One of a few options, each with room for help text. | `radio` | missing | none | later |
| Rating | Score as a row of stars or points. | `rating` | missing | none | later |
| ColorPicker | Colour from an area, a hue slider, or a hex text. | `color-picker` | missing | none | later |
| Calendar | Month that stays on the page. Pick a day or range. | `calendar` | missing | none | later |

- **SegmentedControl and ChipGroup are different.** A SegmentedControl is one joined row, works as a radio group, and always has one value. A ChipGroup wraps to more lines, and can have no value or many (`ToggleGroup` with `multiple` and `deselectable`).

- **SegmentedControl and Tabs are different.** A SegmentedControl sets a value, such as a filter. Tabs own a panel for each tab. `board` gives its filter the role `tablist` with no panel, so it is a SegmentedControl here.

- UI SDK has no dial. Its module `number` has helpers for the math (`scrubTo`, `stepFromKey`, `valueAt`).

- The panel has a colour picker on `react-colorful` (`look-pickers.tsx`).

## Move `page_parts.move`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Tabs | A few fixed views in one space. Optional count on a tab. | `tabs` | on Radix, must move (file exists, not in the set) | health-compass, tracker | first |
| ClosableTabs | Open files as tabs: open, close, add, rename, drag to a new order, scroll to active. | `tabs` | in kit | code-viewer, notes | first |
| PrevNext | Previous, position, next, and a jump back to now. | `button` | in kit | code-viewer, codex-chess, mulla-daily, visualizer-3d | first |
| Breadcrumb | Path of the parents. Shortens in the middle. | markup only | missing | tracker | next |
| Pagination | Numbered pages of a long list. | `pagination` | missing | none | later |

- In `ClosableTabs`, the close button stands beside the tab, so there is no button in a button. The key Delete also closes the tab.

- `ClosableTabs` also has the drag and the rename. Rohan asked for both on 2026-12-17, in this one component.

  - A tab drags to a new place. A mark shows where it will land.

  - The bar scrolls when the drag comes near an end.

  - Escape cancels the drag. A plain click still opens the tab.

  - A double-click on a tab starts the rename in place. Enter keeps the new name, and Escape cancels it.

- No widget has both today. Code viewer has the drag (`page/tabs.tsx`, host action `move`). Notes has the rename (`page/library.tsx`, host action `rename`).

- `@ui-sdk/core` 0.1.0-beta.20 exports `createReorder`, a helper for a drag to a new order. It scrolls the page below the bar when the pointer leaves the bar. Thus `ClosableTabs` uses only `bindDrag` of UI SDK, and has its own places, mark, and scroll.

## Layout `page_parts.layout`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Page | Fills the window: fixed top, scrolling middle, fixed bottom. | markup only | in kit | code-viewer, council, health-compass, mulla-daily, notes, tracker | first |
| Card | Plate that groups parts of one thing. | markup only | in kit | ask, board, council, health-compass, tracker | first |
| SectionHeader | Title with optional count, note, and actions at the right. | markup only | in kit (as `CardHeader`, with no count) | board, council, health-compass, tracker | first |
| Collapsible | One panel that opens and closes from its heading. | `collapsible` | in kit | board, health-compass, music, visualizer-3d | first |
| SplitView | Main area and side list. The side closes in narrow windows. | `resizable` | in kit | tracker, visualizer-3d | first |
| ScrollArea | Scroll box with edge fades. Can follow the newest item. | `scroll-area` | missing | council | next |
| Accordion | Set of panels with one shared state and "expand all". | `accordion` | missing | health-compass | next |
| Separator | Thin line between groups. | `separator` | on Radix, must move | none | next |
| Carousel | One slide at a time, with swipe and dots. | `carousel` | missing | none | later |

- `council` scrolls to the last post with its own code. `ScrollArea` has `stickToEnd` and `ScrollAreaScrollToEnd` for this.

## Popups `page_parts.popups`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Tooltip | Names a control or shows cut text, in few words. | `tooltip` | in kit | ask, board, code-viewer, council, music, notes, tracker, visualizer-3d | first |
| Popover | Small box next to its trigger, with any content. | `popover` | in kit | codex-chess | next |
| HoverCard | More detail on hover, with no press. | `hover-card` | missing | tracker | next |
| Dialog | Modal box for one focused task. | `dialog` | in kit | none | later |
| ConfirmDialog | Modal question before a step that cannot be undone. | `alert-dialog` | missing | none | later |
| Drawer | Sheet that slides in from an edge. | `drawer` | missing | none | later |

- For `Tooltip`, "by hand" means the native `title` attribute. `code-viewer` also draws its own hint over a symbol (`cv-link`).

- UI SDK makes the HoverCard trigger a link. The tracker shows its box on a button row, so the fit needs a check (inferred).

## State `page_parts.state`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Alert | Message with a tone, optional buttons, and optional close. | markup only | in kit | ask, board, code-viewer, codex-chess, council, health-compass, mulla-daily, music, notes, tracker, visualizer-3d | first |
| StatusLine | One quiet line, such as "Saved". A screen reader hears it. | markup only | in kit | codex-chess, health-compass, music, notes, tracker | first |
| Empty | Icon, one line, and one action when there is nothing. | markup only | in kit | ask, board, canvas3d, council, notes, tracker, visualizer-3d | first |
| Skeleton | Grey shapes of the final layout while data loads. | markup only | in kit | board, canvas3d, music, portrait, tracker, visualizer-3d | first |
| Progress | How far a task is, or that it runs. | `progress` | on Radix, must move | health-compass | next |
| Spinner | Small turning mark for a short wait. | markup only | missing | none | next |
| Toast | Short message that goes away, with optional Undo. | `toast` | missing | none | later |

- `ui/alert.tsx` always sets `role="alert"`. A static note, such as the ten banners of `health-compass`, must not have it. The Alert also has no slot for buttons and no close.

- For `Skeleton`, only `board` draws bars (the CSS class `brne-skeleton`). The others show a "Loading" text.

## Facts `page_parts.facts`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Icon | One Lucide icon at text size, silent or with a label. | markup only | in kit | code-viewer, council, music, notes, tracker | first |
| Badge | Short word or count with a tone. | markup only | in kit | ask, board, council, health-compass, mulla-daily, tracker | first |
| StatusDot | Small coloured dot with a hidden word. Can pulse. | markup only | in kit | ask, board, council, music | first |
| Avatar | Mark or initials, colour, and name of a person or model. | `avatar` | in kit | board, council, tracker | first |
| TimeText | "3 min ago", a clock time, or a countdown. Updates itself. | markup only | in kit | board, council, music, tracker | first |
| KeyValue | Pairs of a small label and its value. | markup only | in kit | health-compass, tracker | first |
| Stat | Key number with label, unit, change, and note. Up to hero size. | markup only | in kit | health-compass | next |
| Meter | Value against its limit, as bar or ring. Warns when over. | `meter` | missing | health-compass | next |
| Kbd | Key cap, such as Command+Enter. | markup only | missing | none | next |

- `Icon` blocks others: the Button, the Empty, the ListRow, and the Menu need it. `lucide-react` is a dependency of the shell, but the page gates do not allow it and the shell does not export it. The tracker copied 34 Lucide shapes for this reason.

- `Badge` has no tones for success, warning, and info. `Alert` has them. Four widgets draw their own toned badges.

- **Meter and Progress are different.** Progress is a task that ends, or runs with no known end. Meter is a level, such as money spent of a budget. The ARIA roles differ too.

- For `Kbd`, `council`, `notes`, `tracker`, and `visualizer-3d` write their shortcuts as plain text. `formatShortcut` of the module `shortcuts` can format them.

## Records `page_parts.records`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| List | Stack of rows with thin lines, as a real list. | markup only | in kit | board, council, health-compass, music, tracker, visualizer-3d | first |
| ListRow | Leading mark, title, note, trailing slot. Optional press and selected state. | markup only | in kit | health-compass, tracker, visualizer-3d | first |
| Message | One post: author, time, text, quote, and actions. | markup only | in kit | board, council, tracker | first |
| Timeline | Dated events in order, such as a log. | `timeline` | missing | music | next |
| Tree | Items with children that open and close. | `tree` | missing | tracker | next |
| Kanban | Columns by status, each with a count and cards. | markup only | missing | tracker | next |
| Table | Rows and columns of values. Optional sort. | markup only | in kit | none | later |

- The catalog `Row` is a plain flex line. It has no title, note, or trailing slot, so it is not the `ListRow`.

- The Kanban of the tracker has no drag (no `onDrag` and no `draggable` in its code). At 320 points it can show one column at a time (inferred).

## Charts `page_parts.charts`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Sparkline | Tiny trend line with a dot on the last point. | markup only | missing | none | next |
| StackedBar | One bar cut into the parts of a whole. | markup only | missing | tracker | next |
| BarChart | Vertical bars to compare categories. | markup only | in kit (program only) | none | later |
| LineChart | Trend lines, with optional filled area. | markup only | in kit (program only) | none | later |
| BarList | Ranked rows, each with a bar behind its name. | markup only | missing | none | later |
| DonutChart | Shares of a whole as a ring. | markup only | missing | none | later |
| StatusStrip | Row of coloured blocks, one for each period. | markup only | missing | none | later |
| Waterfall | Start and length of nested steps on one time axis. | `waterfall` | missing | none | later |

- No agent widget draws a chart today. `Sparkline` is `next` because the look and feel review asks for it in small widgets.

- `ui/chart.tsx` gives the frame, the tooltip, and the legend around `recharts`. The bar and line renderers are in `charts-impl.tsx`, which the shell does not export.

## Content `page_parts.content`

| Component | What it does | UI SDK control | Today | Made by hand in | Order |
|---|---|---|---|---|---|
| Text | Text or heading in a few fixed sizes. | markup only | in kit | board, codex-chess, council, health-compass, mulla-daily, tracker | first |
| ClampedText | First lines of a text, with "Show more" when cut. | markup only | in kit | board, council | first |
| CodeEditor | Code with line numbers and colours. Read only or editable. | markup only (CodeMirror) | in kit | code-viewer, music | first |
| PlayerBar | Play, skip, scrub, time, and speed. Gives callbacks only. | `slider` | in kit | mulla-daily, visualizer-3d | first |
| Stage | Box for a canvas, with corner slots for tools and hints. | markup only | in kit | canvas3d, music, visualizer-3d | first |
| CodeBlock | Short static code with a copy button. No CodeMirror. | markup only | missing | tracker | next |
| Markdown | Agent text with headings, lists, links, and code. | markup only | missing | none | next |
| HighlightText | Marks each match of a search in a text. | markup only | missing | tracker | next |
| RichTextEditor | Formatted notes with a formatting bar. | markup only (Tiptap) | missing | notes | next |
| Image | Picture with caption, and a fallback when it fails. | markup only | missing | none | later |

- `Markdown` is `next` as a guess. `board` and `council` show posts of agents as plain text with line breaks, and agents often write Markdown.

- `CodeEditor` and `RichTextEditor` need a kit extra (`codemirror`, `tiptap`). They are heavy, so each needs its own lazy chunk (inferred, sizes not measured).

- `matchSegments` of the module `text-match` gives the parts for `HighlightText`.

## Parts in the kit that cannot do the job yet `page_parts.gaps`

These gaps explain why a page skips a part that exists. All verified by a read.

| Part | Gap |
|---|---|
| Dialog | The trigger takes text only. No `open` prop, so a form inside cannot close it after a save. |
| Popover | It takes a custom trigger, but has no `open` prop, so a pick inside cannot close it. |
| Select, Combobox, Slider | The visible label is required. A toolbar needs a hidden label. |
| Checkbox | The React file is the box only. The label row is in the catalog. |
| Alert | Always `role="alert"`. No buttons, no close. |
| BarChart, LineChart | Only OpenUI components. A page can not import them. `ui/chart.tsx` needs the kit extra `recharts`. |
| PlayerBar | The policy of a page has no `media-src`. Thus a page can play only a sound that it makes itself. |

## Not page-only `page_parts.not_page_only`

| Candidate | Type | Reason | Seen in |
|---|---|---|---|
| ActionButton | Calls a host action | Runs the action, shows its wait and its refusal. | ask, board, council, health-compass, music, tracker |
| ActionForm | Calls a host action | Sends the values, then clears or keeps the draft by the answer. `Composer` and `Field` are its page-only pieces. | ask, board, council, tracker |
| Host-bound value (`useChoice`) | Calls a host action | Holds the choice until the host answers (`ui_sdk.value`). | `library.tsx` |
| Draft with conflict check | Calls a host action | Compares the draft with the revision of the host. | health-compass, notes |
| Autosave | Calls a host action | Saves after a pause and handles "changed on disk". | notes |
| ExternalLink | Calls a host action | The page asks the host or the core to open a URL, file, or chat. | ask, mulla-daily, tracker |
| RefreshButton and source age | Calls a host action | Reads the sources again and shows how old each one is. | tracker |
| AudioClip | Calls a host action | The host fetches the slice of the mp3. `PlayerBar` is the page-only piece. | mulla-daily |
| Drawing board | Own host state | Records and sync are in the host (`parts/board/host.ts`). | code-viewer, portrait, the seed `canvas` |
| 3D scene | Own host state | The scene and the camera are in the host. `Stage` is the page-only piece. | canvas3d, visualizer-3d |
| Question inbox | Own host state | The queue of questions is in the host. `Question` is the page-only piece. | ask |
| Open files | Own host state | The host keeps the list, its order, and the names, and reads the files. `ClosableTabs` is the page-only piece: it reports a move or a new name. | code-viewer, notes |
| Post feed and ticket queue | Own host state | Claim, reply, and done are host actions. `Message` is the page-only piece. | board, council, smoke-queue |
| Kanban with drag that saves | Own host state | The new column must reach the host. | none |
| Timer that alerts | Own host state | The alarm must work with the window hidden. `TimeText` is the page-only piece. | none |
| Comment thread that stays | Own host state | It needs a store. The tracker uses `localStorage`, so agents cannot read it, on purpose. | tracker |

## Left out on purpose `page_parts.left_out`

| Candidate | Reason |
|---|---|
| IconButton, LinkButton, SplitButton | `Button` with a size or a variant, or `Button` + `Menu` |
| ButtonGroup | `Toolbar` or `SegmentedControl` |
| ToggleGroup | `ChipGroup` or `Toolbar` with `Toggle` |
| Callout, Banner, InlineError | `Alert` with a tone and a small size |
| Hero number, Delta, Ring, Countdown | Props of `Stat`, `Meter`, and `TimeText` |
| CountPill, Tag, Chip (static) | `Badge` |
| ContextMenu | `Menu` with a right-click trigger |
| DateRangePicker, DateInput | `DatePicker` |
| Label, Fieldset | Inside `Field` |
| TokenInput (chips inside running text) | `TagInput` or `MentionInput` covers the need in a small window |
| Direction | No widget needs right-to-left control |
| NativeSelect | `Select` |
| AreaChart, ComboChart | `LineChart` with a fill, or too wide for 320 points |
| MessageScroller | `ScrollArea` that follows the end |
| Attachment, Bubble, Marker | `ListRow`, `Message`, and `Separator` with a label |
| DataTable | `Table` with sort. More than that does not fit 320 points. |
| Checklist | `List` + `Checkbox` |
| Stack, Row, Grid, AspectRatio | One Tailwind class does it in React |
| Menubar, NavigationMenu, Sidebar | For sites and large apps, not small windows |
| PasswordInput, OTPInput | No widget asks for a secret, and a page should not |
| ImageCropper, Map, Video | No widget needs it |
| Preferences | The app owns the skin setting (`skins`) |
| Sheet | `Drawer` |
| Chess board, audio scope, 3D labels | One widget each, and no general use |
| Window controls, window title | The app draws them in the header above the page |
| `useShortcut`, reduced motion, page visible | Hooks, not components. But `code-viewer`, `notes`, and `tracker` add their own key listeners on the window, so a shared hook helps. |

## Sources `page_parts.sources`

- **Our code:** the five docs of the brief, each file of `components/`, `library.tsx`, `charts-impl.tsx`, the import list of `page-gate.ts`, and `library-guide.ts`. In `ui/`, 11 files in full, and the props of the five UI SDK parts. A read of part, or a search: `ui/chart.tsx`, the widget kit core, and the panel.

- **Widget pages:** the page code of `ask`, `board`, `code-viewer`, `council`, `mulla-daily`, `notes`, and `tracker` (view and comments) in full. For `health-compass`, `canvas3d`, `portrait`, `music`, and `visualizer-3d`, the parts that draw the UI. For `codex-chess`, the copy in commit `672675260a`.

- **Labelled data:** `hand-labels.jsonl`, `components.jsonl`, `summary.json`, and the README on `origin/2026-12-16`. The data has no `code-viewer` and no `notes`, so those two rest on my read alone. The spike named seven missing parts (textarea, field, tooltip, toggle group, collapsible, list row, icon). All seven are in the tables.

- **UI SDK:** `llms.txt` (the start and the index), `agents.md` (the start), and the start and the heading list of 48 pages in `docs/components/`. More of the pages for the button, combobox, hover card, listbox, meter, pagination, scroll area, segmented control, toast, and toggle. Not opened: the pages for the checkbox, dialog, popover, select, slider, and switch. The exports of each `dist/*.d.ts`.

- **Web, through a fetch tool that gives a summary:** for shadcn/ui, the list at `ui.shadcn.com/docs/components` (66 names), and the pages `item`, `questionnaire`, and `message-scroller`. For Base UI, the menu of `base-ui.com/react/overview/quick-start` (37 names). For Tremor, the menu of `tremor.so/docs/ui/accordion` and the page `docs/visualizations/tracker`. No other page.

## Not checked `page_parts.not_checked`

- No app, server, or build ran. Each claim about look, size, or fit at 320 by 300 points comes from code.

- No UI SDK control was run, except that the kit already uses five. The fit of `ClosableTabs`, `HoverCard`, and the calendar popup in a small window is open.

- The cost of each control in the start load of a page was not measured.

- The folders in `~/berberine-widgets/` were not compared with the builds that the app has installed. `health-compass` came from `~/health/health-compass/`, and `codex-chess` from a copy of 2026-12-15.

- The sound and drawing code of `music` and the 3D code of `visualizer-3d` and `canvas3d` were not read in full, because they draw no HTML part.

- Screen readers, IME input, and the two skins were not tested for any part.

- Whether the clipboard works in each widget window was not tested. `mulla-daily`, `health-compass`, and the panel use it.
