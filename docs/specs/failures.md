# Failures `failures`

The operator wants to know how often berberine fails for other people, on which version, and what kind of failure it is. This spec gives one way to record each failure of the app. The spec `usage_data` sends the records.

## Terms `failures.terms`

- **Host:** the background process that runs all widgets.

- **Electron main:** the process that owns the windows. It starts the Host again after a crash.

- **Page:** what a window shows. A widget, its header, the panel, the dock, the switcher, and the setup window each have a page.

- **Failure:** a thing that stops or breaks for the user, and that no agent call reports. A failed tool call is not a failure here, because the call log has its result code.

## One way to record `failures.record`

- One function in Electron main, `recordFailure`, writes each failure. It adds one line to `berberine/failures.jsonl` in the data home. The line is on the disk before the function ends.

- Electron main is the right place, because it stays alive when the Host or a page dies. The file stays when Electron main dies too. The next start then sends it.

- The function takes only the fields of `failures.fields`. It takes no message and no stack.

- It never throws and never delays a restart. When it cannot write, it logs one warning.

- The messages and the stacks stay where they are today: in `crash.json`, the crash reports, and the log files on the computer.

- The old event `crashed` and the variable `BERBERINE_LAST_CRASH` go away.

## What it records `failures.kinds`

| `place` | `failure` | When | Source |
|---|---|---|---|
| `host` | `error` | An error that nobody caught ended the Host | The crash record of the Host |
| `host` | `stall` | The Host did not answer, and the watchdog stopped it | The crash record of the Host |
| `host` | `exit` | The Host ended and left no crash record | The exit code or the signal |
| `page` | `gone` | The process of a page ended by itself | The event `render-process-gone` of the app |
| `page` | `load` | A page did not load. A load that another load replaced, and a load of a frame in the page, do not count. | The event `did-fail-load` of each page |
| `page` | `script` | A script error in a page that nobody caught | The event `console-message` of each page, only an error that starts with "Uncaught" |
| `app` | `error` | An error of Electron main itself that nobody caught, or that opens the fatal dialog | The error handlers of Electron main |
| `app` | `ended` | The last run of the app ended with no quit | A mark that the start writes and the quit removes |
| `update` | `download` or `install` | An update failed in this step | The state of the updater |

- Electron main adds the page listeners in one place, at the event `web-contents-created` of the app. Thus a window that a later feature adds is covered with no work.

- One failure gives one line. When the Host or a page opens the fatal dialog, there is no second line for `app`. When `app` with `error` stops berberine, it also removes the mark, so the next start records no `ended`. The mark is the file `berberine/running.json` in the data home.

- A crash record counts only when it has the process ID of the Host that ended. An old record thus never gives the kind of a later failure.

- A render check of an install opens a hidden page. Its errors do not count, because the install reports them.

- The mark has the version and the start time of its run, and `ended` takes both. Thus a new version is not blamed for an old one, and a run from before the notice sends nothing.

- `ended` also counts a power loss and a Force Quit. The report shows it apart from the other kinds.

- A check for an update that fails is not a failure, because the computer can be offline.

## The fields `failures.fields`

| Field | Value |
|---|---|
| `time`, `version` | The time and the version of berberine |
| `place`, `failure` | From the table above |
| `cause` | One value of a fixed list: the class of the error, such as `TypeError`, a system code, such as `ENOSPC`, a signal, such as `SIGKILL`, `exit-code` for a Host that ended with a code and no record, or the reason that Electron gives, such as `oom`. Each other value is `other`. |
| `widget` | The widget that caused it, or the widget of the page. It leaves the computer as in `usage_data.sent`: a shipped widget by name, an own widget as a code. |
| `part` | For a page: `widget`, `header`, `panel`, `dock`, `switcher`, `setup`, or `other` |
| `after` | For the Host: `restart`, `safe-mode`, or `stopped`. `stopped` means that the fatal dialog opened. |

- The class of an error that a widget author made can hold private words. Thus a cause that is not in the fixed list leaves the computer as `other`. The list is in `berberine/mcp/src/usage-line.ts` only.

- The same failure of one page or of an update is recorded at most one time in an hour. A timer that fails each second thus gives one line for each hour. A start records at most 200 failures.

## What this cannot tell `failures.limits`

- It cannot tell the line of code or the text of an error. For that, the user sends the crash report from their computer.

- A Host that never starts again on a computer sends nothing, because the Host sends the data.

- A native crash of Electron main shows only as `ended`.

- A promise of Electron main that fails with no handler is only in the log file.

- A fatal error before the data folder exists is only in the crash report. The log makes no folder then, because a new folder would stop the migration of an old data home.

- A page that looks wrong but gives no error is not a failure here.

## Decisions `failures.decisions`

| Decision | From |
|---|---|
| Record and send failures, as a PR of its own, before the next build. One way for all places. | The operator, 26 December 2026, through the Master session |
| Only fixed values leave. No message, stack, path, or name. | `usage_data.never` |
| Electron main writes, and not the Host. | This spec |
| `ended` is in, because the mark costs little. | This spec. The operator accepted a gap here. |
| No rule yet about when a feature needs an event. It comes after the evals are settled. | The operator, 26 December 2026, through the Master session |

## Why not a ready service `failures.why_own`

- **Sentry** catches all these failures. It sends messages and stacks to one more company by default, and those can hold private text.

- **The crash reporter of Electron** sends a copy of the memory. That can hold anything that the user typed.
