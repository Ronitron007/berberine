# Usage data `usage_data`

The operator wants to know how berberine works for other people, to make it better. This spec says what berberine sends to the server of the operator, what it never sends, and how a user turns it off.

The spec `metrics` says which events berberine records on the computer. This spec sends a part of them.

## Terms `usage_data.terms`

- **Shipped widget:** a widget that comes with the app, such as the canvas.

- **Own widget:** each other widget. An agent made it for the user.

- **Install ID:** a random ID that berberine makes one time on a computer. It comes from no name, no account, and no hardware.

- **Notice:** the text that tells the user about the sending, with the switch next to it.

## On from the start, with a switch `usage_data.switch`

- Sending is on from the start. The user can turn it off at any time. berberine does not ask for a yes.

- berberine sends nothing before the notice was on the screen for the user. The first send comes 10 minutes after the notice or later. Thus a user who turns it off at the notice sends nothing.

- A new user sees the notice in the step Welcome of the setup window. A user who updates the app sees it one time at the top of the panel, because the setup window does not open for them.

- The notice says: "berberine sends how it works: which features run, when, and what fails. It never sends your words, or the names and contents of your widgets."

- The Settings tab has the same switch and the same text, in a section of its own. The section has the button "Show what was sent". It shows the last batch, exactly as it left.

- The switch is apart from the recording switch of the Activity tab. When the recording is off, berberine sends only the starts and the failures.

- When the user turns the sending off, berberine stops at once. It asks the server to delete all rows of the install ID, and then it deletes the ID. When the computer is offline, berberine tries the delete request again at the next start. It sends no other data.

- A later yes makes a new install ID.

- `BERBERINE_USAGE=off` turns the sending off with no window. Each smoke run and each check sets it. A dev run never sends.

## What berberine sends `usage_data.sent`

Each line has the time, the version of berberine, and the install ID. The time is exact.

| Line | Fields |
|---|---|
| Each event of `metrics.events` | The fields of the event. The widget and the agent change as below. |
| Each tool call of an agent | The tool, the widget, the agent, the result code, the duration, and the sizes of the input and of the answer |
| The start of the app | The time to the first window on screen, the time to all windows, and the major version of macOS |
| A failure of the app | The place, the kind, a cause from a fixed list, the widget, the part of the app that the page is, and what berberine did after it (`failures.fields`) |

- A `widget_call` has one more field, `type`, with the value `mutate` or `fetch`. It never has the name of the action. This is also true for a shipped widget.

- `widget_await` and `widget_changes` go as one count for each hour, tool, and agent. An agent repeats them all the time. In a sample of 3 hours on the computer of the operator, they were 987 of 1490 calls.

- A shipped widget keeps its name. An own widget gets a code in place of its name.

- The code of an own widget is a keyed hash (HMAC) of the slug. The key is random and never leaves the computer. A plain hash is not enough, because a person can guess a name and compare the hash.

- An agent of the list of the tab Connect keeps its name. Each other agent is `other`, because the user types the name of a custom agent. The ID of an agent goes as a code too, so that one run of an agent stays together.

- A result code that is not in the list of berberine goes as `other`.

## What berberine never sends `usage_data.never`

- The input or the answer of a tool call. This is true for each tool. The answer of `widget_describe` has the purpose and the actions of an own widget, so it never goes.

- The name of an action.

- The name, the title, the state, the notes, or the source of an own widget.

- The name of a custom agent.

- The text of an error, a line of the app log, a file path, or a screenshot.

- The chats, and each number that comes from them. The app does not read the chat logs.

- Data from the time before the notice.

The code builds each line from a list of permitted fields. A new field in a record thus stays on the computer until a change of this spec adds it. The server refuses a line with an unknown field.

## The server `usage_data.server`

- The server is a Cloudflare Worker with a D1 database, in the account of the operator. The app sends to one HTTPS address, `https://stats.berberine.app/v1/lines`.

- The Worker checks each line against the list of permitted fields. It writes no IP address and no request header to the database or to a log.

- Each line has an ID, so a batch that comes two times counts one time.

- `DELETE /v1/installs/<install ID>` deletes each row of that install. Cloudflare can keep a backup of the database for up to 30 days more.

- A row stays for 400 days, as on the computer.

- Only the operator can read the data. The app has no key that reads.

