# Requests and grants `grants`

**Proposed on 2026-12-04. Written again on 2026-12-06 for the plugins of DSH.** This spec adds one flow. An agent asks for a plugin of DSH or for an npm package. The operator answers in the app. After an Allow, the host lets one widget use the plugin, or the kit adds the package. The host half of that widget then gets data from the plugin.

The operator gave the direction from 2026-12-04 to 2026-12-06 (`grants.direction`). The planning session made each other call, with no review of the operator. The operator can change each one (`grants.provisional`).

The first text of this spec was wrong on one point, and `grants.history` gives that point.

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
| `inspect(spec)`, `pendingBuilds`, and `approvedBuilds` of the plugin manager | They read a package before the install, and they name each build script that pnpm blocks. | The kit does not use them. | Candidates for the spike `grants.spikes.preview` |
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

- a row of deepWidgets (`deepwidgets-*`), the row of a widget, or a row that the plugin manager does not let a caller change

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
| `spec` | For the kind `package`: the package spec |
| `slug` | The slug of the widget. The kind `plugin` needs it. For the kind `package`, it only tells the operator which widget needs the package. |
| `by` | The agent id of the MCP token. Until `mcp_consent` ships, the agent gives this name itself (`gap.token`). |
| `reason` | Text of the agent, 1 to 280 characters |
| `at` | The time of the request |
| `state` | A state of `grants.request.states` |
| `preview` | For the kind `package`: the result of the preview (`grants.preview`) |
| `error` | For the state `failed`: a code and a message |

The target of a request is the plugin with the slug, or the package spec.

### The states `grants.request.states`

| State | Meaning | Next states |
|---|---|---|
| `waiting` | The card shows, and the operator has not answered. | `applying`, `denied`, `cancelled`, `expired` |
| `applying` | The operator selected Allow, and the host does the work. | `done`, `failed` |
| `done` | The grant exists, or the kit holds the package. | None |
| `failed` | The work failed. The kit and the grants did not change. | None |
| `denied` | The operator selected Deny. | None |
| `cancelled` | The operator removed the widget of the request with Remove in the main widget. | None |
| `expired` | No answer came in 7 days. | None |

- One target has at most one request in `waiting` or `applying`. A second ask for the same target gives the same request.

- An ask for a target that is already there makes no request, and it answers `done` at once. A plugin target is there when its grant exists. A package target is there when the kit holds a version that the spec accepts.

- After a Deny, a new ask for the same target answers `denied` at once and shows no card. The deny of a package is for its name, with each version. The deny stays until the operator clears it (`grants.settings`).

- At most 8 requests can wait at one time. The next ask gets `too-many-requests`.

- The host keeps each request in storage. Thus a request stays through a host restart.

- At a start, the host looks for each request in `applying`, and it reads the grants or the kit. If the change is there, the request becomes `done`. If not, the request becomes `failed` with the code `interrupted`.

- The host keeps the last 50 requests that have no next state.

## The agent tools `grants.tools`

The tools are in the modes `plugin` and `kit`. The spec `modes` already names both modes in its full list. Each mode gets a setting, `modes.plugin` and `modes.kit`, and a switch in the Settings tab (`main_widget.settings`). When a mode is off, its tools answer `mode-off`, and no card shows.

| Tool | Mode | Input | What it does |
|---|---|---|---|
| `plugin_find` | `plugin` | `{ query, limit? }` | Gives the plugins that match some words |
| `plugin_describe` | `plugin` | `{ plugin, service? }` | Gives one plugin, or the methods of one of its services |
| `plugin_request` | `plugin` | `{ plugin, slug, reason, secrets?, waitMs? }` | Asks for one plugin for one widget |
| `kit_request` | `kit` | `{ spec, reason, slug?, waitMs? }` | Asks for one package |

### How an agent finds a plugin `grants.tools.find`

No tool gives the full list of plugins. The app has 230 host rows, and the operator pays for each token of an answer. The two tools work as `cordis_inspect` of DSH does. The first tool gives a short list, and the second tool gives one exact entry.

- `plugin_find` compares the words of `query` with the texts of each plugin. The texts are its id, its module name, its title, and its description. The key and the summary of each of its services are also texts.

- `plugin_find` gives at most `limit` plugins, with the best match first. `limit` is 5 by default and at most 20. The answer also has the number of all matches.

- Each plugin of the answer has its id, its title, and one sentence of its description. It also has the keys of its services, and it says whether the row is on.

- `plugin_describe` with no `service` gives one plugin. The answer has its id, its module name, its full description, each service with its summary, and each slug that has a grant.

- `plugin_describe` with a `service` gives the methods of that service. Each method has its signature, its description, and the types that it names. The data comes from the catalog of DSH (`grants.dsh`).

- Neither tool gives a plugin that an agent can not ask for (`grants.kinds`).

### The wait `grants.tools.wait`

