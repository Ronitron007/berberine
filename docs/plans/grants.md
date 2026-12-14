# Plan for requests and grants `grants.plan`

This plan implements `docs/specs/grants.md`. Each code unit is one PR with a check that can fail. Each code unit names a mutant. The check must fail on the mutant.

On 2026-12-14 the operator asked for this plan. The operator has not yet said that the units start.

The plan has the package half in full. It has the four open spikes as units. It does not split the plugin half, because each of its spikes is open (`grants.plan.plugins`).

## Units `grants.plan.units`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `grants.kit_preview` | The service `kit` gets `preview(spec, id)` and `applyPreview(preview)` (`grants.preview`, `grants.apply`). A preview runs in `<kit>/previews/<id>/`, with no install script and with no lock of the kit. Its result has the exact version, the packages that come with it on this Mac, and the packages with an install script. It also has the versions that it replaces, the registry data, and the trust data. `applyPreview` holds the lock of the kit and installs from the lockfile of the preview. When `current` moved, it makes the preview again from the new `current` with the exact version. `KitErrorCode` gets `preview-stale`. `removePreview(id)` removes one preview folder. `keepPreviews(ids)` removes each preview folder that the list does not name. | `node tools/kit-service.mjs` gets these cases. `date-fns@^4`: the preview gives one exact version and one new package, and the tree of `current` does not change. The apply installs that version. `esbuild@^0.25`: the result names `esbuild` as a package with an install script, and "comes with" has only the packages for this Mac. No install script runs before the apply. A name that npm does not have gives `not-found`. A package of `kit.refuseBuilds` gives `install-failed`. A preview passes while another process holds the lock. After an add of another package moves `current`, the apply still installs the version of the preview. A preview lockfile with a version that the registry does not have gives `preview-stale`, and `current` stays. `keepPreviews` removes a folder that the list does not name. | The preview writes `dangerouslyAllowAllBuilds: true` in its workspace file. Then the case of `esbuild` names no package with an install script, and the check fails. A second mutant runs `pnpm add <spec>` in the apply. Then the case of the missing version installs another version and gives no `preview-stale`, and the check fails. | Nothing |
| `grants.requests` | A new module `berberine/mcp/src/grants.ts` gives the service `grants`. It owns the request file `$DSH_HOME/berberine/grants.json`, the states, and each rule of `grants.request.states`. The MCP server gets the mode `kit` with the setting `modes.kit` and the tool `kit_request`. The tool waits through the helper `hold` (`grants.tools.wait`). The widget `main` gets the mutations `requestAllow`, `requestDeny`, and `requestClearDeny`. The Remove of `main` cancels each waiting request of the slug. At a start, the service runs the start rules and calls `keepPreviews`. This unit has no page. | `node tools/widgets-mcp.mjs` and `node tools/widgets-main.mjs` get the cases of `grants.request.states`, `grants.tools.wait`, `grants.tools.answers`, and `grants.tools.refusals`. With `waitMs` 0, an ask gives `previewing` and an id. A held call gives `waiting` at its time limit. An Allow during a held call ends that call with `done`, the exact version, and the kit version. A Deny gives `denied`, and the next ask gives `denied` at once with no new request. Two asks for `x@4` and `x@^4` give one id. An ask for a package that the kit holds gives `done` with no request. The ninth open request gets `too-many-requests`. Each code of `grants.tools.refusals` that is for a package has one case. A host kill in `previewing` gives `waiting` after the next start. A host kill in `applying` gives `done` or `failed` with `interrupted`. A request with an `at` of 8 days before gives `expired`. A client that closes during a wait leaves no listener. A stop of the MCP plugin gives `server-stopped`. | The wait ends at `applying`. Then the held call during an Allow gives `applying`, not `done`, and the check fails. A second mutant makes a new request for an ask after a Deny. Then that case gives `previewing`, and the check fails. | `grants.kit_preview`, `turn.hold` |
| `grants.card` | The widget `main` gets the query `requests`: the open requests, the result of the last request, and the denied packages. The Widgets tab gets the section "Requests" above the list of widgets (`grants.card`). A request in `previewing` shows as one line. A request in `waiting` shows the package card with each part of `grants.card.common` and `grants.card.package`, and with Allow and Deny. The section "Widget kit" of the Settings tab lists the denied packages, each with Clear (`grants.plan.settled`). The section "MCP modes" shows the switch of the mode `kit`. | `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs` gets these steps. A `kit_request` of `date-fns@^4` shows "Checking date-fns" and then a card with the exact version. A reason with `<b>` and a link shows as plain text under "Text of the agent". Allow is off while another kit change runs. Allow adds the package, and the section "Widget kit" shows its row. A Deny of a second request gives `denied` to the tool. The denied package shows in "Widget kit", and after Clear a new ask shows a card again. With the switch `kit` off, `kit_request` gives `mode-off`, and a card that shows stays. The check saves `card.png` in `$TMPDIR/berberine-grants-card/`. `node tools/widgets-main.mjs` gets the cases of the query `requests`. | Allow stays on while a kit change runs. Then the step "Allow is off" fails. A second mutant draws the reason as Markdown. Then the step of the plain text fails. | `grants.requests` |
| `grants.signal` | The host sends the number of waiting requests to Electron main in the message `berberine-requests`, as it sends `berberine-pages`. The menu bar icon shows a mark while the number is more than 0. Electron main shows one notification when the number goes from 0 to more. A host start shows no notification. A click on the notification opens the panel on the Widgets tab. The panel does not open by itself. | `corepack pnpm exec vitest run apps/desktop/tests` gets cases with a stub of the notification. The numbers 0, 1, 2 give one notification. The numbers 2, 0, 1 give a second one. A first message of 1 after a host start gives no notification. `DSH_SMOKE_MAIN=1 node tools/smoke-desktop.mjs` gets these steps. The mark shows with one waiting request and goes away after a Deny. Two requests give one notification record. The panel stays closed. A `kit_request` through the fixed port with `waitMs` 45000 gets `done` after an Allow at 40 s. | Electron main shows a notification at each rise of the number. Then the case of the numbers 0, 1, 2 gives two notifications, and the check fails. | `grants.card`, `grants.spikes.notification`, `turn.desktop_path` |
| `grants.spikes.notification` | A spike, with no code change, tests a notification of Electron main for a menu bar app with `LSUIElement`. It tests the dev run and the packaged app, as its row in `grants.spikes` asks. The result goes into `docs/explore/widget-system/grants-notification-spike.md`. | The file gives each command, its exit code, and its output lines. It answers the question with yes or no for each of the two apps. A result that differs from `grants.card` changes the spec in the same PR. | Not a code change, so no mutant applies. | Nothing |
| `grants.spikes.row_on` | A spike, with no code change, turns on a row that the trim patch turns off, with `setPluginEnabled` and no restart. It also tests if a host half gets `ctx.subprocess`, as its row in `grants.spikes` asks. The result goes into `docs/explore/widget-system/grants-row-on-spike.md`. | The file gives each command, its exit code, and its output lines. It answers each of the three questions with yes or no. A result that differs from `grants.apply` or `grants.rows` changes the spec in the same PR. | Not a code change, so no mutant applies. | Nothing |
| `grants.spikes.gates` | A spike, with no code change, finds how the compile gate and the test gate can accept a host half that injects a service of DSH. It does the same for a host half that listens to an event, as its row in `grants.spikes` asks. The result goes into `docs/explore/widget-system/grants-gates-spike.md`. | The file names each change that the two gates need, with the file and the function. A result that differs from `grants.tools.install` changes the spec in the same PR. | Not a code change, so no mutant applies. | Nothing |
| `grants.spikes.catalog` | A spike, with no code change, finds the data that gives the services of a row that is off. It also tests the read of `SERVICE_API` with no `cordis-host-runner`, and it finds the off rows that run without the agent rows. Its row in `grants.spikes` gives the three questions. The result goes into `docs/explore/widget-system/grants-catalog-spike.md`. | The file gives the source of the data for each of the three questions. It lists each off row that can run, with the services that it gives. A result that differs from `grants.tools.find` or `grants.rows` changes the spec in the same PR. | Not a code change, so no mutant applies. | Nothing |
| `grants.plugins` | The plugin half: the mode `plugin` with `plugin_find`, `plugin_describe`, and `plugin_request`, the plugin card, the grants, the state `waiting-plugin`, and the section "Plugins". It has no units yet. This plan splits it into units after its three spikes (`grants.plan.plugins`). | The plan of its units gives each check. | The plan of its units gives each mutant. | `grants.signal`, `grants.spikes.row_on`, `grants.spikes.gates`, `grants.spikes.catalog` |

