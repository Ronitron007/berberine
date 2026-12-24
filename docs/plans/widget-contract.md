# Plan for the widget contract `contract.plan`

This plan implements `docs/specs/widget-contract.md`. Each unit is one PR from `origin/main`, with a check that can fail. A fresh reviewer, not the implementer, reviews each unit.

## Research `contract.plan.research`

The output type comes from the TypeScript return type of each `handler` (`contract.returns`). On 2026-12-22 a research agent compared the tools that turn a TypeScript type into a JSON Schema, with a spike for each case. The spike is in the session scratchpad, `out-schema/api-spike.mjs`.

| Tool | Inline handler | Result |
|---|---|---|
| The TypeScript compiler API with a small converter, about 90 lines | Yes | Picked. It reads the checker type of each handler expression, finds `unknown` and `any` by their type flags, and adds no dependency, because TypeScript 6.0.3 is already a dependency of the host. |
| `typescript-json-schema` 0.68 | Only through a private function | Gives `{}` for `unknown`, and throws for `void`. |
| `ts-json-schema-generator` 2.x | No | It can not infer an inline type. Version 3 needs TypeScript 7. |
| `typia`, `ts-to-zod`, the TypeBox codegen | No | They need their own toolchain, or they read only declaration text. |

The step reads the type of each handler expression, not the type of `WidgetDef`, because `handler(...): unknown` in `widget.d.ts` erases the return type. An action that is not an inline object literal, such as the actions of `ctx.slot.actions()`, gives `unknown`. The unit adds a type parameter for the result to `WidgetAction`, so these actions keep their type.

An early review (finding F2 of the `codex exec` check of the rule `typed_contract`) found that `commitDraft` stores a mutation before its value returns (`berberine/widgets/src/index.ts`). The unit `contract.returns` checks each result against its schema after the call ended. A result that does not match never fails the call, and it never drops a write. The call gives its result, and the answer of `widget_call` has a `warning` with the action, the path of the first wrong field, and a next step. The host logs one line for each action and field.

The reason is state from an older version. An agent often adds a field to the state, and a reinstall keeps the stored state. If a mismatch failed the call, each click of the user would fail and lose its write. That is worse than the mismatch. The strict part stays at the install: the gate `output` refuses a return type that is or holds `unknown` or `any`.

## Units `contract.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `contract.describe` | `contract.describe` and `contract.changes_tool`. `widget_describe` drops `rev` and `state`. `widget_changes` gets `slug`. The guide of `interact`, the tool descriptions, the next steps that say "read the state with widget_describe", and the hint change to `widget_changes`. The canvas board "What an agent sees in berberine" drops the rename proposal. `CLAUDE.md` gets the new tool shape in the item MCP modes of `head.status`. | `tools/widgets-mcp.mjs` checks that `widget_describe` of `sample` gives no `state` and no `rev`. `widget_changes` with `slug` `sample` and no `since` gives the state and the rev of `sample`, and a cursor. After a call of `sample`, `widget_changes` with that cursor and `slug` gives the call, and with another `slug` gives no change. With neither, it gives only a cursor. The vitest specs of `berberine/mcp` pass. The install, action, and crash replays pass. | `widget_changes` ignores `slug` with no `since` and gives only a cursor: the state check fails. | none |
| `contract.text` | `contract.about`, `contract.description`, and `contract.existing`. `widget.d.ts` makes `about` and `description` required. The runtime keeps a definition with a gap, and `describe()` gives `null` and `gaps`. The test gate of `widget_install` and `widget_reload` refuses a gap with a next step that names the field. `sample`, `canvas`, `main`, the template of `widget_template`, the guide of `create`, and the fixtures get their lines. | `tools/widgets-create.mjs` installs a widget with no `about`, and one with an action with no `description`. Each is refused with its next step. `tools/widgets-runtime.mjs` registers a definition with no `about` through the runtime, as an old bundle does. It runs, and `describe()` names the gap. `widget_describe` of `sample` gives `about` and each `description`. `tools/widgets-test-gate.mjs`, `tools/canvas.mjs`, `tools/widgets-main.mjs`, and the replays pass. `node tools/name-check.mjs` passes. | The gate accepts an empty `about`: the first install is applied, and the check fails. | `contract.describe` |
| `contract.returns` | `contract.returns`. The step that reads the return type is a new gate `output` in `runGates` of `berberine/mcp/src/creation.ts`, after the lint gate and before the test gate. The install stores the schemas with the bundle, and `describe()` gives `returns`. The built-in widgets get their schemas at `build:artifacts`. The guide of `create` says that the return type is the contract. | `tools/widgets-create.mjs` installs a widget whose handlers return an object, a `Promise` of an object, a union, and the named state type. `widget_describe` gives the matching `returns` for each. A handler that returns `unknown` is refused with a next step that names the action. A mutation that writes and then returns a value that does not match its schema stores its write, and its answer has a warning that names the field. `tools/widgets-test-gate.mjs` and the replays pass. | The step skips the `Promise`: the second action gives the schema of a `Promise`, and the check fails. | `contract.text` |
| `contract.memory` | `contract.notes`. A table `notes` in the domain `widgets` of the widget storage. The tool `widget_memory`, the mode `memory`, its switch in the Settings tab, and `notes` in `widget_describe`. The Remove of `main` deletes the notes of the slug. `CLAUDE.md` gets the mode in the item MCP modes. | `tools/widgets-mcp.mjs` checks `add`, `edit`, and `remove`, each seen in the next `widget_describe`. The 21st `add` is refused with its next step. A note of 301 characters is refused. The notes stay through a reinstall and an agent `widget_remove`. `tools/widgets-main.mjs` checks that the Remove of `main` deletes them, and that the switch writes `modes.memory`. With `"memory": false`, `widget_memory` gives `mode-off`. `tools/widgets-storage-migrate.mjs` passes on a database with no table `notes`. The replays pass. | The agent `widget_remove` deletes the notes: the check after the reinstall fails. | `contract.describe` |

## Order `contract.plan.order`

`contract.describe` comes first, because each later unit adds fields to its answer. `contract.text` and `contract.memory` can run at the same time after it. Both change `berberine/mcp/src/index.ts`, so the unit that merges later merges the earlier one in. `contract.returns` comes after `contract.text`, because both change the gates and `widget.d.ts`.

The main checkout has work of another session that is not committed, in `berberine/mcp/src/index.ts`, `berberine/mcp/src/interact-guide.ts`, and `berberine/widgets/src/index.ts` (branch `rohan/listener-handoff`). When that work merges first, each open unit merges it in.

## After the units `contract.plan.after`

- The agent widgets in `~/berberine-widgets/` get their lines at their next change. The sync widget (`handoff`) goes first, because it is the example of `contract.problem`.

- The operator runs the check by hand: a fresh agent reads only `widget_describe` of the sync widget and uses `setDone` and `tick` correctly.

## Checks for each unit `contract.plan.checks`

Each unit that changes `berberine/widgets` or `berberine/mcp` runs the install, action, and crash replays. Each unit that changes a file under the coverage of the skill `widget-state-models` gets its review. No unit runs the app or a smoke check without a granted ticket of the smoke queue.
