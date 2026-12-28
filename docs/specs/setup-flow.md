# The setup flow after the pick of a chat app `setup_flow`

This spec changes the steps of the setup guide after "Which chat app do you use on this Mac?". It replaces the steps Connect and More ideas of `first_run.wizard.steps`, and the part `first_run.wizard.first_request`. Each other rule of `docs/specs/first-run.md` stays.

## Goal `setup_flow.goal`

A person who does not write code connects one chat app, picks the widgets to try, and copies one text into that app. The text changes with the picks.

## Decisions of the operator `setup_flow.decisions`

The operator gave these decisions on 2026-12-24.

| Name | Decision |
|---|---|
| `setup_flow.decisions.button_stays` | The Connect button does not vanish after a press. The step says that this part is done, and then shows the next part. |
| `setup_flow.decisions.restart` | When the chat app is open, the step asks for a restart, with the button "I have restarted". The page never goes on by itself. |
| `setup_flow.decisions.second_press` | The first press checks if berberine heard from the app. The second press lets the user go on, and the later step shows a small note. |
| `setup_flow.decisions.picker` | One step asks "What widgets would you like to try?". It has four widgets: Sync, 2D canvas, 3D scene, and Morning. Each one has a preview and a short text. The step shows only for the first chat app that the user sets up. |
| `setup_flow.decisions.text` | Each picked widget adds its own instructions to the text to copy. A widget that is not picked adds nothing. The general instructions are always there. The text replaces the pomodoro request. |
| `setup_flow.decisions.default_widgets` | The four widgets ship with the app. |

The words of the text to copy are a first version. The operator and the coordinator write the real words next.

## The step Connect `setup_flow.connect`

The step has two parts, one below the other.

1. **Add berberine.** The row of the app has the button Connect. After the save, the same place shows "Added" with a check mark. The entry and Disconnect fold under Connection details.

2. **Restart.** This part shows after the save. Its words come from the state of the app:

| State | Words | Button |
|---|---|---|
| berberine heard from the app after the add | "Connected to <app>." | Continue |
| The app is not open | "<app> is not open, so it needs no restart." | Continue |
| The app is open | The restart text of the app (`setup_flow.apps`) | I have restarted |
| The app needs only a new chat (`noRestart`) | "<app> needs no restart." and the text of the app | Continue |
| First press, and berberine heard nothing | "We still can't hear from <app>. Can you make sure it restarted?" and the hint of the app | I have restarted |

The first press reads the state again before it decides. After the second press with no call, the wizard goes on.

"Heard" means a request of the app after the add (`first_run.connect.seen`). The start of the MCP server by the app is such a request.

Check the connection (`first_run.connect.check`) shows below the words of the first press.

## Is the app open `setup_flow.open`

- The host reads the process list one time for each answer of the query `connectApps`, with `/bin/ps -axo comm=`. macOS gives the full path of each program.

- An app is open when a path has `/<bundle>/Contents/MacOS/` for one of its bundles. A command-line app is open when the name of a program is the name of its CLI.

- A command-line app with no window app can run under the name `node`. Thus, when the host does not see it, the host gives no answer.

- The row of the app gets the field `open`. When the process list can not be read, the field is absent, and the step asks for the restart.

- The user adds the entry of a custom agent by hand. The first part says "Copied", and asks the user to paste the entry into the MCP config.

- A custom agent has no `open` field. The step asks "Restart <name>, or start a new chat in it."

The host does this work, not Electron main. The host already runs the CLI of an app for Connect, and one `ps` takes about 40 ms.

## The chat apps `setup_flow.apps`

The pages of each vendor, the code of the installed apps, and this Mac gave these facts on 2026-12-24. No app was tested live.