## Files of each unit `grants.plan.files`

A unit changes only the files in its row. Each spike changes no code file.

| Unit | Files | Rule |
|---|---|---|
| `grants.kit_preview` | `berberine/kit/src/index.ts`: the two calls, the two cleanup calls, and `KitErrorCode`. `berberine/kit/src/folder.ts`: the workspace file of a preview, with `strictDepBuilds: false`. `berberine/kit/src/pnpm.ts`: the pnpm codes that give `preview-stale`. `tools/kit-service.mjs`: new cases. `CLAUDE.md`: one sentence in the row `Widget kit` of `head.status`, and the item of `tools/kit-service.mjs` in `head.checks`. | It does not change `add`, `remove`, `snapshot`, or `folders`. The calls follow the steps of `preview.sequence` in `docs/explore/widget-system/grants-preview-spike.md`. |
| `grants.requests` | The new module `berberine/mcp/src/grants.ts`. In `berberine/mcp/src/index.ts`: the row `kit` of `MODES`, the tool `kit_request`, the new codes of `NEXT_STEP`, and the start of the service. `berberine/mcp/README.md`. In `berberine/widget-main/src/index.ts`: the three mutations and the cancel in `remove`. `tools/widgets-mcp.mjs` and `tools/widgets-main.mjs`: new cases. `CLAUDE.md`: one sentence in the row `MCP modes` of `head.status`, and the items of the two checks. | It does not change `hold.ts`, `tool()`, or the tool `widget_await`. It does not change a page file. |
| `grants.card` | The new file `berberine/shell/src/main-widget/requests.tsx`. In `berberine/shell/src/main-widget/`: `main.tsx`, `schema.ts`, `settings.tsx`, and `main.css`. In `berberine/widget-main/src/index.ts`: the query `requests`. `tools/smoke-desktop.mjs`: the steps of `DSH_SMOKE_MAIN`. `tools/widgets-main.mjs`: the cases of the query. `CLAUDE.md`: the item of `DSH_SMOKE_MAIN` in `head.checks`. | It bases on `main` after `grants.requests` merges. It does not change `grants.ts`. |
| `grants.signal` | In `berberine/mcp/src/grants.ts` or `index.ts`: the send of `berberine-requests`. `apps/desktop/src/host-process.ts`: the type of the message. `apps/desktop/src/berberine-menu-bar.ts`: the mark. A new file `apps/desktop/src/berberine-requests.ts`: the count and the notification. `apps/desktop/src/main.ts`: the wiring. The icon files of the mark. `apps/desktop/tests/`: new cases. `tools/smoke-desktop.mjs`: the steps of `DSH_SMOKE_MAIN`. `CLAUDE.md`: the row `Main window` of `head.status`, and the item of `DSH_SMOKE_MAIN`. | It bases on `main` after `grants.card` merges, because both units change the steps of `DSH_SMOKE_MAIN`. |
| Each spike | Its file in `docs/explore/widget-system/`, and `docs/specs/grants.md` when a result differs from the spec | A docs PR |