- A request tool waits for the answer of the operator. `waitMs` is 25000 by default and at most 45000, as the wait of `widget_await` (`docs/specs/widget-turn-delivery.md`). With `waitMs` 0, the tool answers at once.

- When the wait ends with no answer, the tool gives the state `waiting`. The agent can call the tool again with the same input, and the tool waits again.

- The agent does not have to wait. The Allow has its full effect with no agent call.

### The answers `grants.tools.answers`

Each answer has the request id and the state.

| State | What the answer adds | Next step for the agent |
|---|---|---|
| `waiting` | Nothing | Tell the user that a request waits in the panel of the app. Call the tool again to wait. |
| `applying` | Nothing | Call the tool again. |
| `done` | For a plugin, the key of each of its services. For a package, the exact version and the kit version. | Use the service, or import the package. |
| `denied` | The time of the Deny | Do not ask again. Do the task without the target, or tell the user. |
| `failed` | A code and a message | Read the code. Correct the input, or tell the user. |
| `expired` | Nothing | Ask again only if the user asks for it. |

### The refusals `grants.tools.refusals`

A refusal makes no request.

| Code | Cause |
|---|---|
| `mode-off` | The mode is off (`modes.refusal`). |
| `bad-query` | The query has no word of 2 or more characters. |
| `unknown-plugin` | No plugin that an agent can ask for has that id (`grants.kinds`). |
| `unknown-service` | The plugin has no service with that key. |
| `unknown-widget` | No widget has that slug. The slug `main` also gets this code. |
| `bad-secrets` | The request has `secrets`, and the plugin is not `credentials`. A name that is not a credential name also gets this code. |
| `not-found` | The spec is not a registry name with an optional version or range (`kit.pane.actions`). |
| `in-core` | The package is a core package. |
| `bad-reason` | The reason is empty, or it is longer than 280 characters. |
| `too-many-requests` | 8 requests wait. |
| `kit-unavailable` | The kit is unavailable (`kit.service.errors`). |

### The install `grants.tools.install`

- A host half names each service that it uses in the `inject` list of its bundle. Today the gates accept only `widgets` and `timer` (`deepwidgets/mcp/src/testrun-child.ts`). The unit `grants.plugins` makes the gates accept each service of a DSH plugin (`grants.spikes.gates`).

- `widget_install` accepts a bundle that names a service with no grant. The host installs the bundle with its row off. The widget then has the state `waiting-plugin`, and the main widget shows that state.

- The answer of that install names each plugin with no grant, and the tool `plugin_request`.

- When a page imports a package that the kit does not hold, the page gates refuse the install. The refusal names the tool `kit_request` as the next step.

## The card `grants.card`

- The Widgets tab of the main widget gets the section "Requests", above the list of widgets. The section shows only while a request is in `waiting` or `applying`.

- The menu bar icon shows a mark while a request waits. The host sends the number of waiting requests to Electron main, as it sends the page state (`deepwidgets-pages`).

- Electron main shows one notification for each new request. A click on it opens the panel on the Widgets tab.

- The panel does not open by itself, because an open panel takes the keys from the app of the operator.

### The parts of each card `grants.card.common`

| Part | Content | Source |
|---|---|---|
| Asked by | The agent id. Until `mcp_consent` ships, a note says that the agent gave this name itself. | The MCP token |
| For | The title and the slug of the widget, when the request has a slug | The widget records |
| Reason | The reason, with the label "Text of the agent" | The agent |
| Allow and Deny | The two buttons | The app |

- Only the agent id, the reason, and the names of the secrets come from the agent. The card shows them as plain text, with no link and no markup.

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
| Package | The name, and the exact version that the preview found |
| Registry data | The time of the release, the license, the size, and a note when npm marks the version as deprecated |
| Comes with | The number and the names of the other packages that the add brings |
| Install scripts | Each package of the add that has an install script. A note says that these scripts run on this Mac after the Allow. |
| Replaces | The version that the kit holds now, when the add changes it |

### The preview `grants.preview`

- Before a package card shows, the kit makes a preview of the add. The preview finds the exact versions and the packages with an install script. It runs no install script, and it does not change the current kit version.

- The preview does not hold the lock of the kit while the card waits (`kit.service.lock`).

- If the preview fails, the request becomes `failed` at once with a code of `kit.service.errors`, and no card shows. Examples are a name that npm does not have, a version in the wait of 24 hours (`kit.release_hold`), and a package of `kit.refuseBuilds`.

- After the Allow, the kit adds exactly the packages of the preview. If the kit can not do this, the request becomes `failed` with the code `preview-stale`, and the kit does not change.

- The spike `grants.spikes.preview` finds the pnpm commands.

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

For a package, the host does these steps:

1. Tell the kit to add the packages of the preview (`kit.service.calls`).

2. Set the request to `done`, with the exact version and the kit version.

If the add fails, the kit does not change, and the request becomes `failed` with the code of the kit.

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