- The address is public, so a person can send false lines. The Worker limits the size and the number of the batches. It counts one IPv6 network as one sender. It takes at most 300,000 lines on a day from all senders together, so a flood cannot cost much. Above the limit it answers 503, and the app sends the same batch again later. The numbers are for product decisions and not for money, so this is enough.

## The sender `usage_data.sender`

- The host reads the new lines of the event files, the call files, the startup file, and the failure file, and keeps its place in them. It has no recorder of its own.

- It sends a batch each hour, and one batch some minutes after a start. A failed send waits for the next one. Call files stay for 7 days and event files for 400 days, so a computer that is offline for a week loses only calls.

- A send never delays a window, an action, or the quit of the app. A failed send shows nothing to the user and logs one warning.

- The count of `widget_await` and `widget_changes` for one hour can be in two batches. The report adds the counts.

- The failure that makes berberine stop leaves the computer at the next start (`failures.record`).

- The state of the sender is in `berberine/usage.json` in the data home. When berberine cannot read that file, it sends nothing.

## Where the operator sees the numbers `usage_data.report`

`tools/metrics/report.mjs --all` reads the rows of the server and uses the same formulas as for one computer. It shows the number of installs next to each number. It leaves out the install of the operator, unless `--with-me` is set. The widget `numbers` shows the same numbers (`metrics.widget`).

### The key that reads `usage_data.report.key`

- The script asks the D1 API of Cloudflare with a key of the operator. The key has the permission `D1 Read` and no other one. Thus it cannot change or delete a row.

- The operator makes the key and saves it in the keychain of macOS, as the item `berberine-stats`. The script reads it at each run. It never prints the key, and no file has it.

- The script keeps a copy of the rows of other people in `berberine/metrics/server.db` in the data home. Each run asks only for rows that came after the last one. A full read each 5 minutes would use the free daily limit of the account, which the waitlist shares.

- Each run also asks which installs the server still has. It deletes each other install from the copy. Thus the delete of a user also reaches the copy, at the next run. A row leaves the copy after 400 days, as on the server.

| Number | For other people |
|---|---|
| Right: installs in the first hour, header use, closed soon | Yes |
| Sticks: new widgets, weeks with a change, used again after 7 days | Yes |
| Installs that come back each week | Yes, new. An install is in use in a week when a person or an agent did something. A start alone does not count. |
| Failed calls, slow calls, start time, crashes | Yes, new. A slow call takes more than 1 second. `widget_install` and `widget_reload` do not count, because they build a page. |
| Fast, from the ask | No. The ask is in the chat. In its place, the report shows the time from the first call of an agent to the widget on screen. A break of more than 10 minutes between two calls starts a new task. |
| Asks until done | No. It needs the chat. |

## Risks that the operator accepts `usage_data.risks`

- **The law of the EU.** The install ID follows one computer, so the data can be personal data. The rules of the EU can ask for a yes before an app reads such data from a computer. We found no source that clears an app with only a switch. This text is not legal advice. A lawyer must look at it before berberine goes to many people in the EU.

- **Trust.** Some users do not want this. The notice, the switch, and "Show what was sent" are the answer to that.

- **A code is not anonymous for ever.** Exact times and a rare pattern of widgets can point to one person for somebody who knows that person. Only the operator reads the rows.

## Decisions `usage_data.decisions`

| Decision | From |
|---|---|
| berberine sends data on how it works. Sending is on from the start, and a user can turn it off. | The operator, 26 December 2026. It replaces "Nothing leaves the computer" of `metrics.decisions`. |
| A part of the call log goes too, without the contents. | The operator, 26 December 2026 |
| A `widget_call` has only its type and not its action. | The operator, 26 December 2026 |
| The answer of `widget_describe` is not stored on the server. | The operator, 26 December 2026 |
| Exact times are permitted. | The operator, 26 December 2026 |
| The notice comes before the first send. The off switch also deletes the data on the server. | This spec |
| A Worker with D1, and not PostHog or Aptabase | This spec |

## Why not a ready service `usage_data.why_own`

- **PostHog** has charts and an EU region. It gets the IP address of each user, also when it does not store it. Each formula of `metrics.numbers` must be written again in its own query language.

- **Aptabase** has a library for desktop apps. It has no ID for an install, so it cannot tell if a person comes back.

- **Homebrew** is the example for the notice. It sends by default, but only after it showed its notice, and it has a switch.

- With our own table, the report script reads the lines of all installs with the formulas that it has. The delete is one statement, and no other company gets the data except the host, Cloudflare. A change to PostHog later needs only a change of the Worker.