- When a code unit makes a line of a spec wrong, a docs PR corrects that line after the unit merges. `grants.kit_preview` adds `preview-stale` to `kit.service.errors` of `docs/specs/kit.md` in this way.

- The Settings tab draws one switch for each gated mode that `mcpSettings` gives. The planning session inferred from `settings.tsx` that the switch of `kit` shows with no page change. `grants.card` checks it.

## Order `grants.plan.order`

1. `grants.kit_preview` and the four spikes can start at once. They share no file.

2. `grants.requests` starts after `grants.kit_preview` merges. The unit `turn.hold` merged before this plan.

3. `grants.card` starts after `grants.requests` merges.

4. `grants.signal` starts after `grants.card` and `grants.spikes.notification` merge. The unit `turn.desktop_path` merged before this plan.

5. The plan of `grants.plugins` starts after its three spikes merge.

After `grants.requests`, an agent can ask for a package, but the panel shows no card. After `grants.card`, the operator can answer in the panel. After `grants.signal`, the operator sees a request without an open panel.

## The plugin half `grants.plan.plugins`

`grants.plugins` has no units yet. Two things come first:

- The three spikes `grants.spikes.row_on`, `grants.spikes.gates`, and `grants.spikes.catalog` tell if the design of the plugin half works.

- The to-do `grants.todo.plugin_search` is open. The operator has not seen `grants.tools.find`, the first design of the search. The plan of `grants.plugins` waits for the operator to accept or change that design.

