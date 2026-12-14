# Requests and grants `grants`

**Proposed on 2026-12-04. Written again on 2026-12-06 for the plugins of DSH.** This spec adds one flow. An agent asks for a plugin of DSH or for an npm package. The operator answers in the app. After an Allow, the host lets one widget use the plugin, or the kit adds the package. The host half of that widget then gets data from the plugin.

The operator gave the direction from 2026-12-04 to 2026-12-06 (`grants.direction`). The planning session made each other call, with no review of the operator. The operator can change each one (`grants.provisional`).

The first text of this spec was wrong on one point, and `grants.history` gives that point.

On 2026-12-08, a review and the spike `grants.spikes.preview` changed the package half. `grants.review` maps each finding to its change.

## The direction `grants.direction`

The operator said these things. They are the only decided parts of this spec.

| Date | The operator said | What this spec takes from it |
|---|---|---|
| 2026-12-04 | "a agent can request any relevant plugin to be used in the host" | An agent asks through an MCP tool, and the agent names the plugin. |
| 2026-12-04 | "once the user consents for it" | Nothing changes before the operator selects Allow. |
| 2026-12-04 | "the plugin pushes data to the widget that it may need" | The host half of the widget gets data from the plugin and writes it to the widget state (`grants.data`). |
| 2026-12-04 | "the consent flow should also have things for npm packages" | The same flow adds a package to the kit. |
| 2026-12-05 | "we only have the plugins that exist in the DSH's repo" | A plugin is a host row of DSH. This spec adds no new plugin. |
| 2026-12-05 | "DSH in its harness gives an ability for you to go into create mode and create a new plugin but this is not something we have given access to" | In this spec, an agent can not write a plugin (`grants.later`). |
| 2026-12-05 | "that is independence we want to give the common user" | These words are about a plugin that an agent writes, as Creator mode of DSH permits. |
| 2026-12-06 | "Later goal", as the answer to the question "Is Creator mode for a common user a later goal of the app?" | Creator mode for a common user is a goal of the app for later. It is not in this spec. |

## How this spec fits the earlier decisions `grants.fit`

- `docs/specs/product-direction.md` says that no MCP tool installs a plugin by itself. This spec keeps that rule. An agent only asks, and the operator decides in the main widget.

- `kit.later` planned the tool `kit_add`, and a setting that lets agents add packages (`kit.tools`). The tool `kit_request` replaces both. The tools `kit_read`, `kit_describe`, and `kit_remove` stay with `kit.tools`.

- `kit.build_scripts` says that a prompt to the operator replaces the setting `kit.refuseBuilds` later. The package card is the first part of that prompt (`grants.card.package`). The setting stays.

- `standing.later.permissions` asks for a permission before a widget can use a protected plugin. The grant is that permission.

- `deferred.permission_layer` stays open. This flow is not a guard against agent code (`grants.limits`).

- The control-plane brief (`docs/explore/reviews/control-plane-plugins-and-worker-widgets.md`) plans new plugins, the bridge `PluginBridge`, and one worker for each widget. This spec needs none of them. Today the host half of a widget runs in the host. Thus it uses the service of a plugin directly. When widgets move to workers, the bridge can carry the same calls, and the grant is then the check of the bridge.

- DSH has this flow for its own agents. This spec uses the parts of DSH that run without the agent rows (`grants.dsh`).

## What DSH already has `grants.dsh`

| Part of DSH | What it does | State in the app | Use in this spec |
|---|---|---|---|
| The tool `cordis_inspect` | An agent of DSH reads the list of services, and then the exact methods and types of one service. | The row `cordis-host-runner` waits for the service `tools`, which is off. | The tools of `grants.tools.find` give the same data to an MCP agent. |
| The generated catalog `SERVICE_API` | It has 127 services. Each one has its `ctx` key, a summary, a description, and its methods. `EVENT_API` and `TYPE_API` have the events and the types. | The data is a file in the repository. | The source of the service data (`grants.spikes.catalog`) |
| The plugin inventory | It lists each host row: its id, its module name, its title, its description, and whether it is on. | The plugin manager is on. | The source of the search and of the card |
| The tool `plugin_manager` | An agent of DSH turns a row on or installs a bundle. Each call needs an approval of the user. | The service is on. The tool row is off, and the approval needs the agent rows. | The host calls `setPluginEnabled` of the service. The card replaces the approval. |
| `inspect(spec)`, `pendingBuilds`, and `approvedBuilds` of the plugin manager | They read a package before the install, and they name each build script that pnpm blocks. | The kit does not use them. | Not used. `inspect` reads only a DSH bundle, and `pendingBuilds` needs a full install (`grants_preview_spike`). |
| Creator mode | An agent of DSH writes a plugin bundle, and the plugin manager installs it. | The preset rows are pending. `widget_install` uses the same install call, behind the gates. | Not in this spec (`grants.later`) |

## Terms `grants.terms`

- **Plugin:** one host row of the DSH composition. Its id is the id of the row, such as `subprocess`. The desktop app composes 230 host rows.

- **Service:** the object that a plugin gives to other plugins at one `ctx` key, such as `ctx.subprocess`.

- **Host half:** the code of a widget that runs in the host. An agent writes it. For Cordis it is a plugin too, but this spec does not call it a plugin.

- **Package:** an npm package that the kit holds as an extra (`kit.terms`).

