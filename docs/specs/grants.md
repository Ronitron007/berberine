# Requests and grants `grants`

**Proposed on 2026-12-04.** This spec adds one flow. An agent asks for a plugin or for an npm package. The operator answers in the app. After an Allow, the host turns the plugin on, or the kit adds the package. A plugin then sends data to the widget that uses it.

The operator gave the direction on 2026-12-04 (`grants.direction`). The planning session made each other call, with no review of the operator. The operator can change each one (`grants.provisional`).

## The direction `grants.direction`

The operator said these things on 2026-12-04. They are the only decided parts of this spec.

| The operator said | What this spec takes from it |
|---|---|
| "a agent can request any relevant plugin to be used in the host" | An agent asks through an MCP tool, and the agent names the plugin. |
| "once the user consents for it" | Nothing changes before the operator selects Allow. |
| "the plugin pushes data to the widget that it may need" | The plugin sends data to the widget through the bridge (`grants.send`). |
| "the ecosystem of dedicated plugins and widgets that berberine provides" | An agent can ask only for a plugin of the catalog, which comes with the app. |
| "the consent flow should also have things for npm packages" | The same flow adds a package to the kit. |

## How this spec fits the earlier decisions `grants.fit`

- `docs/specs/product-direction.md` says that no MCP tool installs a plugin by itself. This spec keeps that rule. An agent only asks, and the operator decides in the main widget.

- `kit.later` planned the tool `kit_add`, and a setting that lets agents add packages (`kit.tools`). The tool `kit_request` replaces both. The tools `kit_read`, `kit_describe`, and `kit_remove` stay with `kit.tools`.

- `kit.build_scripts` says that a prompt to the operator replaces the setting `kit.refuseBuilds` later. The package card is the first part of that prompt (`grants.card.package`). The setting stays.

- `standing.later.permissions` asks for a permission before a widget can use a protected plugin. The grant is that permission.

- `deferred.permission_layer` stays open. This flow is not a guard against agent code (`grants.limits`).

## Terms `grants.terms`

- **Plugin:** a Control-Plane plugin of the control-plane brief (`docs/explore/reviews/control-plane-plugins-and-worker-widgets.md`). It is a Cordis row in the host, and it gives one service to widgets.

- **Bridge:** the service `PluginBridge` of that brief. A widget reaches a plugin only through the bridge.

- **Catalog:** the plugins that come with the app. The row of each one stays off until a grant needs it.

- **Package:** an npm package that the kit holds as an extra (`kit.terms`).

- **Request:** one ask of an agent. It names one plugin for one widget, or one package.

- **Card:** the view of one request in the main widget. It has the buttons Allow and Deny.

- **Grant:** the stored Allow for one plugin and one widget.

## What an agent can ask for `grants.kinds`

| Kind | The request names | The Allow is for | After the Allow |
|---|---|---|---|
| `plugin` | One plugin of the catalog, and the slug of one widget | That widget only | The host stores a grant and turns the row of the plugin on. The bridge then serves that widget. |
| `package` | One package spec, such as `date-fns@^4` | The whole kit. Each page can import the package. | The kit adds the package as an extra. |

An agent can not ask for these things:

- a plugin that is not in the catalog, or a plugin that the agent wrote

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
| `plugin_list` | `plugin` | None | Gives each plugin of the catalog: its id, its summary, its `needs`, the data that it sends, and whether its row is on. It also gives each slug that has a grant. |
| `plugin_request` | `plugin` | `{ plugin, slug, reason, waitMs? }` | Asks for one plugin for one widget |
| `kit_request` | `kit` | `{ spec, reason, slug?, waitMs? }` | Asks for one package |

`plugin_list` gives the full catalog in one answer. That answer grows with the catalog, and the operator pays for each token of it. The to-do `grants.todo.plugin_search` puts a search in its place.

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
| `done` | For a plugin, the name of its service. For a package, the exact version and the kit version. | Use the service, or import the package. |
| `denied` | The time of the Deny | Do not ask again. Do the task without the target, or tell the user. |
| `failed` | A code and a message | Read the code. Correct the input, or tell the user. |
| `expired` | Nothing | Ask again only if the user asks for it. |

### The refusals `grants.tools.refusals`

A refusal makes no request.

| Code | Cause |
|---|---|
| `mode-off` | The mode is off (`modes.refusal`). |
| `unknown-plugin` | The catalog has no plugin with that id. |
| `unknown-widget` | No widget has that slug. The slug `main` also gets this code. |
| `not-found` | The spec is not a registry name with an optional version or range (`kit.pane.actions`). |
| `in-core` | The package is a core package. |
| `bad-reason` | The reason is empty, or it is longer than 280 characters. |
| `too-many-requests` | 8 requests wait. |
| `kit-unavailable` | The kit is unavailable (`kit.service.errors`). |

### The install `grants.tools.install`

- A widget names each plugin that it uses in the `inject` list of its bundle, as the brief says. Today the test gate accepts only `widgets` and `timer` (`deepwidgets/mcp/src/testrun-child.ts`). The unit `grants.plugins` makes the gate accept the service of each catalog plugin.

