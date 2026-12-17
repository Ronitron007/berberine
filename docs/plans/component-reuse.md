# Plan for component reuse `component_reuse.plan`

This plan implements `docs/specs/component-reuse.md`. The process is `widget_mvp.plan.process`. Each unit is one PR with a check that can fail.

## Order `component_reuse.plan.order`

- The units of `component_reuse.use` come first, in this order: `reuse.measure`, `reuse.guide`, `reuse.template`, `reuse.call`, `reuse.icons`, and `reuse.parts`.

- `reuse.guide` takes the place of the units `ui_sdk.guide` and `design.guide`, for their guide text only. The checks of `design.guide` on the look of the template (`tools/design-stack.mjs`, `tools/design-contrast.mjs`) stay with `design.guide`.

- `reuse.audit_again` runs after the first new agent widget that an agent makes with the new guide. It needs no code.

- The units of `component_reuse.promote` wait for `grants.requests` and for the direction of the operator on `component_reuse.open.approval`.

## State `component_reuse.plan.state`

On 2026-12-17:

- `reuse.guide` and `reuse.icons` landed as units of `kit_components.plan`.

- `reuse.call` landed in [Ronitron007/berberine#455](https://github.com/Ronitron007/berberine/pull/455). It did not need `reuse.template`.

- The Textarea of `reuse.parts` landed as a file of `ui/`. The three catalog entries of `reuse.parts` moved to `kit_in_programs.plan` on 2026-12-18.

- `reuse.template` is open. Its example still draws a raw `<p>`.

## Units `component_reuse.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `reuse.measure` | `component_reuse.use.measure`: `tools/parts-usage.mjs` | `node --test tools/parts-usage.test.mjs` runs the script on fixture folders in `tools/fixtures/parts-usage/`. One fixture has no page and a program with catalog parts. One has a page with raw controls and `createLibrary`. One imports two shell parts. The output must give the counts of each fixture. | Count `<button` only in `library.tsx`. Then the fixture with a `<button>` in a second file fails. | none |
| `reuse.guide` | `component_reuse.use.guide`, and the guide text of `ui_sdk.guide` and `design.agents` | The typecheck and the lint pass. `tools/widgets-mcp.mjs` checks the library guide. It must list each file of `berberine/shell/src/ui/` with its import path, and the example of "Define a component" must import a shell part. The guide must give the three reasons of `ui_sdk.decisions`, the four rules of `design.agents`, and the section "Build a whole app on a page". It must be at most 8,000 characters without the list. | Write the list of parts by hand, and then add a part file. Then the guide does not list the new file, and the check fails. | `reuse.measure` |
| `reuse.template` | `component_reuse.use.template` | `tools/widgets-create.mjs` with the desktop part passes. The page of the template installs with 0 warnings. `tools/parts-usage.mjs` on the template folder gives at least 2 shell part imports and 0 raw controls. `DSH_SMOKE_UISDK=1` passes. | Put back the raw `<p>` of `Note`. Then the count of shell part imports is below 2, and the check fails. | `reuse.guide` |
| `reuse.call` | `component_reuse.use.call` | The typecheck and the lint pass. `tools/widget-kit-imports.mjs` passes. A new spec of `berberine/widget-kit` checks `useCall()` with a stub tool provider: a result, a refusal with `code` and `nextStep`, a thrown error, and no host. Each answer must have its shape, and no call may throw. `DSH_SMOKE_MAIN=1` passes, because the main panel uses the moved helper. A page fixture of `tools/fixtures/page-widget.mjs` uses `useCall` and passes the page gates. | Let `useCall` throw on a refusal. Then the spec fails. | `reuse.template` |
| `reuse.icons` | `component_reuse.use.icons` | The typecheck and the lint pass. A page fixture that imports two icons from `@berberine/shell/ui/icons.tsx` passes the page gates with 0 warnings. `tools/ui-sdk-load.mjs` also builds that fixture. Its output must hold at most the two icons it imports, and its start load must stay in the budget of `ui_sdk.open.start_load`. | Re-export the whole icon set as one object. Then the build holds each icon, and the check fails. | `reuse.guide` |
| `reuse.parts` | `component_reuse.use.parts` | The install, the builds, the typecheck, and the lint pass. The specs of the shell render the Textarea, the Switch entry, and the Tabs entry in jsdom. Space must toggle the Switch, and the arrow keys must move between the Tabs. `DSH_SMOKE_UISDK=1` installs a program with the three entries in the shared shell and on a page from `library_template`. A `widget_call` write must show in each one within 1 s. The catalog guide lists the three entries. | Leave `Switch` out of the list of `createLibrary`. Then the program fails, and the check fails. | `reuse.guide` |
| `reuse.audit_again` | A new run of `tools/parts-usage.mjs`, written into `docs/explore/widget-system/component-reuse-audit.md` as a second table | The new widget imports at least one shell part. If it does not, the docs PR records why from the transcript of the agent. | none, a docs unit | `reuse.parts`, and one new agent widget |
| `reuse.shared` | `component_reuse.promote.item` and `component_reuse.promote.import`: the shared folder, `item.json`, and `@shared/*` in the page gates | A new script `tools/shared-components.mjs` with a CLI host and a new `DSH_HOME` writes one shared component by hand. A page that imports it passes the page gates. The build name changes when the version changes, and stays the same when nothing changes. A page that imports a missing name fails the type gate with that name. | Leave the shared versions out of the build hash. Then the page does not build again, and the check fails. | `grants.requests`, `component_reuse.open.approval` |
| `reuse.promote` | `component_reuse.promote.flow`: `component_promote`, the request kind `component`, and its card | `tools/widgets-mcp.mjs` gets the cases: a promotion that fails a gate stores nothing, Deny gives `denied`, and Allow stores version 1 and then version 2. `DSH_SMOKE_MAIN=1` gets steps: the card shows the name, the files, and the imports, and Allow stores the component. | Store the folder before the Allow. Then the case of Deny finds a stored folder, and the check fails. | `reuse.shared` |
| `reuse.discover` | `component_reuse.promote.discover`: `component_list`, the guide step, and the comment of `library_template` | `tools/widgets-mcp.mjs` checks that `component_list` gives each stored component with its fields, and that the library guide names the tool. | Leave the field `exports` out of the answer. Then the check fails. | `reuse.promote` |

## Process notes `component_reuse.plan.notes`

- The units `reuse.guide`, `reuse.template`, `reuse.call`, `reuse.icons`, and `reuse.parts` touch `berberine/mcp` or `berberine/shell`. Each brief lists `tools/widgets-install-replay.mjs` and `tools/widgets-create.mjs` in its checks.

- Each unit that starts the app follows the `smoke-queue` rule of `head.commands`.