- **Request:** one ask of an agent. It names one plugin for one widget, or one package.

- **Card:** the view of one request in the main widget. It has the buttons Allow and Deny.

- **Grant:** the stored Allow for one plugin and one widget.

## What an agent can ask for `grants.kinds`

| Kind | The request names | The Allow is for | After the Allow |
|---|---|---|---|
| `plugin` | One plugin, and the slug of one widget | That widget only | The host stores a grant. If the row of the plugin is off, the host turns it on. The host half of that widget can then use each service of the plugin. |
| `package` | One package spec, such as `date-fns@^4` | The whole kit. Each page can import the package. | The kit adds the package as an extra. |

An agent can not ask for these things:

- a plugin that is not a host row of the app. Examples are a DSH package with no row, a bundle from the npm registry, and a plugin that the agent wrote.

- a row of berberine (`berberine-*`), the row of a widget, or a row that the plugin manager does not let a caller change

- a package from a path, a git URL, or a `file:` spec (`kit.pane.actions`)

- a change of a core package (`kit.core`)

- the removal of a plugin or of a package

For a package, the kit is the record. A package that the kit holds needs no grant.

## The request `grants.request`

| Field | Content |
|---|---|
| `id` | `req-` and 8 hex characters |
| `kind` | `plugin` or `package` |
| `plugin` | For the kind `plugin`: the id of the plugin |
| `secrets` | For the plugin `credentials` only: the names of the credentials that the widget reads |
| `spec` | For the kind `package`: the package spec of the first ask |
| `name` | For the kind `package`: the package name of `spec` |
| `slug` | The slug of the widget. The kind `plugin` needs it. For the kind `package`, it only tells the operator which widget needs the package. The slug can name a widget that is not installed yet, as the slugs of `widget_await` can (`turn_delivery.tool`). |
| `by` | The agent id of the MCP token. Until `mcp_consent` ships, the agent gives this name itself (`gap.token`). |
| `reason` | Text of the agent, 1 to 280 characters |
| `at` | The time of the request |
| `state` | A state of `grants.request.states` |
| `preview` | For the kind `package`: the result of the preview (`grants.preview`), with the kit version that it started from |
| `error` | For the state `failed`: a code and a message |

The target of a request is the plugin with the slug, or the package name. A package target has no version: `x`, `x@4`, and `x@^4` are one target.

The service `grants` of `@berberine/mcp` owns the requests and the grants. It keeps them in the file `$DSH_HOME/berberine/grants.json` and writes the file in one rename, as `mcpSettings` writes `settings.json`. The table `requests` of the domain `widgets` is a different thing: it holds the records of widget calls.

### The states `grants.request.states`

| State | Meaning | Next states |
|---|---|---|
| `previewing` | The kit makes the preview of a package (`grants.preview`). No card shows yet. | `waiting`, `failed`, `cancelled` |
| `waiting` | The card shows, and the operator has not answered. | `applying`, `denied`, `cancelled`, `expired` |
| `applying` | The operator selected Allow, and the host does the work. | `done`, `failed` |
| `done` | The grant exists, or the kit holds the package. | None |
| `failed` | The preview or the work failed. The kit and the grants did not change. | None |
| `denied` | The operator selected Deny. | None |
| `cancelled` | The operator removed the widget of the request with Remove in the main widget. | None |
| `expired` | No answer came in 7 days. | None |

A request of the kind `plugin` starts in `waiting`. A request of the kind `package` starts in `previewing`.

- One target has at most one request in `previewing`, `waiting`, or `applying`. A second ask for the same target gives the same request, also with another version in its spec. The card shows the spec of the first ask.

- An ask for a target that is already there makes no request, and it answers `done` at once. A plugin target is there when its grant exists. A package target is there when the kit holds a version that the spec accepts. When the kit holds a version that the spec does not accept, the ask makes a request, and its card shows the version that it replaces.

- After a Deny, a new ask for the same target answers `denied` at once and shows no card. The deny of a package is for its name. The deny stays until the operator clears it (`grants.settings`).

- At most 8 requests can be in `previewing` or `waiting` at one time. The next ask gets `too-many-requests`.

- The host keeps each request in the file. Thus a request stays through a host restart.

- At a start, the host runs the preview again for each request in `previewing`.

- At a start, the host looks for each request in `applying`, and it reads the grants or the kit. If the change is there, the request becomes `done`. If not, the request becomes `failed` with the code `interrupted`.

- The host keeps the last 50 requests that have no next state. A call with the id of an older request gets `unknown-request`.

## The agent tools `grants.tools`

The tools are in the modes `plugin` and `kit`. The spec `modes` already names both modes in its full list. Each mode gets a setting, `modes.plugin` and `modes.kit`, and a switch in the section "MCP modes" of the Settings tab (`main_widget.settings`). When a mode is off, its tools answer `mode-off`, and no new card shows. A card that shows already stays, and the operator can still answer it.

| Tool | Mode | Input | What it does |
|---|---|---|---|
| `plugin_find` | `plugin` | `{ query, limit? }` | Gives the plugins that match some words |
| `plugin_describe` | `plugin` | `{ plugin, service? }` | Gives one plugin, or the methods of one of its services |
| `plugin_request` | `plugin` | `{ plugin, slug, reason, secrets?, waitMs? }`, or `{ id, waitMs? }` | Asks for one plugin for one widget, or waits for the request `id` |
| `kit_request` | `kit` | `{ spec, reason, slug?, waitMs? }`, or `{ id, waitMs? }` | Asks for one package, or waits for the request `id` |