After that, a docs PR adds the units of the plugin half to the table of `grants.plan.units` and removes the row `grants.plugins`.

## Spec points that this plan settles `grants.plan.settled`

The planning session made each call below. The operator can change each one.

| Point | Call | Reason |
|---|---|---|
| A denied package | The section "Widget kit" lists the denied packages with Clear, from `grants.card` on. | `grants.settings` puts "Denied" in the section "Plugins", which comes with `grants.plugins`. Without this call, the operator could not clear the deny of a package in the package half. The same PR as this plan adds one line to `grants.settings`. |
| The actions of `main` | The query `requests`, and the mutations `requestAllow`, `requestDeny`, and `requestClearDeny` | The spec names Allow and Deny, but no action name. |
| The message to Electron main | `berberine-requests` | The spec names no message. |
| The calls of the kit | `preview(spec, id)`, `applyPreview(preview)`, `removePreview(id)`, and `keepPreviews(ids)` | The kit does not know the requests. Thus the service `grants` gives it the request id and the list of the previews to keep. |
| The trust data | The preview makes it. A failed read of the trust data does not fail the preview, and the card shows "Unknown". | `grants.card.package` says that a missing value shows "Unknown". |
| The spikes | Each open spike is a unit of this plan. | A spike with no unit has no owner. |

## Brief rules `grants.plan.brief`

- Opus implements each unit. A Fable reviewer reviews each PR of a `grants.*` code unit, as the operator said on 2026-12-08.

- Each brief of `grants.requests`, `grants.card`, and `grants.signal` lists the replay scripts. These are `tools/widgets-install-replay.mjs`, `tools/widgets-action-replay.mjs`, and `tools/widgets-crash-replay.mjs`. Each one must exit with 0.

- A check that starts a host takes the machine lock of `head.commands`. A run that starts the app first reads the status of the widget `smoke-queue`, as `head.commands` says. `grants.card`, `grants.signal`, and `grants.spikes.notification` start the app.

- `grants.kit_preview`, `grants.requests`, and `grants.card` need the npm registry for their checks.

- Each brief of a code unit names the skills `cordis` and `dsh-error-handling`. The brief of `grants.requests` also names the skill `widget-state-models`. The implementer reads its file list and says in the PR if the unit changes a covered file.

- The brief of `grants.card` names the spec `design`. The implementer judges the first render of the card before the checks.

- Each brief states the Look Before You Build rule of `tasks.protocol.look_before_you_build`. For `grants.kit_preview`, the spike `grants_preview_spike` is the first source. For `grants.requests`, the tool `widget_await` is the model of a held tool, and `McpSettingsService` is the model of a file that one rename writes. For `grants.signal`, `apps/desktop/src/update-attention.ts` already shows a notification.

- A spike does not change the repository, except for its result file and the spec. It uses a temporary `DSH_HOME`.

## Size of each unit `grants.plan.size`

| Unit | Size | Reason |
|---|---|---|
| `grants.kit_preview` | M | Two calls on the pnpm steps of the spike, the rebase, one error code, and eight cases |
| `grants.requests` | M | One service with a file and eight states, one tool with a wait, three mutations, and the start rules |
| `grants.card` | M | One query, one section with a card, one list in the Settings tab, and the smoke steps |
| `grants.signal` | S | One message, one mark, one notification rule, and the cases |
| Each spike | S | A set of runs and one result file |

## What this plan leaves out `grants.plan.out`

- Each item of `grants.later` has no unit here. The largest ones are a plugin that an agent writes, a choice for each install script, and `kit_remove`.

- The units of `grants.plugins`, until `grants.plan.plugins` is done.

- A task file for each unit. Each task file goes into `docs/tasks/` before its unit starts (`tasks.protocol`).
