# UI SDK under OpenUI `ui_sdk`

This spec puts the controls of Vercel UI SDK under the OpenUI program layer. The operator decided this direction on 2026-12-01 (`widget.ui_sdk_under_openui`). The spike `ui_sdk_spike.openui` tested one control, a Select, in the app (`docs/explore/widget-system/ui-sdk-spike.md`). This spec uses the results of that spike.

## Terms `ui_sdk.terms`

| Term | Meaning |
|---|---|
| UI SDK | The packages `@ui-sdk/core` and `@ui-sdk/react` of Vercel Labs. They give the behavior of a control: the keys, the focus, the popups, and the ARIA roles. They give no look. |
| part | One React component in `deepwidgets/shell/src/ui/`. An agent page imports it as `@deepwidgets/shell/ui/<name>.tsx`. |
| parts library | All the parts. It is the one component library of the widget pages and of the main panel. |
| control part | A part for a new control of this spec: the Select, the Combobox, the Slider, the Dialog, or the Popover. |
| catalog entry | An OpenUI component of the catalog `shadcn-widgets@1`, made with `defineComponent` in `deepwidgets/shell/src/library.tsx`. A program uses it by its name. |
| main panel | The page of the main widget in the menu bar panel. Its code is in `deepwidgets/shell/src/main-widget/`, and its catalog is `deepwidgets-main@1`. |
| start load | The files that the built `index.html` of a page names. The spike measured the size of a page in this way. |

## Decisions `ui_sdk.decisions`

The operator decided these points on 2026-12-01:

- OpenUI stays the program layer. UI SDK gives the behavior of the controls under it (`widget.ui_sdk_under_openui`).

- The parts library is the one component library. Each part with behavior uses UI SDK for that behavior.

- The main panel uses the same parts as the widget pages.

- The UI SDK route is advised for agents, not required. The reasons are these: the widgets look and act the same, there are fewer bugs, and there is less code to write.

- No page gate warns about another UI library, and no page gate refuses one.

- The units come in this order: `ui_sdk.select`, `ui_sdk.controls`, `ui_sdk.existing`, `ui_sdk.main_panel`, and `ui_sdk.guide`.

## Placement `ui_sdk.placement`

- UI SDK is a dependency of `@deepwidgets/shell` only. It is not a core package of the kit. The page template and the guides reach it only through the parts and the shell library.

- This placement keeps one copy of each UI SDK package in a page. It needs no change to the page gates, and it keeps the beta API away from agent code. A build and a run verified these results (`ui_sdk_spike.openui.placement`). A kit extra of UI SDK gave a second copy.

- `scripts/deepwidgets-packages.mjs` unpacks the dependencies of the shell into `app.asar.unpacked`. Thus the packaged app gets `@ui-sdk/*` with no change (inferred from a read). The check of `ui_sdk.select` proves it.

## Version `ui_sdk.version`

- The shell pins one exact version, the same for both packages. `ui_sdk.select` pins `0.1.0-beta.20`, the version that the spike verified.

- A move to another version is its own change. That change runs the checks of each unit that has landed.

- The release hold of 24 hours (`minimumReleaseAge` 1440) stays. pnpm 11 can add a new beta to `minimumReleaseAgeExclude` with no prompt (verified, `ui_sdk_spike.openui.setup`). Remove such a change before a commit.

## The surface of a part `ui_sdk.surface`

- Each part has props of deepWidgets, and it exposes no type of UI SDK. Thus a beta change stays inside the file of the part.

- A part does not expose these items of UI SDK (`ui_sdk_spike.openui.surface`):

  - the sub-parts, such as `SelectTrigger`, and their `render` prop

  - the change details `reason`, `source`, and `cancel()`

  - the controllers, such as `createSelectController()`

  - `ListData`, with its groups and separators

  - the place props, such as `side`, `align`, `collisionPadding`, and `container`

  - `presentation`, `modal`, `virtualFocus`, `keepMounted`, and `dismissible`

  - the names of `data-slot`, the state attributes, and the CSS variables, such as `--anchor-width`

- Each part has a `data-dw` name on its outer element. A part with a trigger or a popup also puts a name on them, for example `select-trigger` and `select-content`. The checks and the agent styles find a part by these names.