A call with `id` makes no request. It gives the state of that request, and it waits as `grants.tools.wait` says. Each other input with `id` gets `bad-input`.

### How an agent finds a plugin `grants.tools.find`

No tool gives the full list of plugins. The app has 230 host rows, and the operator pays for each token of an answer. The two tools work as `cordis_inspect` of DSH does. The first tool gives a short list, and the second tool gives one exact entry.

- `plugin_find` compares the words of `query` with the texts of each plugin. The texts are its id, its module name, its title, and its description. The key and the summary of each of its services are also texts.

- `plugin_find` gives at most `limit` plugins, with the best match first. `limit` is 5 by default and at most 20. The answer also has the number of all matches.

- Each plugin of the answer has its id, its title, and one sentence of its description. It also has the keys of its services, and it says whether the row is on.

- `plugin_describe` with no `service` gives one plugin. The answer has its id, its module name, its full description, each service with its summary, and each slug that has a grant.

- `plugin_describe` with a `service` gives the methods of that service. Each method has its signature, its description, and the types that it names. The data comes from the catalog of DSH (`grants.dsh`).

- Neither tool gives a plugin that an agent can not ask for (`grants.kinds`).

### The wait `grants.tools.wait`

- A request tool waits until the request has a state with no next state: `done`, `failed`, `denied`, `cancelled`, or `expired`. `waitMs` is 25000 by default and at most 45000, as the wait of `widget_await` (`turn_delivery.tool`). With `waitMs` 0, the tool answers at once.

- The wait does not end at `applying`. A kit change can run for 600 s, and an answer at `applying` would make the agent call again and again.

- When the time limit comes first, the tool gives the state of now (`previewing`, `waiting`, or `applying`) and the request id. The agent calls the tool again with `{ id }`, and the tool waits again.

- The wait uses the helper of the unit `turn.hold` (`turn_delivery.hold` in `docs/specs/widget-turn-delivery.md`). The wrapper `tool()` gives the handler the abort signal. When the client closes the connection, the wait ends and removes its listener. When the MCP plugin stops, each held wait ends with the tool error `server-stopped`. The tool gives the helper its own next step: call again with `{ id }`.

- A held call of 45 s must pass the stdio adapter and the forwarder of Electron main. The unit `turn.desktop_path` checks this path.

- The agent does not have to wait. The Allow has its full effect with no agent call.

### The answers `grants.tools.answers`

Each answer has the request id and the state.

| State | What the answer adds | Next step for the agent |
|---|---|---|
| `previewing` | Nothing | Call the tool again with `{ id }`. |
| `waiting` | Nothing | Tell the user that a request waits in the panel of the app. Call the tool again with `{ id }` to wait. |
| `applying` | Nothing | Call the tool again with `{ id }`. |
| `done` | For a plugin, the key of each of its services. For a package, the exact version and the kit version. | Use the service, or import the package. |
| `denied` | The time of the Deny | Do not ask again. Do the task without the target, or tell the user. |
| `failed` | A code and a message | Read the code. Correct the input, or tell the user. |
| `cancelled` | Nothing | Do not ask again. The operator removed the widget. |
| `expired` | Nothing | Ask again only if the user asks for it. |

A call with `{ id }` gives the same answer each time after the request ends. Thus an agent that lost its connection still gets the result.

### The refusals `grants.tools.refusals`

A refusal makes no request.

| Code | Cause |
|---|---|
| `mode-off` | The mode is off (`modes.refusal`). |
| `bad-input` | A call with `id` has another input, or a call with no `id` has no `spec` or no `plugin`. |
| `unknown-request` | No request of the kind of the tool has that id. |
| `bad-query` | The query has no word of 2 or more characters. |
| `unknown-plugin` | No plugin that an agent can ask for has that id (`grants.kinds`). |
| `unknown-service` | The plugin has no service with that key. |
| `unknown-widget` | The slug is `main`. A slug with no widget yet is valid (`grants.request`). |
| `bad-secrets` | The request has `secrets`, and the plugin is not `credentials`. A name that is not a credential name also gets this code. |
| `not-found` | The spec is not a registry name with an optional version or range (`kit.pane.actions`). |
| `in-core` | The package is a core package. |
| `bad-reason` | The reason is empty, or it is longer than 280 characters. |
| `too-many-requests` | 8 requests wait. |
| `kit-unavailable` | The kit is unavailable (`kit.service.errors`). |

### The install `grants.tools.install`

- A host half names each service that it uses in the `inject` list of its bundle. Today the gates accept only `widgets` and `timer` (`berberine/mcp/src/testrun-child.ts`). The unit `grants.plugins` makes the gates accept each service of a DSH plugin (`grants.spikes.gates`).

- `widget_install` accepts a bundle that names a service with no grant. The host installs the bundle with its row off. The widget then has the state `waiting-plugin`, and the main widget shows that state.

- The answer of that install names each plugin with no grant, and the tool `plugin_request`.

- When a page imports a package that the kit does not hold, the page gates refuse the install. The refusal names the tool `kit_request` as the next step.

## The card `grants.card`

