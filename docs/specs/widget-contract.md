# Widget contract `contract`

This spec changes what an agent learns about a widget before it uses the widget. The operator gave the direction on the voice call of 2026-12-22, during the LLD practice on feature request 4, widget memory. The notes of that call are in `~/berberine-widgets/widget-contract-notes.md`.

## Terms `contract.terms`

- **Contract:** what an agent must know to use a widget correctly. It is the purpose of the widget, and for each action the description, the args type, the output type, and the kind.

- **State:** the data of a widget at one rev. The state changes with each write. The contract changes only when the code of the widget changes.

- **Note:** one short text about how to use one widget. An agent writes it after it used the widget. The host keeps it.

- **Author:** the agent that writes the code of a widget.

## The problem `contract.problem`

An agent that never saw a widget must learn three things: what the widget is for, how to call each action, and what each action gives back. Today it learns none of them well. These facts are verified, read on `origin/main` at `5a72cfa7b8`:

- No field says what a widget is for. `WidgetDef` has `slug` and `title`, and no purpose.

- An action has no description. `WidgetAction` has `name`, `kind`, `args`, and `timeoutMs`. The only words come from `.describe()` on the zod fields of `args`, which an author can leave out.

- No action declares its output. `WidgetAction.handler` returns `unknown` (`berberine/mcp/widget/widget.d.ts`). An agent learns the output only after it calls the action.

- `widget_describe` gives the full state with the contract. For the sync widget (`handoff`) the answer is about 3,500 tokens, mostly state (inferred, from the size of the JSON). An agent pays for the state also when it asks only how to use the widget.

- What an agent learns while it uses a widget is lost at the end of its chat. The next agent starts from zero.

## The rule for authors `contract.author_rule`

The author writes one line for the widget and one line for each action. The code gives the rest: the args type, the output type, and the kind. The type checker enforces each part. Nothing asks the author for more prose, because prose that a model writes by hand is slow and drifts from the code.

## What changes `contract.changes`

### Purpose line `contract.about`

- `WidgetDef` gets a field `about`: one line that says what the widget is for and when to use it. It is required, 1 to 300 characters.

- `widget_describe` gives `about`.

### Action description `contract.description`

- `WidgetAction` gets a field `description`: one line that says what the action does. When two actions look alike, such as `setDone` and `tick` of the sync widget, each line says what makes it different. It is required, 1 to 300 characters.

- `widget_describe` gives `description` for each action.

### Output type `contract.returns`

- The install gates read the TypeScript return type of each `handler` and make a JSON Schema from it. A `Promise` gives the type that it resolves to. The author writes no output schema.

- `widget_describe` gives this schema as `returns` for each action, next to `args`.

- The gates refuse a handler whose return type is `unknown` or `any`, or holds `unknown` or `any`. The answer of the install names the action and the field.

- The plan picks the tool that reads the type, after the research of `contract.plan.research`.

### Describe gives the contract only `contract.describe`

- `widget_describe` gives the contract and no state: `slug`, `title`, `about`, `programRev`, `catalog`, `subscriptions`, `actions`, `source`, `notes`, and `hint`.

- It no longer gives `rev` or `state`.

- Since 2026-12-23, an action that is only for the page has no `args` and no `returns` (`agent_fixes.describe`).

### Changes gives the state `contract.changes_tool`

- `widget_changes` keeps its name and its log of changes. It gets an optional `slug`.

- With `slug` and no `since`, it gives the full state of that widget: `slug`, `rev`, `state`, and a `cursor` for later calls.

- With `since`, it gives the changes after that cursor, as today. With `slug` too, it gives only the changes of that widget.

- With neither, it gives a cursor for now, as today.

### `widget_call` stays `contract.call`

- `widget_call` keeps its name. It runs any action: a query or a mutation. Thus a shared query such as `brief` is a call, like any other action.

- An earlier proposal renamed `widget_call` to `widget_set` and `widget_changes` to `widget_get`. The operator dropped it on the same call. The canvas board "What an agent sees in berberine" shows the old proposal, and the unit `contract.describe` updates it.

### Notes `contract.notes`

- The host keeps the notes of each widget, in the widget storage, filed under the slug. A widget has no code for notes.

- A new tool `widget_memory` changes the notes. It takes `slug` and one operation: `add` with `text`, `edit` with `id` and `text`, or `remove` with `id`. An edit and a remove are needed, because a wrong note misleads each later agent.

- `widget_describe` gives the notes of the widget in `notes`: `id`, `text`, `by`, and `at` for each note. No other tool reads them.

- A note has 1 to 300 characters. A widget has at most 20 notes. At the limit, an `add` is refused with a next step that says to edit or remove a note.

- The notes stay through a reinstall, Turn off and Turn on, and an agent `widget_remove`. Only the Remove of `main` deletes them, as for the window data (`window_manager.data`).

- `widget_memory` is in a new gated mode, `memory`, with the setting `modes.memory`. The operator asked to add nothing more to `interact`.

## Widgets that exist `contract.existing`

- A widget that is installed now keeps running. The host still registers a definition with no `about` or no `description`. `widget_describe` then gives `about: null` or `description: null`, and the field `gaps`, which names each missing part.

- Only the gates of `widget_install` and `widget_reload` refuse a missing part. Thus the next change of a widget adds its lines.

- Reload in the panel is an act of the operator, and the operator can not fix the source. Thus the action `reload` of `main` gives a warning for a missing `about` or `description`, and for a result type that the gate `output` refuses. The widget installs. `gaps` names each missing line, and `returns` of each refused action is null. Each other failure of a gate still refuses.

- A seed widget that the app installed before this spec installs again at the next host start, one time, because its install record has no source hash (`canvas.ship.update`). A seed widget that the operator removed stays removed.

- The built-in widgets `sample`, `canvas`, and `main` get their lines in the unit `contract.text`.

## What this spec does not cover `contract.out`

- **Permissions:** one tool, `widget_call`, runs reads and writes. A host that asks the user for each tool name cannot tell them apart. The operator accepted this on the call.

- **Declared errors:** the output type of an action can hold its error cases. This spec adds no other list of errors.

- **Notes in the main panel:** the operator cannot yet see or edit notes in the panel. An agent changes them when the operator asks.

- **The type rule:** the lint rule against `any`, `as unknown as`, and the like is the rulebook rule `typed_contract`, Spec Board item 40.

## Checks `contract.checks`

- An install of a widget with no `about`, or an action with no `description`, is refused with a next step that names the field.

- An install of a handler that returns `unknown` is refused with a next step that names the action.

- `widget_describe` of the sync widget gives no `state` and no `rev`, and gives `about`, each `description`, and each `returns`.

- `widget_changes` with `slug` and no `since` gives the state and the rev of that widget.

- An `add`, an `edit`, and a `remove` of `widget_memory` each show in the next `widget_describe`. The notes stay through a reinstall and an agent `widget_remove`, and the Remove of `main` deletes them.

- A widget that was installed before this spec still runs, and `widget_describe` names its gaps.

- A fresh agent that reads only `widget_describe` of the sync widget uses `setDone` and `tick` correctly. The operator runs this check by hand.

## Plan `contract.plan`

The plan is `docs/plans/widget-contract.md`. Each unit is one PR.
