# Metrics `metrics`

The operator judges each new feature by the numbers that it moved. This spec says which facts berberine records, and how each number comes from those facts.

The rule of the operator is to record facts first and to read a meaning from them later. Thus no number here holds an opinion, such as "the widget was useful".

## Terms `metrics.terms`

- **Change:** a `widget_install` or a `widget_reload` that ended with success, or a Reload in the panel that did.

- **Ask:** a message that the user typed in a chat with an agent. A message from another session, a task notice, or a tool answer is no ask.

- **Doer:** who made an event. It is `user`, `agent`, or `app`.

- **On screen:** the window of the widget is open and not minimised.

## The events `metrics.events`

berberine writes one line for each event. The line has the time, the version of berberine, the slug of the widget, and the doer. For an agent, it also has the name and the id that the agent has in the call trace (`tool_trace.record`).

| Event | When | Extra fields |
|---|---|---|
| `changed` | An install or a reload ended, also when a gate refused it | `how`: `install` or `reload`. `result`: `ok` or the error code. `isNew`: the slug had no widget before. |
| `removed` | A widget was removed | none |
| `turned` | A widget was turned on or off | `on` |
| `window` | A window setting got a different value. A drag that changes the size and the corner is one `resize`. | `did`: `open`, `minimise`, `move`, `resize`, `layer`, `lock`, or `reset` |
| `shown` | A widget window came on screen | none. The doer is `app`. |
| `used` | The user clicked, typed, or scrolled in the page of a widget | none |
| `acted` | An agent ran an action that can change the widget, and it ended with success | none |
| `failed` | The Host, a page, the app, or an update failed. It is in a file of its own (`failures.record`). | The fields of `failures.fields` |

- `used` and `acted` have at most one line for each widget, doer, and minute. Thus a fast widget does not fill the disk.

- `used` comes from the input events of the window. A timer of the page, or a report of the page such as `seen`, is not use. A key with Command, Control, or Option is not use, because it is often a shortcut.

- No line has text that the user typed, a key, a click position, a window position, the arguments of a call, or an answer.

- A refused install can have no widget name, because the gate stopped before it read the name.

- The change of a window setting is recorded where the host stores it. That place already knows if the user or an agent made the change (`window_manager.data`). Thus the header, the dock, the panel, and the shortcuts need no recorder of their own.

## Where the events are `metrics.files`

- The folder is `$BERBERINE_HOME/berberine/events/`, with JSON Lines files for each UTC day. The code that writes the files of the call trace also writes these files.

- An event stays for 400 days. The folder has at most 50 MiB, and the oldest file goes first.

- The raw events stay, not daily counts. A line has no contents and is small, and a later formula can then use old days too.

- The switch in the Activity tab stops the call trace and the events. Clear deletes only the calls. The tab says that the events stay, and it names the folder.

- A failed write logs one warning. It never delays or fails the action of the user or the agent.

- The files stay on the computer. The spec `usage_data` sends a part of the events, with no name of an own widget.

## The asks `metrics.asks`

berberine does not see the chat. Claude Code writes a log of each chat on the computer. That log has the time of each ask and marks which messages a person typed.

- Only the report of `metrics.report` reads these logs. The app never reads them.

- The report keeps the time of an ask, the id of the chat, and the calls to berberine. It does not store or show the text of a chat. It keeps the times of a log that went away.

- The format of the logs is not public, and it can change. Thus the report shows how many chats and calls it read, and how many lines it could not read.

- One chat can be in more than one file, because a copied chat has the old lines. The report counts each call one time, by its id.

- A call and an event belong together when they have the same widget and the event is inside the time of the call.

## The numbers `metrics.numbers`

Each number shows its count next to it. A time shows its median and its slowest value.

### Fast

| Name | Formula |
|---|---|
| `fast.existing` | From the ask that started the turn to the first of two moments: the agent brings a widget that existed on screen, or the agent acts on a widget that is on screen. One value for each turn. |
| `fast.new` | From the ask that started the turn to the first `shown` after a `changed` with `isNew`. One value for each new widget. |

An ask that arrives while the agent works does not start the clock again. When the agent asks a question back, the clock starts at the answer, because the user did not wait before it.

### Right

| Name | Formula |
|---|---|
| `right.asks` | For each new widget, the number of different asks behind its changes in the first 24 hours. The ask behind a change is the newest ask before it, also one that came while the agent worked. Only widgets whose first 24 hours ended count. |
| `right.hour` | For each new widget, the number of changes in the first 60 minutes. |
| `right.own_changes` | `right.hour` minus the number of asks behind these changes. These are the changes that the agent made with no new ask. |
| `right.header` | The number of `window` and `turned` events for each kind, with the user and the agent apart. |
| `right.closed_soon` | The part of the opens by an agent that the user closed in 60 s. An open is a `window` with `open`, a `turned` on, or a new widget. A close is a `window` with `minimise`, or a `turned` off. |

A close does not count for `right.closed_soon` when the user closed another widget within 1 s of it. That is Minimise all, and it says nothing about one widget.

### Sticks