- The Widgets tab of the main widget gets the section "Requests", above the list of widgets. The section shows only while a request is in `previewing`, `waiting`, or `applying`. A request in `previewing` shows as one line, "Checking <package name>", with no buttons.

- The menu bar icon shows a mark while a request waits. The host sends the number of waiting requests to Electron main, as it sends the page state (`berberine-pages`).

- Electron main shows a notification when the number of waiting requests goes from 0 to more. The notification gives the number. A request that comes while others wait shows no new notification. A host start shows no notification. The mark shows the waiting requests. A click on the notification opens the panel on the Widgets tab.

- The panel does not open by itself, because an open panel takes the keys from the app of the operator.

### The parts of each card `grants.card.common`

| Part | Content | Source |
|---|---|---|
| Asked by | The agent id. Until `mcp_consent` ships, a note says that the agent gave this name itself. | The agent |
| For | The title and the slug of the widget, when the request has a slug. A slug with no widget shows "Not installed yet". | The agent: the slug, and the title of the widget definition |
| Reason | The reason | The agent |
| Allow and Deny | The two buttons | The app |

- The agent writes the agent id, the slug, the title of the widget, the reason, the package spec, and the names of the secrets. The card shows each of them as plain text, with no link and no markup, under the label "Text of the agent".

- Each other part comes from DSH, from the npm registry, or from the kit.

### The plugin card `grants.card.plugin`

| Part | Content |
|---|---|
| Plugin | The title, the id, and the description of the plugin, as DSH gives them |
| Services | Each service of the plugin, with the summary that DSH gives |
| Use | The fixed sentence "After the Allow, the code of this widget can call each method of these services." |
| Row | "On now. Allow does not change it.", or "Off now. Allow turns it on for the whole app." |
| Secrets | For the plugin `credentials`: one field for each name of the request that the service does not have |

- Allow is off until each field has a value.

- A secret goes from the card to the service `credentials` through a mutation of `main`. The mutation does not write the secret to a widget state, to the change feed, or to a log.

- A name that the service already has shows as "Set", with no field and no value.

### The package card `grants.card.package`

| Part | Content |
|---|---|
| Package | The name, and the exact version that the preview found. For a tag or a range, this can be an older version than the newest one, because of the wait of 24 hours (`kit.release_hold`). |
| Registry data | The time of the release, the license, the size, and a note when npm marks the version as deprecated |
| Trust data | The publishers of the package, the date of its first release, and its downloads in the last week. A missing value shows "Unknown". |
| Comes with | The number and the names of the other packages that the add installs on this Mac |
| Install scripts | Each package of the add that has an install script. A note says that these scripts run on this Mac after the Allow. |
| Replaces | Each package version that the add removes from the kit |

- Allow is off while a kit change runs, as the controls of the section "Widget kit" are (`kit.pane`). A note says that the kit is busy.

- The trust data helps the operator see a name that copies the name of a known package. The registry data and the publishers come from `pnpm view`. The downloads come from the downloads API of npm.

### The preview `grants.preview`

The spike `grants.spikes.preview` ran the commands (`docs/explore/widget-system/grants-preview-spike.md`, `grants_preview_spike`). This section gives the rules. The spike gives the exact steps and the times.

- The kit makes the preview while the request is in `previewing`. The preview takes about 4 s for a package with no dependency, and about 6.5 s for `esbuild`.

- The preview runs in the folder `<kit>/previews/<request id>/`, a copy of the current kit version. It runs no install script, and it does not change the current kit version.

- The preview needs the lock of the kit at no time (`kit.service.lock`). It writes only its own folder, the store, and the cache.

- The preview stores its lockfile and the kit version that it started from. The lockfile fixes the exact version of each package.

- "Comes with" is the set of new packages that install on this Mac. The lockfile also lists the packages of other platforms, and the card does not show them.

- "Install scripts" is the set of new packages that pnpm names in `ignoredBuilds`.

- If the preview fails, the request becomes `failed` at once with a code of `kit.service.errors`, and no card shows. A name or a version that npm does not have gives `not-found`. An exact version in the wait of 24 hours gives `install-failed`. A package of `kit.refuseBuilds` gives `install-failed`.

- A newer version in the range after the preview does not change the request. The Allow installs the version of the card.

- The kit removes the preview folder when the request ends. A host start removes each preview folder that has no request in `previewing` or `waiting`.

## After the Allow `grants.apply`

Allow and Deny are mutations of `main`. Each one answers at once, as `kitAdd` does (`kit.pane.actions`). The card shows `applying` until the work ends. The section then shows the result of the last request.

For a plugin, the host does these steps:

1. Write each secret of the card to the service `credentials`.

2. Store the grant for the plugin and the slug.

3. If the row of the plugin is off, turn it on with `setPluginEnabled` of the plugin manager. Then wait at most 10 s for the row to run.

4. If the widget of the slug waits for no other plugin, turn its row on.

5. Set the request to `done`.

A widget in `waiting-plugin` runs only when each plugin that it names has a grant.

A row that needs a service that no running row gives does not run. It stays pending. Most rows of DSH need the agent rows, which are off (`grants.rows`). When the row of the plugin does not run in 10 s, the host turns it off again and removes the grant. The request becomes `failed` with the code `cannot-start`, and the message names each service that the row waits for.

If another step fails, the host removes the grant, and the request becomes `failed`. If the grant turned the row on, and no other grant needs it, the host turns it off again.