The Settings tab of the main widget gets the section "Plugins", after "Widget kit".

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

## The units `grants.units`

| Unit | What it builds | What it needs first |
|---|---|---|
| `grants.packages` | The request store and its states. The section "Requests", the card, the menu bar mark, and the notification. The mode `kit` with `kit_request`. The preview and the package card. | The spike `grants.spikes.preview` |
| `grants.plugins` | The mode `plugin` with `plugin_find`, `plugin_describe`, and `plugin_request`. The plugin card with its secrets. The grants, the check at the install, the state `waiting-plugin`, and the section "Plugins". | `grants.packages`, and the spikes `grants.spikes.row_on`, `grants.spikes.gates`, and `grants.spikes.catalog` |

`grants.packages` comes first, because the kit exists and each spike of `grants.plugins` is open. The plan of each unit goes in `docs/plans/`.

## Checked facts `grants.checked`

The planning session read or ran each of these on 2026-12-06, at `origin/main` `2f1ce407f4`.

| Fact | How |
|---|---|
| `POST /mcp/token` gives a token to each loopback caller, and the caller names its own agent label. | Read `deepwidgets/mcp/src/index.ts` |
| The plugin manager has `setPluginEnabled(id, enabled)`, `listPlugins()`, and `inspect(spec)`. | Read `packages/boot/plugin-manager/src/index.ts` |
| One entry of the plugin inventory has `entryId`, `moduleName`, `meta` with a title and a description, `enabled`, and `fiberPhase`. | Read `packages/host/plugin-inventory/src/types.ts` and `packages/util/package-manifest/src/types.ts` |
| `listPlugins()` marks a row that a caller can not change with `management-required` or `unaddressable`. | Read `packages/boot/plugin-manager/src/index.ts` |
| A toggle of a row writes only `disabled` in the patch of the profile. An install can leave a new bundle off. | Read `packages/boot/plugin-manager/README.md` |
| The tool `plugin_manager` of DSH needs an approval for each call. A failed install names each blocked build script under `pendingBuilds`. | Read `packages/boot/plugin-manager/README.md` |
| DSH has one inspect tool, `cordis_inspect`. Its providers are `Service`, `Event`, `Config`, `Runtime`, and `Tool`. | Read `packages/extensions/tool-cordis/src/index.ts` and `packages/extensions/cordis-host-runner/README.md` |
| The generated catalog `SERVICE_API` has 127 services. The package does not export the file of the catalog. | Counted the keys in `packages/extensions/cordis-host-runner/src/api-catalog.ts`. Read its `package.json`. |
| The service `credentials` has `resolve`, `describe`, `set`, and `unset`. `resolve` gives the value to its caller. | Read the entry `credentials` of `SERVICE_API` |
| The class of the row `cordis-host-runner` injects `tools`. | Read `packages/extensions/cordis-host-runner/src/index.ts` |
| These host rows are on: `plugin-manager`, `credentials`, `storage`, `settings`, `timer`, and `hmr`. The rows `subprocess` and `tool-plugin-manager` are off. | Read `deepwidgets/trim/rows.host.txt` and `deepwidgets/trim/cordis.patch.yml` |
| `widget_install` installs a bundle with `installBundle` of the plugin manager. | Read `deepwidgets/mcp/src/creation.ts` |
| The test gate accepts a bundle only when it injects `widgets` and `timer`. | Read `deepwidgets/mcp/src/testrun-child.ts` |
| The type of a host half, `WidgetContext`, has `widgets`, `logger`, `timeout`, `interval`, and `effect`. It has no `on`. | Read `deepwidgets/mcp/widget/widget.d.ts` |
| The code of the modes says that `kit` and `plugin` join the list later. | Read `deepwidgets/mcp/src/index.ts` |
| The credentials file is `.credentials.yaml`. | Read `packages/credentials/credentials-local/src/index.ts` |
| The kit writes `dangerouslyAllowAllBuilds: true` and `minimumReleaseAge: 1440`. | Read `deepwidgets/kit/src/folder.ts` |

The planning session ran these on 2026-12-04, and did not run them again:

| Fact | How |
|---|---|
| pnpm 11.28.5 has the commands `ignored-builds` and `approve-builds`. Its `add` has the options `--allow-build` and `--ignore-scripts`. | Ran `pnpm help` for each command |
| The global `fetch` works in a host half. | Read the widget runtime, at `origin/main` `7ff01815c4` |

## Provisional choices `grants.provisional`

The operator has not decided these items. A later decision can change each one.

| Item | Choice |
|---|---|
| Consent place | A card in the Widgets tab of the main widget |
| Signal of a new request | A mark on the menu bar icon and one notification. The panel does not open by itself. |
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
| `grants.spikes.preview` | Which pnpm commands make the preview, and then add exactly its packages? The candidates are the commands and options of `grants.checked`, and `inspect(spec)` with `pendingBuilds` of the plugin manager. | `grants.packages` |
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
