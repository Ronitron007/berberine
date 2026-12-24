# Small fixes for agents `agent_fixes`

These fixes help an agent reach its first useful instruction sooner, and do the right thing. On 2026-12-23, four agents looked for them in the code, in the live answers, and in 21 days of chats. The operator approved all of them on the same day.

A fix adds no step to a call that works today, and no call that works today starts to fail.

## Answers `agent_fixes.answers`

### Errors say what to do `agent_fixes.errors`

- The next step of `handler-error` is: "The action stored nothing. If the message says what to change, change it and call again. If not, tell the user the message." This replaces the text in `commit_at_end`.

- `unknown-action` names the actions of the widget.

- `unknown-widget` names the slugs of the widgets that exist, without `main`.

- `invalid-args` of an action gives the JSON Schema of its `args` in the field `args`. A schema over 4,000 characters is left out, and the next step names `widget_describe`.

- `invalid-args` of a tool input tells the agent to fix the input as the message says. It does not name `widget_describe`.

- `widget-failed` gives `source`, the folder of the widget, when there is one. Its next step says to fix the files there and to call `widget_reload`. `widget_await` gives `widget-failed` for such a slug, not `unknown-widget`.

### A dropped field shows `agent_fixes.ignored`

- When a tool input or the `args` of an action have a field that the schema does not know, the call runs as today. The answer gets `ignored` with the names of these fields.

- An answer with no dropped field has no `ignored`.

- For the `args` of an action, `ignored` also gives the path of a nested field, such as `point.z` or `items[0].naem`. For the input of a tool, only the top level counts. A schema that takes any key drops nothing. For a union, a field counts only when no member has it.

### A wait that can not end `agent_fixes.await`

- `widget_await` with `slugs` and `actions` gives `unknown-action` at once only when all of these are true. `kinds` has only `call` and `state`. No widget in `slugs` has a mutation with a name in `actions`. No change after `since` matches. The error names the mutations.

- With no `slugs`, the call waits as today, because a widget can register later.

### Listen only when needed `agent_fixes.listen`

- `LISTEN_HINT` starts with the condition of the server text: listen only when the user must answer you through this widget. Then it gives the short rule and names the part "Keep listening" of the guide of `interact`. This narrows `listen_loop.hints`.

### The first text `agent_fixes.first_text`

- The server instructions say to call `berberine_modes`, the guide of `interact`, and `widget_list` together, in one step. "Modes first" stays for each later choice of a mode.

- They also say: if your client loads tools on demand, load the tools of berberine that you need in one request.

- The text gets no longer than it is today.

### A drawing that the user can not see `agent_fixes.shown`

- `shown: false` gets a `nextStep`. For `minimised`: the user does not see it. If they asked to see it, call `window_set` with `minimised` false. If not, tell them that it is in the dock.

- For `not shown yet`: take a `widget_screenshot`.

- The host does not open the window by itself (`window_manager.agent_minimise`).

### Who made a change `agent_fixes.by`

- The description of `widget_changes` and the guide of `interact` say what `by` means. `page` is the window of the widget, most often the user. `subscription:<slug>` is a linked widget. The actions `seen` and `measured` are reports of the page, not input of the user.

### A shorter description `agent_fixes.describe`

- The schema of `args` shows the input side, so a field with a default is not in `required`. It has no `$schema` line.

- An action whose description starts with "Only for the page" keeps its name, kind, and description in `widget_describe`, and has no `args` and no `returns`.

### An old page `agent_fixes.stale_page`

- `widget_describe` gives `stalePage: true` when the page is from an older build, with the rule of the panel (`installer.stalePages`). The hint says: when the page looks old or wrong, call `widget_reload` first. A current page has no such field.

## App `agent_fixes.app`

- **Tools after an update:** when the stdio adapter binds to a new host, it sends `notifications/tools/list_changed`. It does not send it for the first host of a connection. Thus an open chat gets the new tools after an app update.

- **Screenshots:** when `capturePage()` rejects, `widget_screenshot` tries the DevTools capture of a minimised window one time, inside the same time limit. When that fails too, the first error goes to the agent.

- **A covered window:** `window_set` of an agent with `minimised` false on a window that is on screen brings it above the other windows, without the focus. The same call of a page or of a script of the app does not change.

The state of the runs in the desktop app on 2026-12-23:

- **A chat that stays open over a restart of the app, and a covered window:** each passed two times with `DSH_SMOKE_AGENT_FIXES=1`. An update to another version and a widget on another desktop are not tested.

- **The screenshot retry:** no run proves it. With the display asleep, `capturePage()` gave the image, so the retry did not run. `widget_screenshot` failed 6 times in past sessions on 2026-12-16 and 2026-12-17, with "Current display surface not available for capture" or "UnknownVizError". The cause is not known.
