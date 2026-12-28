# An agent can reach every widget `widget_reach`

An agent sees each widget that the user has, with its status, and can turn one on. The operator gave the direction on 2026-12-23.

## Problem `widget_reach.problem`

`widget_list` gives only the live widgets. On 2026-12-23, an agent saw 15 widgets, and 18 more had a folder in the profile. The agent can not see that a widget is off, and it can not turn the widget on. The error for such a widget is "no widget". Thus an agent makes a second widget, or tells the user that the first one does not exist.

The panel of the app has all of this: the full list, the status, and Turn on.

## Decisions `widget_reach.decided`

| Decision | Source |
|---|---|
| `widget_list` gives each widget, also one that is off, with its status | The operator, 2026-12-23 |
| An agent can turn a widget off, only when the user asks to turn that widget off. | The operator, feature request, built on 2026-12-24 |
| An agent can turn a widget on. This replaces the part of `window_manager.one_state` of 2026-12-16 that says that only the operator can. | The operator, 2026-12-23 |

## The list `widget_reach.list`

- Each row has `status`:

| `status` | Meaning |
|---|---|
| `on` | The widget runs. |
| `off` | The widget is installed and turned off. |
| `failed` | The widget is quarantined, or its row did not register. `failed` gives the reason, as today. |
| `safe-mode` | Safe mode keeps the widget off. `off` gives the message, as today. |

- A row with the status `on` has `minimised: true` when its window is in the dock.

- `title` is the name that the user sees. `codeTitle` is the title in the widget code. A row has `codeTitle` only when the two differ.

- Each row has `about`, the line of `contract.about` that says what the widget is for. A row leaves it out when no line is known.

- A row with the status `off` has no `rev` and no `programRev`. It has the title and `about` that the installer stored at the last install. A bundle from before this spec has neither, so its title is its slug.

- The rows that are on come first. Thus an agent that looks for a fitting widget meets a running one before one that is off.

- `main` and the second bundle name of a slug (`<slug>.b`) never show.

- The panel and `widget_list` get the status from the same function. There is no second copy of that logic.

- The description of the tool tells the statuses, and says to call the tool again for each new request, because widgets come and go.

## Turn on `widget_reach.turn_on`

- The new tool `widget_turn_on` takes a slug. It is in the mode `window`, so the setting `modes.window` also turns it off.

- It uses the same path as Turn on of the panel: `installer.turn` and `setPluginEnabled`. It clears the stored Turn off, so the widget stays on after a restart.

- It answers when the widget is live, with the row of `widget_list`. When the widget throws at its start, the answer is `widget-failed` with its reason. The Turn on stays stored, so a fixed reinstall comes up on.

- It answers in at most 20 s. After that it gives `timeout`, and the Turn on goes on in the host. A second call while the start still runs gives `timeout` after about 5 s.

- When the host stops during the call, the answer is `server-stopped`, never `unknown-widget`.

- While the start of an installed widget still runs, each tool with a slug gives `timeout`, never `unknown-widget`.

- A widget that is on already gives its row, and nothing changes.

- The window comes back as it was. A minimised window stays minimised, and `window_set` opens it.

- It refuses `main` and an unknown slug with `unknown-widget`, a quarantined widget with `widget-failed`, and safe mode with `safe-mode`. Each refusal changes nothing.

- The description says when to use it: only when the request of the user needs this widget. The agent then tells the user that it turned the widget on.

- The tool `widget_turn_off` turns a widget off (`widget_reach.turn_off`).

## Turn off `widget_reach.turn_off`

- The tool `widget_turn_off` takes a slug. It is in the mode `window`, and it uses the path of Turn off in the panel. The state and the window data stay. The widget stays off after a restart.

- An agent uses it only when the user asks to turn that widget off, and then tells the user. For a window that is in the way, the agent minimises it.

- `main` and an unknown slug give `unknown-widget`. A widget that is off already gives its row with no change.

- A held `widget_await` ends with `removed`. When its `kinds` leave out `removed`, it ends at its time limit.

- A linked widget keeps its last value. The link works again after a Turn on.

- Calls of `widget_turn_on` and `widget_turn_off` for one slug run in order. This order does not cover a click in the panel at the same moment.

- After 20 s the answer is `timeout`, and the Turn off goes on in the host.

## Errors `widget_reach.errors`

- The new code `widget-off` is for a slug that is installed and turned off. The message is "<slug> is turned off".

- `widget_describe`, `widget_call`, `widget_changes`, `widget_await`, `widget_screenshot`, `window_get`, and `window_set` give it, in place of `unknown-widget` and `no-window`.

- `widget_memory` also gives `widget-off` for a slug that is turned off.

- `widget_changes` with `since` and a slug that is turned off still gives the change feed.

- The next step names `widget_turn_on`. When the mode `window` is off, the next step says to tell the user that the panel can turn the widget on.

- A slug that is not installed keeps `unknown-widget`.

## What stays `widget_reach.same`

- A Turn off of the user or of an agent stays through a reinstall, a reload, and an agent `widget_remove`. Only a Turn on, from the panel or from `widget_turn_on`, and the Remove of `main` clear it.

- An agent still gets no action of `main`.

- The answers for a widget that is on keep each field that they have today.

## Checks `widget_reach.checks`

A host check runs these steps over MCP, with two agent widgets:

1. Turn one off as the panel does. `widget_list` must give both, with `off` for that one, its title, and its `about`.

2. Each tool of `widget_reach.errors` must give `widget-off` for that slug, and `unknown-widget` for a slug that does not exist.

3. `widget_turn_on` must answer with the status `on`. A `widget_call` right after it must work, and the state must be the state from before the Turn off.

4. After a host start, the widget must still be on.

5. A second `widget_turn_on` must change nothing.

6. With `modes.window` false, `widget_turn_on` must give `mode-off`, and the next step of `widget-off` must not name it.

7. A quarantined widget must give `widget-failed`.

The list with 20 widgets must answer in at most 50 ms at the median on the Mac of the operator.
