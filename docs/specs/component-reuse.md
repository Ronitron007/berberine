# Component reuse `component_reuse`

**Status: proposed on 2026-12-14.** This spec answers [Ronitron007/berberine#369](https://github.com/Ronitron007/berberine/issues/369). The audit `reuse_audit` (`docs/explore/widget-system/component-reuse-audit.md`) gives the data. The plan is `docs/plans/component-reuse.md`.

The spec has two parts, in the order of the issue:

- `component_reuse.use`: agents use the components that berberine supplies.

- `component_reuse.promote`: a component of one widget can become a shared component that other widgets use.

The issue says that reuse pays off only after agents use what exists. Thus `component_reuse.use` comes first.

## Direction `component_reuse.direction`

| Direction | Source |
|---|---|
| Audit which component sets an agent uses, and where it writes its own components in place of the supplied ones. | Issue #369, "Problem" |
| First make the supplied components easy to find and to use: guides, templates, gates, and ergonomics. | Issue #369, "Direction" |
| Plan a path to promote a component of one widget into a shared set for other widgets. | Issue #369, "Direction" |

## Earlier decisions that this spec keeps `component_reuse.fit`

- The parts route is advice, not a rule. No page gate refuses or warns for another UI library (`ui_sdk.decisions`) or for the design (`design.agents`). This spec adds no gate on raw controls.

- The parts library is the one component library (`ui_sdk.decisions`). A promoted component builds on the parts. It is not a second library.

- A page holds its own copy of each package that it imports, so a kit change does not break a built page (`kit.packaging`). A shared component follows the same rule.

- An agent asks, and the operator answers in the app, before a profile gets a new package (`grants.direction`). A shared component follows the same rule.

- At first, only the operator publishes widgets to other people (`widget_store.direction`). Thus this spec shares components only inside one profile. The store can carry them later.

## Use what exists `component_reuse.use`

The audit found that each page uses 0 shell parts (`reuse_audit.counts`). The causes are the guide, the template, and missing pieces (`reuse_audit.findings`). Each rule below removes one cause.

### The guide `component_reuse.use.guide`

- Ship the guide text of `ui_sdk.guide` and `design.agents` as one unit now. Do not wait for `ui_sdk.existing` and `ui_sdk.main_panel`. The guide names parts that exist today. When a later unit moves a part to UI SDK, its import path stays the same.

- The library guide lists each file of `berberine/shell/src/ui/`, with its exports and one line that says what it is for.

- `widget_guide` with the mode `library` and the argument `parts`, such as `["stat", "list"]`, gives the props of those files. It takes 1 to 20 names. The props of all files do not fit in one guide.

- `berberine/shell/scripts/parts.ts` makes both from the files at the build. Thus they can not drift.

- The example of "Define a component" composes shell parts. For example, it renders `Badge` of `ui/badge.tsx` and `Button` of `ui/button.tsx` in place of a raw `<p>`.

- The guide adds one short section, "Build a whole app on a page". It says that one own component for the whole widget is fine. It tells the agent to build the controls of that component from the parts.

- The library guide has at most 8,000 characters without the list of the parts (`agent_library.guide.text`). On 2026-12-17 it has 7,999 without the list and 12,625 with it. Thus new text must take the place of old text.

- The four rules of `design.agents` are not in the guide yet. They name glass classes that `glass.css` does not have. The unit that adds the classes adds the rules.

### The template `component_reuse.use.template`

- The example component `Note` of `library_template` renders the shell part `Badge` and a shell part `Button` with an action. It draws no raw control.

- The page template installs with 0 warnings. The checks of `DSH_SMOKE_UISDK=1` for a page from `library_template` stay green.

### The action-call helper `component_reuse.use.call`

- `@berberine/widget-kit` exports `CallProvider` and `useCall`. The code moves from `berberine/shell/src/main-widget/call.tsx`. The main panel imports it from the widget kit.

- `useCall()` gives `call(action, args)`. The answer never throws. It is `{ ok: true, result }`, or `{ ok: false, message, code?, nextStep? }`.

- The core wraps each page in `CallProvider`, so the template child does not change. The library guide shows one control that calls an action and shows its refusal.

- A result with `ok: false` and a `message` is a refusal, also with no `code`.

- `@berberine/widget-kit` is already an allowed page import. Thus the page gates do not change.

### Icons `component_reuse.use.icons`

- The shell exports the icons of `lucide-react` as `@berberine/shell/ui/icons.tsx`. The file re-exports the package, so a page build keeps only the icons that the page imports (inferred, the unit checks it).

- `@berberine/shell/ui/*` is an allowed import, so the page gates do not change. `lucide-react` is a dependency of the shell, so the kit core does not change.

- The library guide names the path and the Lucide name list (`lucide.dev/icons`). The field `window.icon` already uses Lucide names.

### Missing parts `component_reuse.use.parts`

- The shell adds `ui/textarea.tsx`, a multi-line text field with the look of `ui/input.tsx`.

- Since 2026-12-18, `kit_in_programs` replaces the next rule: each component of the kit gets an entry.

- The catalog `shadcn-widgets@1` adds the entries `Textarea`, `Switch`, and `Tabs`. The parts `ui/switch.tsx` and `ui/tabs.tsx` exist, and the main panel uses them. An added entry does not break a program, so the catalog id stays `shadcn-widgets@1`.

### Measure `component_reuse.use.measure`

- A script `tools/parts-usage.mjs` makes the table of `reuse_audit.counts` for each widget folder that it gets. It counts the own components, the base set, the catalog parts in the program, the shell part imports, the raw controls, and the lines of `styles.css`.

- With no argument, it reads each folder of `~/berberine-widgets/`. It prints a table, or JSON with `--json`.

- The next audit is one run of the script. The goal of `component_reuse.use` is met when new widgets import shell parts for their controls. The script shows it.

## Promote a component `component_reuse.promote`

### Tiers `component_reuse.promote.tiers`

| Tier | Where it lives | Who adds a component | Who can use it |
|---|---|---|---|
| local | `page/` of one widget | The agent of the widget | That widget |
| shared | The shared set of the profile, `$BERBERINE_HOME/berberine/components/<name>/` | An agent asks, and the operator allows it in the app | Each widget of the profile |
| shipped | `berberine/shell` or `berberine/widget-kit` in this repository | The operator, through a PR and an app release | Each widget of each profile |

The audit candidates of `reuse_audit.candidates` go to the tier in their row. The action-call helper and the icons go straight to the shipped tier in `component_reuse.use`.

### A shared component `component_reuse.promote.item`

A shared component is one folder:

```
$BERBERINE_HOME/berberine/components/<name>/
  current -> versions/<n>
  versions/<n>/
    item.json
    <source files>
```

`item.json` has these fields. The shape follows `registry-item.json` of shadcn (research in `component_reuse.research`).

| Field | Meaning |
|---|---|
| `name` | Lowercase letters, digits, and `-`. One name for one component in the profile. |
| `version` | The number `<n>`. Each promotion of a new version adds one. |
| `description` | One or two sentences for the guide. |
| `files` | The source files, relative to the folder. One of them is `index.tsx`, the entry. |
| `exports` | The names that `index.tsx` exports. A name can be a React component or an OpenUI component of `defineComponent`. |
| `dependencies` | The kit extras that the files import. Each one must be in the kit at promotion time. |
| `components` | The other shared components that the files import, by name. |
| `from` | The slug and the source folder of the widget that promoted it. |

### Use a shared component `component_reuse.promote.import`

- A page imports a shared component as `@shared/<name>`. The page gates resolve the path to `components/<name>/current/index.tsx` at the time of the build. Each page build holds its own copy, as with a kit extra.

- The type gate resolves `@shared/*` through `paths` of its `tsconfig`. The build gate resolves it through an alias of Vite.

- The name of a page build hashes the version of each shared component that the page imports, as it hashes the kit version (`kit.gates`). Thus a new version builds the page again only at its next install.

- A page adds an OpenUI component of a shared component to its catalog with `widgetLibrary.extend`. The catalog id stays the id of the page.

### The promotion `component_reuse.promote.flow`

1. The agent calls `component_promote` with `slug`, `name`, `files` (paths in the `page/` folder of the widget), `description`, and `reason`.

2. The host copies the files into a temporary folder, and writes `item.json`.

3. The host runs the gates on the component alone: the import list, the type gate, and a build of a test page that imports each export.

4. When a gate fails, the tool gives `gate-failed` with the diagnostics and a next step. Nothing is stored.

5. When the gates pass, the host makes a request of the kind `component`. The operator sees a card in the section "Requests" of the Widgets tab, as for `kit_request` (`grants.card`). The card shows the name, the description, the widget, the files with their line counts, and the imports.

6. After Allow, the host stores the folder as the next version, and moves `current`.

7. The tool answers as `kit_request` answers. It can wait, or the agent can call it again with the `id` of the request (`grants.tools.wait`).

- A promotion does not change the widget that promoted it. The agent changes its page to import `@shared/<name>`, and installs the widget again.

- The operator can remove a shared component in the Settings tab, under Advanced. A page that imports it keeps its built copy. Its next install fails the type gate and names the missing component.

### Discovery `component_reuse.promote.discover`

- `component_list` of the mode `library` gives each shared component: its name, version, description, exports, and the widget that promoted it.

- The library guide names `component_list` in its step list, before the step "Add your components".

- `library_template` lists the shared components of the profile in a comment at the top of the example `library.tsx` (inferred to help, the measure of `component_reuse.use.measure` checks it).

### What this part does not do `component_reuse.promote.not`

- No share between profiles or between people. The widget store carries that later (`widget_store.direction`).

- No npm publish and no network. The shared set is a folder in the profile, as the kit is.

- No auto-promotion. An agent asks for each promotion, and the operator answers.

## Research `component_reuse.research`

The session scratchpad holds the full notes of the Look Before You Build rule. The summary:

| Prior art | What this spec takes |
|---|---|
| shadcn registry, CLI 3 (`registry-item.json`, `registryDependencies`, namespaces) | The item manifest, and the copy-in model: the user of a component gets its source at build time. |
| Design system tiers (EightShapes, Telus Allium, Carbon) | The ladder local, shared, shipped. A component moves up when more than one product uses it, and a core owner reviews it. |
| OpenUI `library.extend` | A page adds a shared OpenUI component to its own catalog. No new catalog mechanism. |
| `kit` | One folder in the profile, versions, and a copy in each page build. |
| `grants` | The request, the card, the wait, and the answers. |

Rejected:

- npm publish or Bit: they need the network and an account. The kit is offline first.

- Import at run time from another widget origin: each widget has its own origin, and its policy refuses scripts of another origin (`agent_library.serving`). A copy at build time fits the page gates.

## Open points `component_reuse.open`

- `component_reuse.open.approval`: this spec derives the Allow of the operator for each promotion from `grants.direction`. The operator can choose a setting that lets agents promote with no card.

- `component_reuse.open.grants_order`: `component_reuse.promote.flow` uses the request service of `grants`. The spec `grants` is proposed, not built. Thus the units of `component_reuse.promote` wait for `grants.requests`.