- A part keeps the behavior of UI SDK, and it does not change the keys or the focus. UI SDK is in the shell for its behavior. A part that changes that behavior adds a second behavior to test and to keep. The spike found two results of this rule (verified):

  - A letter key on a closed Select with focus chooses the first item with that letter, and the action runs.

  - After a press outside an open list, or a blur of the window, the focus goes to `body`.

## Theme `ui_sdk.theme`

- Each part uses Tailwind classes on the token map of `page.css`, as the other parts do. The shell does not import `@ui-sdk/core/web.css`.

- `@layer ui-sdk` comes before the layers of the page, as the docs of UI SDK tell. In `page.css`, it comes after `dw-core`.

## The value rule `ui_sdk.value`

A host write over `widget_call` cannot reach a `$variable` (verified, `ui_sdk_spike.openui.binding`). Only an action can copy a Query field into a `$variable`, and no action runs at a host write. Also, a `Mutation` reads its arguments from the store of the page. Thus only a `$variable` can carry a choice to a `Mutation`. For these reasons, the catalog entry of a control has two value props:

- `value` is what the control shows. It is a Query field for host state, or a `$variable` for page state, such as a filter.

- `choice` is a `$variable`. The control writes the new value into it before `action` runs, and the `Mutation` reads it.

This is the pattern for host state:

```
root = Card([Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone)])
$tone = null
s = Query("get", {}, {tone: "neutral"})
setTone = Mutation("setTone", {tone: $tone})
tones = [{value: "neutral", label: "Neutral"}, {value: "warm", label: "Warm"}]
```

- A Query field changes only when the host answers. Thus a control shows the choice until the Query field changes, or for 1.5 s after the action ends.

- The action runs one time for each change that the user commits. For a Slider, the commit is the end of a drag or of a key press. Each run is one `Mutation` on the host. A run at each move of the thumb sends many writes to the host.

## Lazy load `ui_sdk.lazy`

- The shell library loads each control part in a lazy chunk, as it loads the charts (`LazyBar` in `library.tsx`). The library does not import a control part at its top.

- Thus a page that uses no control part loads no control part at the start. The spike put the Select at the top of the library. Then each page that extends the library grew by 156.7 KB (56.8 KB gzip), also with no Select (verified, `ui_sdk_spike.openui.size`).

- An agent page that imports a control part directly loads it at the start. That is the choice of the page.

- The parts of `ui_sdk.existing` are in almost all pages. A lazy Button shows after the rest of the page. Thus these parts load at the start. Their cost is the open point `ui_sdk.open.start_load`.

## The agent bridge `ui_sdk.agent_bridge`

- No part mounts `createAgent()`, and no part sets a `data-agent-*` attribute. The bridge waits until it is stable (`widget.ui_sdk_under_openui`). The spike found two defects of beta.19, `agent_bridge.modal_gap` and `agent_bridge.tab_reset` (`ui_sdk_spike.agent`).

- An agent operates a widget through the actions of the widget, as before.

## The Select `ui_sdk.select`

- The part is `deepwidgets/shell/src/ui/select.tsx`, and it exports `Select`. It comes from the spike file `ui-sdk-select.tsx` on the branch `rohan/ui-sdk-under-openui` at `9de60da0c8`. At the end of this spec, each part uses UI SDK. Thus the file name has no prefix.

- These are the props: `label: string`, `options: { value, label, disabled? }[]`, `value: string | null`, `onValueChange(value: string)`, `placeholder?`, `disabled?`, and `className?` for the layout of the outer element. `onValueChange` never gives `null`.

- The `data-dw` names are `select`, `select-trigger`, `select-value`, and `select-content`.

- The catalog entry is `Select(label, options, value?, action?, choice?)` in `shadcn-widgets@1`. An item of `options` is a string or a `{value, label}` object.

- The prompt of `lang-core` adds the sections "Interactive Filters" and "Forms" to the guide of `shadcn-widgets@1`. These sections teach `Select("dateRange", [SelectItem(...)], null, null, $dateRange)`, `FormControl`, and `Form` (verified, `ui_sdk_spike.openui.facts`). The catalog has none of these on `main`. `scripts/guide.ts` changes both sections through `EDITS`, so that they teach the catalog Select and the value rule.