For a package, the kit does these steps. It holds its lock, as each change does.

1. If the current kit version is not the version of the preview, make the preview again from the current version, with the exact version of the card. If the new packages are not the same as the packages of the card, stop with `preview-stale`.

2. Make the next kit version from the lockfile of the preview.

3. Install it from the lockfile, offline first, with the lockfile trusted (`kit.checked.offline`). The install scripts run in this step.

4. Make the new version current.

The host then sets the request to `done`, with the exact version and the kit version.

If a step fails, the kit does not change, and the request becomes `failed`. A changed `kit.refuseBuilds` that refuses a package of the add gives `install-failed`. A previewed package that the registry does not have now gives `preview-stale`. Each other failure gives `install-failed` with the pnpm code. The unit `grants.kit_preview` adds `preview-stale` to `KitErrorCode` (`kit.service.errors`).

Each step gives the same result when it runs a second time. Thus the check at a host start is safe (`grants.request.states`).

## How the data gets to the widget `grants.data`

A plugin of DSH does not know widgets. Thus the host half of the widget does this work.

- The host half names the service in its `inject` list and uses it as `ctx.<key>`.

- The host half gets data in one of three ways. It calls a method of the service on a timer. It listens to an event of the plugin. Or it gives a callback to a method of the service that watches something.

- Only an event and a watch method are a push of the plugin. For each other service, the host half must ask.

- The host half writes each value to the widget state with `update`. The page and each agent then see it.

- The page does no part of this work. Thus the data arrives when the window is hidden, covered, or on another Space.

- Each agent can read each widget state with `widget_describe`. Thus the host half must not write a secret to the state.

Two examples show the form. They are not part of a unit.

| Widget | Plugin of the grant | What the host half does |
|---|---|---|
| The subscriber count of a YouTube channel | `credentials`, with the secret `YOUTUBE_API_KEY` | It reads the key from `ctx.credentials`, calls the YouTube API with `fetch` on a timer, and writes the count to the state. |
| The CI state of a pull request | `subprocess` | It runs `gh` through `ctx.subprocess` on a timer and writes the state of each check to the state. |

## What the rows of DSH give today `grants.rows`

- The desktop app composes 230 host rows. 184 of them are off. The trim turns off 182, and DSH turns off 2 (`CLAUDE.md`, `head.status`).

- The comments of the trim patch give the reasons. The largest groups are the agent plane, the screens of the DSH workspace, and the sessions with their storage.

- These rows with data are on today: `credentials`, `storage`, and `settings`. A grant for one of them changes no row.

- The row `subprocess` is off. The trim patch calls it a boot row, not a row of the agent plane. A grant for it lets a host half run a command, such as `gh`. The spike `grants.spikes.row_on` tests that the row runs.

- DSH has no plugin for an outside service, such as YouTube or GitHub Actions. The host half reaches such a service with `fetch` or with a command.

- No plugin of DSH gives data to one agent only. Thus the hidden cards of a card game stay outside this spec (`grants.later`).

- The spike `grants.spikes.catalog` finds which other rows can run without the agent rows.

## Grants in the Settings tab `grants.settings`

The Settings tab of the main widget gets the section "Plugins" under Advanced, after "Widget kit". Advanced starts closed (`main_widget.settings`).

| Part | What it shows | What the operator can do |
|---|---|---|
| Plugins in use | One row for each plugin that has a grant: its title, and on or off | Turn a plugin off or on |
| Grants | Under each plugin, each widget with a grant, and the time of the Allow | Revoke one grant |
| Denied | Each denied target, with the agent id and the time | Clear one deny |

- The section does not list the 230 host rows. A plugin shows only after its first grant.

- Revoke removes the grant. The host turns the row of that widget off. The widget goes to `waiting-plugin` and keeps its state.

- When the operator turns a plugin off, its grants stay. Each widget of the plugin waits in `waiting-plugin`, and it runs again when the plugin is on.

- When the last grant of a plugin goes away, the host turns its row off. This is only for a row that a grant turned on.

- The operator removes a package in the section "Widget kit" (`kit.pane`). An Add of the operator in that section needs no card.

- The section "Widget kit" also lists each denied package, with Clear. The unit `grants.card` builds this list, because the section "Plugins" comes later, with `grants.plugins` (`grants.plan.settled`). The part "Denied" of "Plugins" then lists only the denied plugins.

A grant is for a slug, not for the code of the widget:

- A reinstall, a reload, Turn off, Turn on, and an agent `widget_remove` keep the grant, as they keep the window data (`window_manager.data`).

- The Remove of `main` removes each grant of the slug, and it cancels each waiting request of the slug.

## Limits `grants.limits`

- The rules of this spec hold only at the MCP server. Until each widget runs in its own worker, agent code runs in the host with full rights (`standing.permission_gaps`).

- Agent code gets each running service through `ctx.get(name)`, with no grant (`gap.services`). The check of `grants.tools.install` reads only the `inject` list.

- A row that a grant turns on runs for the whole host. Each host half can then reach its service.

- Agent code can add a package (`gap.kit`) and turn a row on (`gap.host_parts`). It can also call the actions of `main`, and thus the Allow (`gap.main_actions`).

- Thus the card is the supported path for an agent that follows the rules. It is not a guard against agent code. `deferred.permission_layer` stays open, and `standing.permission_gaps` has a line for this spec.