| Name | Formula |
|---|---|
| `sticks.made` | The number of `changed` events with `isNew` and `ok` for each week. |
| `sticks.weeks` | For each widget, the number of different weeks with a change. The report shows how many widgets have 2 or more. |
| `sticks.again` | Of the widgets that are 14 days old or older, the part with a `used` event from day 7 to day 13. The operator did not confirm this number yet. |

### Which widgets count `metrics.numbers.scope`

The report leaves out each widget whose slug has the word `test`, the built-in widgets, and the changes by the doer `app`. It says how many widgets it left out.

## What stays unmeasured `metrics.unmeasured`

- **Done.** No log says that the user got what they wanted. `right.asks` counts the asks that changed the widget. It cannot see the difference between a finished widget and a widget that the user gave up.

- **The asks of other apps.** The report reads only the logs of Claude Code, in the terminal and in the Claude desktop app. For Codex, Cursor, Antigravity, and the chats of Claude with no log on the computer, it has no `fast` numbers and no `right.asks`. The numbers from events have each agent.

- **A widget that the user only looks at.** A clock on the screen has no input. `sticks.again` misses it.

- **Why the user closed a window.** `right.closed_soon` counts the close and not the reason.

- **Other people.** Each number is about one computer. `usage_data` adds the numbers of other people.

## What the old data already shows `metrics.baseline`

A trial of the formulas read the logs of this computer on 24 December 2026. It found 135 chats with berberine, 2310 different calls, and 111 changes of 40 widgets.

| Number | Value | Limit |
|---|---|---|
| `fast.new` | Median 6.9 minutes, slowest 34.9 minutes, 35 widgets | It ends at the end of the install and not on screen. |
| `fast.existing` | Median 118 s, 7 opens | Too few for a decision. |
| Changes against asks | `tracker` had 14 changes from 7 asks. `scene-slot` had 7 changes from 2 asks. | Development chats are in it. |

The last row changes how to read the idea "installs in an hour". Many installs do not always mean that the user had to ask again. An agent also installs again on its own to repair its work. Thus the report shows `right.own_changes` next to `right.hour`.

For the time before the events, the report uses two sources. The first one is the chat logs. The second one is `$BERBERINE_HOME/berberine/kit-matching-metrics.jsonl`. The kit matching (`kit-metrics.ts`) writes it, and it has each change by an agent since 18 December 2026. The report marks a number from these sources as `before events`.

## Where the operator sees the numbers `metrics.report`

- The script `tools/metrics/report.mjs` reads the events and the logs and prints the numbers. With `--json` it prints them as JSON.

- The widget `numbers` shows the result on the desktop (`metrics.widget`).

- The numbers are not in the panel. They judge the product, and a user of berberine does not need them.

- A second run of the script reads only the logs that changed.

## The widget `metrics.widget`

The widget `numbers` answers three questions. Who uses berberine, does it work, and is it fast, right, and kept. Its source is in `tools/metrics/widget/`. It runs the script and has no formula of its own. It is for the operator, and the app does not ship it.

| Part | Content |
|---|---|
| People | The number of people, the people of today and of the last 7 days, how many came back, and a bar for each of the last 14 days. Then one row for each person. |
| Working | The stops with no quit, the failures, the failed calls, the slow calls, and the start time |
| Fast, right, sticks | One row for each number, with all people beside this computer |

- One install counts as one person. The server cannot know more.

- The widget has two sources: the server and this computer. Each source shows the time of its last success. The widget reads the server each 5 minutes and this computer each 15 minutes. The button Refresh reads both at once.

- When a source fails, the widget keeps the old numbers and says above them that they stopped, since when, and why. It says the same when a source has no success for three periods. Old numbers never show with no notice.

- With no key for the server, the widget shows the steps to make one in place of the numbers of other people.

- A number with no data shows a dash, and never a zero.

## Before and after a feature `metrics.compare`

- `--split <version>` compares two periods. The split is the first event of that version on this computer, and not its release date. `--split <time>` also works.

- The two periods have the same length. The report uses the longest length that both sides have, up to 28 days.

- Each number shows the value before, the value after, and the two counts. When a side has fewer than 5 values, the report says `too few` and shows no direction.

- The report lists each version that started in the two periods. Two features in one period cannot be told apart, and the report does not name a cause.

## Decisions `metrics.decisions`

| Decision | From |
|---|---|
| Record facts with no opinion first. No number for "useful". | The operator, 24 December 2026 |
| The numbers of Fast, Right, and Sticks, without `sticks.again` and `right.own_changes` | The operator, 24 December 2026 |
| Nothing leaves the computer. | The operator, 24 December 2026. The operator replaced it on 26 December 2026 (`usage_data.decisions`). |
| `right.asks` is in Right. Each event has its doer. | Proposed by the Master session |
| Raw events for 400 days in place of daily counts. The report is a script and a widget, and not a tab. | This spec |

## Why berberine writes its own events `metrics.why_own`

- PostHog, OpenPanel, and Aptabase send events to a server.

- The telemetry of Claude Code and its hooks can give the time of an ask with no text. Each user must change their settings for that, and it has no old data. It is the way to go if the app ever measures asks for other people.

- The call trace has the text of the calls, so it stays for 7 days. It does not have the clicks of the user.