- The catalog keeps its own signature, and does not take the signature of `lang-core`. The Checkbox of the catalog already takes an action, as the Select does. Also, the two sections name `FormControl` and `Form`, so they need an edit in all cases.

## The new controls `ui_sdk.controls`

OpenUI programs have no Combobox, Slider, Dialog, or Popover today. This part adds one control part and one catalog entry for each of them.

| Control | What it does |
|---|---|
| Combobox | A Select with a text field that filters the options |
| Slider | A number in a range, with a thumb |
| Dialog | A modal box that a button opens. Its children are program nodes. |
| Popover | A small box next to its trigger. Its children are program nodes. |

- Each control obeys `ui_sdk.surface`, `ui_sdk.theme`, `ui_sdk.lazy`, and `ui_sdk.agent_bridge`. The Combobox and the Slider also obey `ui_sdk.value`.

- The task file of `ui_sdk.controls` gives the catalog signature of each control.

- Each popup stays in a widget window of 320 by 300 points. It scrolls, or it opens on the side that has space. Escape closes it, and the focus goes back to its trigger. The spike verified this for a Select, a Dialog, and a Popover (`ui_sdk_spike.popups`).

## The parts that exist `ui_sdk.existing`

- These parts move onto UI SDK: the Button, the Checkbox, the Input, the Switch, the Tabs, the Progress, and the Separator. On `main`, the Checkbox, the Switch, the Tabs, the Progress, and the Separator use Radix behavior packages. The Button and the Badge use `@radix-ui/react-slot` for the prop `asChild` (verified by a read).

- After this part, no part uses `@radix-ui/react-checkbox`, `@radix-ui/react-progress`, `@radix-ui/react-separator`, `@radix-ui/react-switch`, or `@radix-ui/react-tabs`. `@radix-ui/react-slot` can stay for `asChild`.

- Each part keeps each prop that it has on `main`. Thus a page that passes the type gate on `main` also passes it after the move. A built page keeps its build until its next install (`kit.gates`).

- The Alert, the Badge, the Card, the Chart, and the Table have no behavior of their own. They keep their markup.

## The main panel `ui_sdk.main_panel`

- The main panel shows each control through a part. It has no `<button>`, `<input>`, `<select>`, or `<textarea>` element of its own. It imports no `@radix-ui/*` package and no `@ui-sdk/*` package.

- On `main`, the panel uses the Button, the Input, the Switch, and the Tabs of the parts library (verified by a read). Two `<button>` elements in `widget-row.tsx` open and close a section: `program-toggle` and `row-toggle`. A new part, the Collapsible, takes their place. It uses `collapsible` of UI SDK.

## The advised route `ui_sdk.guide`

- The guide of `widget_guide` advises an agent to build each new part of its page from the parts library. The library guide of `library_template` gives the same advice. Both guides give the three reasons of `ui_sdk.decisions`.

- The library guide lists each part of `deepwidgets/shell/src/ui/`, with its import path. The guide makes the list from the files, so the list cannot drift.

- An agent can still write its own part, or add another UI library as a kit extra. The page gates do not change. A kit extra is an allowed page import, so the gates give no warning for it (`kit.gates`).

## Open points `ui_sdk.open`

- `ui_sdk.open.start_load`: the parts of `ui_sdk.existing` put UI SDK in the start load of each page. The spike measured only the Select, at 56.4 KB gzip. On 2026-12-03 the operator named the reference: the page of the widget `canvas` (spec `canvas`), when it lands. Before `ui_sdk.existing` starts, an agent measures the start load of the `canvas` page and the cost of these parts. The budget of the check of `ui_sdk.existing` is the start load of the `canvas` page.

- `ui_sdk.open.version`: the move from `0.1.0-beta.20` to a newer beta. The operator decides when.

## Later `ui_sdk.later`

- The agent bridge `createAgent()`, when it is stable (`ui_sdk.agent_bridge`)

- A test with a screen reader, IME input, dark mode, and reduced motion. The spike tested none of them (`ui_sdk_spike.openui.limits`).