- Until `mcp_consent` ships, the agent id on the card is a name that the agent gave itself.

- DSH has no list of the hosts, the files, or the commands that a plugin reaches. Thus the card can not show them.

- DSH wrote the title, the description, and each summary for developers. The card shows them as they are. An operator who is not a developer gets little from some of them.

- The service `credentials` keeps each secret in the file `$DSH_HOME/.credentials.yaml`, as plain text with the mode 0600. It does not use the macOS Keychain. A host half that has the service can read each credential, not only the names of its request.

- A grant can not hide data from an agent. Data for one agent only is not in this spec (`grants.later`).

- One Allow of a package runs each install script of the add. The card names each script, but the operator can not allow some of them and refuse others. The kit writes `dangerouslyAllowAllBuilds: true`, and a choice for each script needs a change of the kit (`kit.build_scripts`, `grants.later`).

- The limit of 8 requests is for all agents together. Until `mcp_consent` ships, one agent can fill it.

## The units `grants.units`

The package half, `grants.packages`, has four units. Each unit is one PR with a check that can fail.

| Unit | What it builds | Check | What it needs first |
|---|---|---|---|
| `grants.kit_preview` | The calls `preview(spec)` and `applyPreview(preview)` of the service `kit`, the preview folders, and the code `preview-stale` (`grants.preview`, `grants.apply`) | `node tools/kit-service.mjs` gets the cases of the spike: `date-fns@^4`, `esbuild@^0.25` with its install script, a name that npm does not have, a package of `kit.refuseBuilds`, a move of the current version, and a removed tarball. The apply must install the version of the preview. | Nothing |
| `grants.requests` | The service `grants` of `@berberine/mcp` with the request file and the states. The mode `kit` with `kit_request`, its wait, and the call with `id`. The mutations Allow and Deny of `main`, with no page. | `node tools/widgets-mcp.mjs` and `node tools/widgets-main.mjs` get the cases of `grants.request.states`, `grants.tools.wait`, `grants.tools.answers`, and `grants.tools.refusals`, also a host start in `previewing` and in `applying`. | `grants.kit_preview`, `turn.hold` |
| `grants.card` | The section "Requests" and the package card in the Widgets tab, and the switch of the mode `kit` | `DSH_SMOKE_MAIN=1` gets steps: a `kit_request` shows a card with the exact version, Allow adds the package, Deny gives `denied`, and Allow is off while a kit change runs. | `grants.requests` |
| `grants.signal` | The menu bar mark and the notification | `DSH_SMOKE_MAIN=1` gets steps for the mark and for one notification for two requests. | `grants.card`, the spike `grants.spikes.notification`, and `turn.desktop_path` for a held call through the app |

| Unit | What it builds | What it needs first |
|---|---|---|
| `grants.plugins` | The mode `plugin` with `plugin_find`, `plugin_describe`, and `plugin_request`. The plugin card with its secrets. The grants, the check at the install, the state `waiting-plugin`, and the section "Plugins". | `grants.signal`, and the spikes `grants.spikes.row_on`, `grants.spikes.gates`, and `grants.spikes.catalog`. Its plan can split it. |

The package half comes first, because the kit exists and each spike of `grants.plugins` is open. The plan goes in `docs/plans/grants.md`.

`widget_await` is not in the code on 2026-12-08. Its units `turn.call_record`, `turn.hold`, `turn.await`, and `turn.desktop_path` (`docs/plans/widget-turn-delivery.md`) have task files and no merged code. `grants.requests` needs only `turn.hold`. That unit passes the abort signal, ends held waits with `server-stopped`, and gives one helper that `kit_request` uses. It needs no unit of the runtime, so `grants.requests` does not wait for `turn.call_record` or `turn.await`.

## Checked facts `grants.checked`

The planning session read or ran each of these on 2026-12-06, at `origin/main` `2f1ce407f4`.

| Fact | How |
|---|---|
| `POST /mcp/token` gives a token to each loopback caller, and the caller names its own agent label. | Read `berberine/mcp/src/index.ts` |
| The plugin manager has `setPluginEnabled(id, enabled)`, `listPlugins()`, and `inspect(spec)`. | Read `packages/boot/plugin-manager/src/index.ts` |
| One entry of the plugin inventory has `entryId`, `moduleName`, `meta` with a title and a description, `enabled`, and `fiberPhase`. | Read `packages/host/plugin-inventory/src/types.ts` and `packages/util/package-manifest/src/types.ts` |
| `listPlugins()` marks a row that a caller can not change with `management-required` or `unaddressable`. | Read `packages/boot/plugin-manager/src/index.ts` |
| A toggle of a row writes only `disabled` in the patch of the profile. An install can leave a new bundle off. | Read `packages/boot/plugin-manager/README.md` |
| The tool `plugin_manager` of DSH needs an approval for each call. A failed install names each blocked build script under `pendingBuilds`. | Read `packages/boot/plugin-manager/README.md` |
| DSH has one inspect tool, `cordis_inspect`. Its providers are `Service`, `Event`, `Config`, `Runtime`, and `Tool`. | Read `packages/extensions/tool-cordis/src/index.ts` and `packages/extensions/cordis-host-runner/README.md` |
| The generated catalog `SERVICE_API` has 127 services. The package does not export the file of the catalog. | Counted the keys in `packages/extensions/cordis-host-runner/src/api-catalog.ts`. Read its `package.json`. |
| The service `credentials` has `resolve`, `describe`, `set`, and `unset`. `resolve` gives the value to its caller. | Read the entry `credentials` of `SERVICE_API` |
| The class of the row `cordis-host-runner` injects `tools`. | Read `packages/extensions/cordis-host-runner/src/index.ts` |
| These host rows are on: `plugin-manager`, `credentials`, `storage`, `settings`, `timer`, and `hmr`. The rows `subprocess` and `tool-plugin-manager` are off. | Read `berberine/trim/rows.host.txt` and `berberine/trim/cordis.patch.yml` |
| `widget_install` installs a bundle with `installBundle` of the plugin manager. | Read `berberine/mcp/src/creation.ts` |
| The test gate accepts a bundle only when it injects `widgets` and `timer`. | Read `berberine/mcp/src/testrun-child.ts` |
| The type of a host half, `WidgetContext`, has `widgets`, `logger`, `timeout`, `interval`, and `effect`. It has no `on`. | Read `berberine/mcp/widget/widget.d.ts` |
| The code of the modes says that `kit` and `plugin` join the list later. | Read `berberine/mcp/src/index.ts` |
| The credentials file is `.credentials.yaml`. | Read `packages/credentials/credentials-local/src/index.ts` |
| The kit writes `dangerouslyAllowAllBuilds: true` and `minimumReleaseAge: 1440`. | Read `berberine/kit/src/folder.ts` |