- `widget_install` accepts a bundle that names a plugin with no grant. The widget then waits in the state `waiting-plugin` of the brief. The answer of the install names each plugin with no grant, and the tool `plugin_request`.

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

- Only the agent id and the reason come from the agent. The card shows both as plain text, with no link and no markup.

- Each other part comes from the catalog, from the npm registry, or from the kit.

### The plugin card `grants.card.plugin`

| Part | Content |
|---|---|
| Plugin | The name and the summary of the catalog entry |
| Reach | The `needs` of the catalog entry (`grants.catalog`). They name the network hosts, the secrets, the commands, and the files that the plugin reads or writes. |
| Sends | One line for each kind of data that the plugin sends to the widget |
| Row | "Off. Allow turns it on.", or the number of widgets that use the plugin now |
| Secrets | One field for each needed secret that the service `credentials` does not have |

- Allow is off until each needed secret has a value.

- A secret goes from the card to the service `credentials` through a mutation of `main`. The mutation does not write the secret to a widget state, to the change feed, or to a log.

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

3. If the row of the plugin is off, turn it on with `setPluginEnabled` of the plugin manager.

4. Set the request to `done`.

When the plugin registers with the bridge, the bridge serves the slug, and the widget leaves `waiting-plugin`. If a step fails, the host removes the grant, and the request becomes `failed`. If no other grant needs the row, the host turns it off again.

For a package, the host does these steps:

1. Tell the kit to add the packages of the preview (`kit.service.calls`).

2. Set the request to `done`, with the exact version and the kit version.

If the add fails, the kit does not change, and the request becomes `failed` with the code of the kit.

Each step gives the same result when it runs a second time. Thus the check at a host start is safe (`grants.request.states`).

## The data that a plugin sends `grants.send`

- A plugin sends data to a widget through a topic or the mirror of the bridge. The brief gives the types `BridgedTopicSpec` and `mirror`.

- A topic sends its current value when a widget subscribes. Thus a widget that starts late, or starts again, gets the data.

- The host half of the widget gets each value and writes it to the widget state with `update`. The page and each agent then see it.

- The page does no part of this work. Thus the data arrives when the window is hidden, covered, or on another Space.

- The bridge checks the grant at each call and at each subscribe. With no grant, the answer is `no-grant`.

- Each agent can read each widget state with `widget_describe`. Thus a plugin must not send a secret to a widget.

## The catalog entry `grants.catalog`

The brief puts the manifest of a plugin in the key `deepwidgets` of its `package.json`. This spec adds the keys `needs` and `sends`. The example shows only the form. This spec names no first plugin.

```json
{
  "deepwidgets": {
    "kind": "plugin",
    "service": "youtube",
    "types": "./dist/bridge.d.ts",
    "summary": "View counts and subscriber counts from YouTube",
    "inject": ["pluginBridge", "credentials", "timer"],
    "needs": {
      "network": ["www.googleapis.com"],
      "secrets": ["YOUTUBE_API_KEY"],
      "commands": [],
      "reads": [],
      "writes": []
    },
    "sends": {
      "channel": "The subscriber count and the view count of one channel",
      "video": "The view count of one video"
    }
  }
}
```

- `needs` has five lists: `network`, `secrets`, `commands`, `reads`, and `writes`. An empty list means that the plugin does not need that kind of reach.

- `sends` has one line for each topic or mirror of the plugin.

- The host shows `needs` on the card. The host does not enforce them. The code review of each catalog plugin makes sure that the code agrees with `needs`.

- Each catalog plugin has a row that is off at the first start. Only a grant, or the switch of `grants.settings`, turns it on.

- An app update can change the `needs` of a plugin that is on. The host then turns the row off, and one card shows the new `needs`. Allow turns the row on again for the same widgets.

## Grants in the Settings tab `grants.settings`

The Settings tab of the main widget gets the section "Plugins", after "Widget kit".

| Part | What it shows | What the operator can do |
|---|---|---|
| Catalog | One row for each plugin: its name, its summary, its `needs`, and on or off | Turn a plugin off or on |
| Grants | Under each plugin, each widget with a grant, and the time of the Allow | Revoke one grant |
| Denied | Each denied target, with the agent id and the time | Clear one deny |

- Revoke removes the grant. The bridge stops each topic of that widget. The widget goes to `waiting-plugin` and keeps its state.

- When the operator turns a plugin off, its grants stay. Each widget of the plugin waits in `waiting-plugin`, and it runs again when the plugin is on.

- When the last grant of a plugin goes away, the host turns the row off.

- The operator removes a package in the section "Widget kit" (`kit.pane`). An Add of the operator in that section needs no card.

A grant is for a slug, not for the code of the widget:

- A reinstall, a reload, Turn off, Turn on, and an agent `widget_remove` keep the grant, as they keep the window data (`window_manager.data`).

- The Remove of `main` removes each grant of the slug, and it cancels each waiting request of the slug.

## Limits `grants.limits`

- The rules of this spec hold at the MCP server and at the bridge. Until each widget runs in its own worker, agent code runs in the host with full rights (`standing.permission_gaps`).