| App | After the save | The app starts berberine | Can it be off at first? | Hint when berberine hears nothing |
|---|---|---|---|---|
| Claude | Quit it with ⌘Q, then open it again | At its launch | A company rule can block it | Quit it with ⌘Q, wait until its icon in the Dock has no dot, and open it again |
| Claude Code | Close the session, then start a new one | At the start of a session | It can be off for one project | Type `/mcp` in the new session, and check that berberine is on |
| Cursor | Quit it with ⌘Q, then open it again | When a window opens | Only when the user turned it off | Open Customize in the sidebar, and check that berberine is on |
| VS Code with Copilot | A new chat, no restart | At the first message | It can ask the user to trust berberine | Say yes when VS Code asks to trust berberine |
| Codex and ChatGPT desktop | A new chat, no restart | At the start of a chat | No | Quit ChatGPT with ⌘Q, then open it again |
| Hermes | A new chat, no restart | In the chat, after at most one minute | No | Wait one minute, then start another chat |

- Cursor also watches its settings file, so the restart is the safe way and not the only way.

- The writer of each app holds these words: `afterAdd`, `noCall`, and `noRestart`. The other named apps use the same fields.

- An app with `noRestart` starts berberine only when the user sends a message. Thus the step Connect can not hear from it, and Ask shows the hint below the text.

## The step Pick widgets `setup_flow.widgets`

- The title is "What widgets would you like to try?".

- The step shows four cards. Each card is one checkbox, with a small drawing of the widget, its name, and one line of text.

- No card is picked at the start. Continue works with no pick.

- The step shows when berberine heard from no other app before. Else the wizard goes from Connect to the step Ask.

## The step Ask `setup_flow.ask`

- The title is "Paste this into a new chat in <app>".

- The step shows the text with Copy. The text is the general part, then one part for each pick, in the order of the cards.

- When berberine did not hear from the app, a small note is at the top: "berberine still has not heard from <app>, so this might not work." The note goes away at the first call.

- When the app is not open, the text above the message says to open it first.

- The button Done is off until the user copied the message one time, with Copy or with ⌘C of the full message. The text beside Done says why it is off.

- A Copy that fails also turns Done on, and the page tells how to copy by hand.

- Copy is the main button until the user pressed it, and then Done is. Each chat app has its own copy state, and Back keeps it.

- Done goes to the step Done.

## The step Done `setup_flow.done`

The step Done has a button Open for each picked widget that is installed. It keeps the three lines about where the widgets are. One more line tells the keys of the switcher when the shortcut Switch widgets is on.

- The title is "You are set" when berberine heard from the app. Else it is "One step left", with one line that says to send the message in a new chat. The title changes by itself at the first call.

- The step has Back, Finish, and "Copy the message again".

- After this step, no act writes `skipped`. Finish and Skip setup close the window after the write of `done`. When that write fails, the page gives the reason, and the next press tries again.

The wizard no longer goes to Done when a new widget comes. The app installs its default widgets during the first start, so a new widget does not show that the request worked.

## The default widgets `setup_flow.default_widgets`

- Sync (`handoff`), 3D scene (`scene-slot`), and Morning (`morning`) become seed widgets, next to `canvas` (`canvas.ship`).

- All four start minimised, in the dock, so no widget window covers the setup window. The host writes the window record with `minimised` before the install, so no window shows for a moment.

- A slug that already has a widget is only recorded (`canvas.ship`). Thus the own widget of a user stays.

- No text, name, path, or start value of the operator ships. A check fails on such a word in the seed folders.

- Morning has no links to widgets that do not ship. It keeps the link to `handoff`. It starts with no priorities, and the agent asks the user for them.

- Sync reads the chat records of the Claude desktop app on this Mac, from the last 7 days. It keeps the titles and short lines in the widget data of berberine. It sends nothing.

- 3D scene carries its own copy of three.js and of the OpenUI 3D language. A NOTICE file names their licenses.

## Checks `setup_flow.checks`

| Part | Check |
|---|---|
| `setup_flow.connect`, `setup_flow.widgets`, `setup_flow.ask` | `vitest run --root berberine/shell` walks each state with a stub of main |
| `setup_flow.open` | `vitest run apps/desktop/tests` gives a process list to the reader and compares `open` of each app |
| `setup_flow.default_widgets` | The gates of `widget_install` pass for each seed folder with no app, and the seed test installs a new slug minimised |

`DSH_SMOKE_FIRST_RUN=1` and `DSH_SMOKE_CANVAS=1` need the app. They run before a release, with the yes of the operator.