The planning session ran these on 2026-12-04, and did not run them again:

| Fact | How |
|---|---|
| pnpm 11.28.5 has the commands `ignored-builds` and `approve-builds`. Its `add` has the options `--allow-build` and `--ignore-scripts`. | Ran `pnpm help` for each command |
| The global `fetch` works in a host half. | Read the widget runtime, at `origin/main` `7ff01815c4` |

The review of 2026-12-08 read these at `origin/main` `c5452dba7e`. The spike `grants.spikes.preview` ran the pnpm facts (`grants_preview_spike`).

| Fact | How |
|---|---|
| `widget_await` is not in the code, and `tool()` passes no abort signal to a handler. | Searched `berberine/` and `tools/`. Read `berberine/mcp/src/index.ts`. |
| The stdio adapter has a send budget of 10 s. | Read `berberine/mcp/src/adapter.ts` |
| A kit change can run for 600 s. | Read `berberine/kit/src/index.ts` |
| `kitAdd` and `kitRemove` of `main` refuse with `kit-busy` while a change runs. | Read `berberine/widget-main/src/index.ts` |
| The domain `widgets` has a table `requests` for the records of widget calls. | Read `berberine/widgets/src/index.ts` |
| The agent writes the title of its widget. | Read `berberine/mcp/src/creation.ts` |
| `KitErrorCode` has `in-core`, `not-found`, `install-failed`, and `kit-unavailable`. | Read `berberine/kit/src/index.ts` |
| A preview with `--lockfile-only` and a frozen install runs no install script, and `.modules.yaml` names each skipped script in `ignoredBuilds`. | Ran, `grants_preview_spike` |
| An apply from the preview lockfile, offline and with the lockfile trusted, installs the versions of the preview, also after a newer version comes in the range. | Ran, `grants_preview_spike` |
| A tag whose newest version is in the wait of 24 hours gives an older version and does not fail. | Ran `typescript@next`, `grants_preview_spike` |

## Provisional choices `grants.provisional`

The operator has not decided these items. A later decision can change each one.

| Item | Choice |
|---|---|
| Consent place | A card in the Widgets tab of the main widget |
| Signal of a new request | A mark on the menu bar icon, and one notification when the number of waiting requests goes from 0 to more. The panel does not open by itself. |
| Slug of a request | Can name a widget that is not installed yet |
| Target of a package request | The package name, with no version |
| Allow while a kit change runs | Off, with a note |
| Install scripts of a package Allow | One Allow runs each script of the add. The card names each one. |
| Trust data of the package card | Publishers, date of the first release, and the downloads of the last week |
| Which plugins an agent can ask for | Each host row of the app, except the rows of `grants.kinds` |
| What the agent names | A plugin. The grant is for each service of that plugin. |
| How an agent finds a plugin | `plugin_find` and `plugin_describe`, with no full list |
| Size of a `plugin_find` answer | 5 plugins by default, 20 at most |
| Scope of a plugin Allow | One widget |
| Scope of a package Allow | The whole kit |
| A plugin that needs another plugin | One request for each plugin. The host turns on only the row of the request. |
| Wait for a row to run | 10 s |
| Secrets | Only with the plugin `credentials`. The agent gives the names, and the operator gives the values on the card. |
| A widget with no grant | The host installs it with its row off, in the state `waiting-plugin` |
| Text of the plugin card | The text of DSH, as it is |
| Wait of a request tool | 25 s by default, 45 s at most |
| Life of a waiting request | 7 days |
| Limit of waiting requests | 8 |
| Length of the reason | 280 characters |
| After a Deny | No new card for that target until the operator clears the deny |
| Cancel by the agent | None |
| `kit_add` and the agent setting of `kit.tools` | `kit_request` replaces them |
| Last grant of a plugin goes away | The host turns the row off, if a grant turned it on |

## Spikes `grants.spikes`