- Agent code can add a package (`gap.kit`) and turn a row on (`gap.host_parts`). It can also call the actions of `main`, and thus the Allow (`gap.main_actions`).

- Thus the card is the supported path for an agent that follows the rules. It is not a guard against agent code. `deferred.permission_layer` stays open, and `standing.permission_gaps` gets a line for this spec.

- Until `mcp_consent` ships, the agent id on the card is a name that the agent gave itself.

- The host does not enforce the `needs` of a plugin.

- The service `credentials` keeps each secret in the file `$DSH_HOME/.credentials.yaml`, as plain text with the mode 0600. It does not use the macOS Keychain.

- A grant can not hide data from an agent. Data for one agent only is not in this spec (`grants.later`).

## The units `grants.units`

| Unit | What it builds | What it needs first |
|---|---|---|
| `grants.packages` | The request store and its states. The section "Requests", the card, the menu bar mark, and the notification. The mode `kit` with `kit_request`. The preview and the package card. | The spike `grants.spikes.preview` |
| `grants.plugins` | The catalog entry with `needs` and `sends`. The mode `plugin` with `plugin_list` and `plugin_request`. The plugin card with its secrets. The grants, the check in the bridge, and the section "Plugins". | `grants.packages`, the bridge of the control-plane brief, and the to-do `grants.todo.plugin_search` |

`grants.packages` comes first, because the kit exists and the bridge does not. The plan of each unit goes in `docs/plans/`.

## Checked facts `grants.checked`

The planning session read or ran each of these on 2026-12-04, at `origin/main` `7ff01815c4`.

| Fact | How |
|---|---|
| `POST /mcp/token` gives a token to each loopback caller, and the caller names its own agent label. | Read `deepwidgets/mcp/src/index.ts` |
| The repository has no code for the bridge and none for widget workers. | `git grep PluginBridge` in `deepwidgets` and `apps/desktop/src` found nothing |
| The plugin manager has `setPluginEnabled(id, enabled)`. | Read `packages/boot/plugin-manager/src/index.ts` |
| The test gate accepts a bundle only when it injects `widgets` and `timer`. | Read `deepwidgets/mcp/src/testrun-child.ts` |
| The code of the modes says that `kit` and `plugin` join the list later. | Read `deepwidgets/mcp/src/index.ts` |
| The settings controller has the calls `credentials.describe`, `credentials.set`, and `credentials.unset`. | Read `packages/api/settings-controller/src/credentials.ts` |
| The credentials file is `.credentials.yaml`. | Read `packages/credentials/credentials-local/src/index.ts` |
| The kit writes `dangerouslyAllowAllBuilds: true` and `minimumReleaseAge: 1440`. | Read `deepwidgets/kit/src/folder.ts` |
| pnpm 11.28.5 has the commands `ignored-builds` and `approve-builds`. Its `add` has the options `--allow-build` and `--ignore-scripts`. | Ran `pnpm help` for each command |

## Provisional choices `grants.provisional`

The operator has not decided these items. A later decision can change each one.

| Item | Choice |
|---|---|
| Consent place | A card in the Widgets tab of the main widget |
| Signal of a new request | A mark on the menu bar icon and one notification. The panel does not open by itself. |
| Scope of a plugin Allow | One widget |
| Scope of a package Allow | The whole kit |
| Wait of a request tool | 25 s by default, 45 s at most |
| Life of a waiting request | 7 days |
| Limit of waiting requests | 8 |
| Length of the reason | 280 characters |
| After a Deny | No new card for that target until the operator clears the deny |
| Cancel by the agent | None |
| `kit_add` and the agent setting of `kit.tools` | `kit_request` replaces them |
| Last grant of a plugin goes away | The host turns the row off |

## Spikes `grants.spikes`

| Name | Question | Blocks |
|---|---|---|
| `grants.spikes.preview` | Which pnpm commands make the preview, and then add exactly its packages? The candidates are the commands and options of `grants.checked`. | `grants.packages` |
| `grants.spikes.notification` | Does a notification of Electron main show for a menu bar app with `LSUIElement`, in the dev run and in the packaged app? | Only the notification of `grants.card` |

## To do `grants.todo`

| Name | Weight | What | Blocks |
|---|---|---|---|
| `grants.todo.plugin_search` | Important | Let an agent search the catalog, so that the answer has only the plugins that fit its need. | The plan of `grants.plugins` |

On 2026-12-04, the operator said this about a search of the catalog: "this is rather the better thing to do if we want to save some tokens for the user". The operator marked it as a to-do and as important.

No design of the search exists. The design must give the input of the search, the fields of its answer, and whether `plugin_list` stays.

## Open points `grants.open`

None waits for the operator.

## Not in this spec `grants.later`

- A plugin from outside the catalog, which the operator installs in `main` (the control-plane brief)

- A plugin that an agent writes

- Data for one agent only, such as the cards of one player in a game

- A sign-in with OAuth for a plugin

- A standing Allow for one agent or for one kind of request

- A grant that the operator gives with no request

- A fence that enforces the `needs` of a plugin

- A request to remove a package (`kit_remove` of `kit.tools`)

- An import of an extra in the host half of a widget (`kit.host_extras`)