| Name | Question | Blocks |
|---|---|---|
| `grants.spikes.preview` | Which pnpm commands make the preview, and then add exactly its packages? Done on 2026-12-08: `docs/explore/widget-system/grants-preview-spike.md` (`grants_preview_spike`). | Nothing now |
| `grants.spikes.notification` | Does a notification of Electron main show for a menu bar app with `LSUIElement`, in the dev run and in the packaged app? | Only the notification of `grants.card` |
| `grants.spikes.row_on` | Does `setPluginEnabled` turn on a row that the trim patch turns off, with no restart? Does the row `subprocess` then run, and does a host half get `ctx.subprocess`? | `grants.plugins` |
| `grants.spikes.gates` | How do the compile gate and the test gate accept a host half that injects a service of DSH, or that listens to an event? The test gate has only a stand-in for `widgets`, and the real `timer`. | `grants.plugins` |
| `grants.spikes.catalog` | Which data gives, for a row that is off, the services that it gives and the services that it needs? Can the MCP server read `SERVICE_API` when the row `cordis-host-runner` does not run? Which off rows run without the agent rows? | `grants.plugins` |

## To do `grants.todo`

| Name | Weight | What | Blocks |
|---|---|---|---|
| `grants.todo.plugin_search` | Important | Let an agent search the plugins, so that the answer has only the plugins that fit its need. | The plan of `grants.plugins` |

On 2026-12-04, the operator said this about a search of the plugins: "this is rather the better thing to do if we want to save some tokens for the user". The operator marked it as a to-do and as important.

`grants.tools.find` is the first design of the search. The operator has not seen it. The to-do stays open until the operator accepts a design.

## Open points `grants.open`

None waits for the operator.

On 2026-12-06, the operator closed the point about Creator mode for a common user (`grants.direction`).

## History `grants.history`

- On 2026-12-04, the planning session wrote the first text ([Ronitron007/deepWidgets#256](https://github.com/Ronitron007/deepWidgets/pull/256)). It took "the ecosystem of dedicated plugins and widgets that berberine provides" as a new catalog of plugins that come with the app. Each plugin had a manifest with `needs` and `sends`, and it sent data through the bridge `PluginBridge`.

- On 2026-12-05, the operator said that this was wrong. The plugins are the plugins of DSH, and nobody writes a new one.

- On 2026-12-06, the planning session wrote this text. It has no new catalog, no manifest, and no bridge. The parts `grants.dsh`, `grants.tools.find`, `grants.data`, and `grants.rows` are new. The request, the card, the package half, and the Settings section stay.

- On 2026-12-08, a Fable review and the spike `grants.spikes.preview` changed the package half (`grants.review`).

## The review of 2026-12-08 `grants.review`

A Fable reviewer read this spec at `origin/main` `c5452dba7e`. The table maps each finding to its change.

| Finding | Change |
|---|---|
| `widget_await` is not in the code. | `grants.units` names `turn.await` and `turn.desktop_path` as needs. `grants.tools.wait` takes the abort signal and `server-stopped` from `turn.await`. |
| An agent loses the result of a request after a timeout. | The tools take `{ id }` (`grants.tools`, `grants.tools.answers`). |
| `applying` makes the agent call again and again. | The wait holds until a state with no next state (`grants.tools.wait`). |
| No state while the preview runs. Allow could install other versions. | The state `previewing`, and an apply from the preview lockfile (`grants.request.states`, `grants.preview`, `grants.apply`) |
| The card said that only three parts come from the agent. | `grants.card.common` names each part that the agent writes. The package card gets the trust data. |
| One Allow runs each install script. | Accepted as a limit (`grants.limits`). A choice for each script needs a kit change (`grants.later`). |
| A widget that is not installed yet has no slug. | A slug with no widget is valid (`grants.request`, `grants.tools.refusals`). |
| `x`, `x@4`, and `x@^4` gave 3 cards. | The target of a package is its name (`grants.request`). |
| Many notifications, and one limit for all agents | One notification when the count goes from 0 (`grants.card`). The shared limit is accepted until `mcp_consent` (`grants.limits`). A Deny with a note is not in this spec. |
| One unit was too big. | Four units for the package half, each with a check (`grants.units`) |
| Junior traps: the table `requests`, old paths, the place of "Plugins", the owner of the store, Allow during a kit change, a mode that turns off | The service `grants` and its file (`grants.request`), new paths, "Plugins" under Advanced (`grants.settings`), Allow off while the kit is busy (`grants.card.package`), and cards that stay when a mode turns off (`grants.tools`) |

## Not in this spec `grants.later`

- A plugin that an agent writes, as Creator mode of DSH permits. The operator made this a goal for later (`grants.direction`).

- A plugin that is not a host row of the app, such as a DSH package with no row

- One request that turns on a plugin and each plugin that it needs

- Data for one agent only, such as the cards of one player in a game

- A text for each plugin card that an operator who is not a developer can use

- A sign-in with OAuth for a plugin

- A standing Allow for one agent or for one kind of request

- A grant that the operator gives with no request

- A fence that stops a host half with no grant (`deferred.permission_layer`)

- A grant for some names of `credentials` only

- A request to remove a package (`kit_remove` stays with `kit.tools`)

- Packages for the host half of a widget (`kit.host_extras`)

- A choice for each install script of a package Allow (`kit.build_scripts`)

- A Deny with a note of the operator to the agent

- A limit of requests for each agent
