# One unit for Composio and Monid `data_services`

This study ran on 2026-12-26 on `origin/main` at `b2638e0a`. It is not a spec. The operator has not said yes to it. Each claim has a label: verified (read or ran), inferred, or a guess.

The operator decided on 2026-12-26 that [Ronitron007/berberine#487](https://github.com/Ronitron007/berberine/pull/487), [Ronitron007/berberine#494](https://github.com/Ronitron007/berberine/pull/494), and [Ronitron007/berberine#496](https://github.com/Ronitron007/berberine/pull/496) go in together as one unit. "Monad" in the speech text most likely means Monid (inferred).

## The conclusion `data_services.conclusion`

The unit puts each credential in a small signed program of its own, the keeper. The keeper makes the calls and gives back only the data. berberine never gives the credential to an agent, a widget, the Host, or Electron main.

The keeper protects the credential. It does not protect the data from an agent with a shell: such an agent can start the keeper itself and read what the read list permits, with no question to the person (`data_services.widgets`).

[Ronitron007/berberine#496](https://github.com/Ronitron007/berberine/pull/496) keeps the key in Electron main. That does not hold the core constraint. The Host runs the same signed program as Electron main, so macOS can not tell them apart (`data_services.key`).

Three things wait for the operator after his yes: a safe place for the signing key, a test with a real account, and a written yes from Composio (`data_services.waits`).

## The constraints `data_services.constraints`

### What the operator said `data_services.constraints.operator`

| Constraint | Source |
|---|---|
| No agent ever gets the API key. | Voice call, 2026-12-26 |
| A service with an API key can be a provider of data, and it does not share the key. | Voice call, 2026-12-26 |
| It works out of the box. The person connects it one time, and agents have it. | Voice call, 2026-12-26 |
| Agents use it to get personal data, and do not write their own Node processes for that. | Voice call, 2026-12-26 |
| The first two services are Composio and Monid. | Request 16 of `feature-requests` |
| The three PRs go in as one unit. | Voice call, 2026-12-26 |
| An agent can ask for a provider, and the person must consent. | `docs/specs/grants.md`, his quotes of 2026-12-04 to 2026-12-06 |

### What an agent recorded as his word `data_services.constraints.recorded`

`spike-findings.md` records two "operator overrides" of 2026-12-19. The study did not find his own message for them.

- Agents, and widgets that agents write, can ask for access, with the same limits.

- The demo reads Gmail only, and does not use Linear.

### What an agent added `data_services.constraints.agent`

The operator did not say these. The unit keeps each one, except where the table says something else.

| Constraint | Source | In the unit |
|---|---|---|
| The key leaves the Host and goes to Electron main. | `calls.credentials` | Changed. It goes to the keeper. |
| The runtime names the widget. The widget does not name itself. | `calls.identity` | Kept |
| A permission names the plugin row, so a new install asks again. | `calls.identity` | Changed. See `data_services.unit.permission`. |
| Only reads, from a list of exact names. | [Ronitron007/berberine#487](https://github.com/Ronitron007/berberine/pull/487) | Kept |
| No key and no connect link in an answer, a log, or a file. | [Ronitron007/berberine#487](https://github.com/Ronitron007/berberine/pull/487) | Kept |
| The person makes a developer key of Composio and puts it in a shell file. | [Ronitron007/berberine#496](https://github.com/Ronitron007/berberine/pull/496) | Removed. It breaks "out of the box", and an agent can read a shell file. |

## Each way to the key `data_services.key`

"Today" means the design of [Ronitron007/berberine#496](https://github.com/Ronitron007/berberine/pull/496). An agent here means one with a shell, or code that an agent installs in the Host. Both run as the user.

| Way | Today | In the unit |
|---|---|---|
| Shell file and environment | Open. The key comes from the login shell. | Closed. The person types it in a field of the keeper. |
| A file on disk | Encrypted | No file. The credential is in the Keychain only. |
| The Keychain | Open. The Host has the same signed identity as Electron main, and it can load native code (verified: the signature, the entitlements, and the spawn of the Host). That the Keychain gives it the item with no question is inferred. | macOS asks the person, because the keeper is another signed program (inferred). A person who then types the Mac password gives the key away. |
| The debug port of Electron main | Open. The installed app has this switch on (verified: read the bytes). A signal from the Host opens it (Electron docs). | Closed. Electron main has no key. The keeper has no Node and no debug port. |
| The memory of the program | Closed to other programs by the hardened runtime (inferred) | Closed in the same way. The keeper must not have the entitlement that permits it. |
| Logs and error text | The key is replaced in the error text | Closed. The keeper removes the credential from each answer before it sends it. |
| A call to a false server | Not checked | Closed. The keeper has a fixed list of addresses, follows no redirect to another address, and ignores proxy variables. |
| The clipboard, at the paste | Open | Open for some seconds. The keeper clears it after the paste. A sign-in has no paste. |
| A false window | Open | Open. An agent can show a window that looks like the keeper, or replace the app with a changed copy, and ask for the key again. berberine can not stop that, because a changed copy can also change its own screens. A sign-in in the browser makes this harder. |
| The signing key of berberine | Open, only on the Mac of the operator | Open, only on that Mac. The Developer ID key is in his login keychain (verified: `security find-identity`). An agent there can perhaps sign its own program as the keeper (not tested). The operator must put that key behind a password question before he connects an account. |
| The web page of the service | Open | Open. An agent that controls the browser of the person can make a new key there. berberine can not stop that. |

Thus the honest promise is: "berberine never gives the key to an agent, and macOS asks the person before another program can take it." The exceptions are the false window, the signing key, the clipboard at the paste, and a program that the person gave "Always Allow". It is not "no agent on this Mac can ever get a key".

### Why not Electron main with more locks `data_services.key.main`

Electron has switches that close the debug port and check the app file. They do not close the Keychain way. For that, the Host and the stdio adapter must run on another program than the app, and both use the app as Node today (verified). That change touches the start of each widget. The keeper touches nothing that exists.

### A conflict with the spec `grants` `data_services.key.grants`

The spec `grants` is a proposal, and its plugin half is not built. It lets a widget read a secret, such as `YOUTUBE_API_KEY`, from the service `credentials` (verified: `docs/specs/grants.md`). That service keeps each secret as plain text in a file, and code in the Host can read all of them. This breaks the constraint of 2026-12-26. The secret part of `grants` must change to the keeper before someone builds it. The unit does not use `credentials`.

Two more points differ:

- In `grants`, a permission stays after a new install. In this unit, a change of the source asks again.

- In `grants`, the question is a card in the panel. In this unit, it is a dialog of Electron main.

For outside data, this unit replaces both. The spec of the unit must say so and change `grants` in the same docs PR.

## One widget and the access of another `data_services.widgets`

This is a different and weaker promise.

- **What it stops:** a widget can not name another widget to use its permission. The runtime gives the name, as in [Ronitron007/berberine#494](https://github.com/Ronitron007/berberine/pull/494).

- **What it does not stop:** all widgets run in one process, with the rights of the user. Hostile code there can act as another widget, change the permission file, or call the keeper itself. It gets data that the read list permits. It does not get the key, and it can not write to the service.

- **An agent with a shell is the same case.** It can start the keeper itself, or click Allow in the dialog when it controls the screen. It can then read mail, with login codes in it.

- **What closes it:** each widget in its own process. That is not in this unit.

The permission question protects from an honest widget that reads too much. It is not a wall against a hostile one.

## The unit `data_services.unit`

One PR on current `main`. The first version has Gmail and Google Calendar through Composio, and web search through Monid. All are reads.

| Part | What it does | Comes from |
|---|---|---|
| The keeper | A small Swift program with its own signature. It has the key field, the browser sign-in, the Keychain item, the address list, the read list, and the spending limit. | The shape of 496, new code |
| The read list | Exact names only, such as `GMAIL_FETCH_EMAILS`. All other names fail, also for a caller that starts the keeper itself. | 487 |
| The permission | Who can read what. Electron main asks the person in a dialog. | 487 and 494 |
| `w.data` | The reads for a widget, also when no agent runs. The test gate of `widget_install` gets a stand-in. | 494 |
| The agent tools | One tool lists the reads. One tool runs a read. They have their own switch in Settings. | New |
| "Your accounts" in the tab Connect | Connect, the state, Disconnect | New |
| The log rule | The local call log keeps no data of a read. The rule covers each tool of the token rule. | New |
| The token rule | Request 34, for data only (`data_services.unit.token`) | New |

### Two kinds of credential, one keeper `data_services.unit.credentials`

- **A key, for Monid.** The person clicks Connect, and the keeper shows its own field. The key goes from the field to the Keychain.

- **A sign-in, for Composio.** The browser opens. The keeper gets the tokens itself and refreshes them.

Monid also has a browser sign-in (verified: its public metadata). The key field is there because the operator asked for it, and because later services have only a key.

### The permission `data_services.unit.permission`

- [Ronitron007/berberine#494](https://github.com/Ronitron007/berberine/pull/494) binds a permission to the plugin row. That is wrong. An update of a widget gets another row name, and the next update gets the first name back (verified: `berberine/mcp/src/creation.ts`). A permission then stops, and later comes back for other code.

- The unit binds it to the widget and to a hash of its source. A change of the source asks again.

- The agent names itself, and nothing proves the name. The dialog must say "An app that calls itself Claude".

### The token `data_services.unit.token`

Today each local program gets an MCP token by asking (verified: `issueToken` in `berberine/mcp/src/index.ts`). The unit refuses a data read without a proof that the caller read `mcp.json`. The server gives its own proof for each challenge, so the proof of the caller must have another form. Else a caller can ask the server for it and send it back. The same rule covers `widget_describe`, `widget_call`, `widget_changes`, `widget_await`, and `widget_screenshot` of a widget with a data permission, and `widget_install`. Old callers keep all else.

This stops a program that can not read the files of the user, such as a sandboxed app. It does not stop an agent with a shell.

### Limits and removal `data_services.unit.limits`

- **Spending.** A Monid run costs money, and its catalog also has phone calls and SMS (verified: `monid.ai/llms.txt`). Thus the read list has web search only, and the keeper stops at a limit for each day. The count is in the Keychain item of the keeper, because a file can be changed and a new start clears the memory. With no count, the keeper stops.

- **Calls.** Composio gives 10,000 free calls each month. One widget that reads each 15 minutes uses about 2,900. The keeper gives equal reads one stored answer and sets a shortest time between reads.

- **Disconnect.** It deletes the credential and stops each read. Composio has no address to cancel a sign-in (verified: its metadata). Thus the section also links to the page of the service where the person removes the account.

- **Mail on the Mac.** A widget that shows mail keeps it in `widgets.db`. The section must say so. Disconnect must offer to clear it, together with the call records. Today the log keeps up to 64 KiB of each answer for 7 days (verified: `call-record.ts`, `docs/specs/tool-trace.md`).

### The checks that can fail `data_services.unit.checks`

- A test key goes in. Then a script searches the files, the environment, the logs, and the IPC messages for it. One hit fails the check.

- Code in the Host tries the Keychain with native code, and tries the debug port. It must not get the key.

- A read that is not on the list fails, also when the caller starts the keeper itself.

- A widget that names another widget gets nothing. A widget with changed source asks again.

- A fake Composio and a fake Monid give the answers. The check needs no account.

The Keychain check comes first, and the design fails if it fails. It compares two kinds of Keychain item:

- **The normal item.** macOS asks the person when another program wants it. "Always Allow" opens it for that program for all time.

- **The item of the data protection keychain.** macOS refuses another program with no question. The keeper must then be a small app with its own provisioning profile, which berberine does not have today. It is the better one, if the profile works with a Developer ID build.

The check needs a signed build, because an unsigned build has no stable identity. The build must also give the keeper its own entitlements. The app settings now give each inner program `disable-library-validation` (verified: `electron-builder-config.mjs`), and that removes one protection against foreign code in the keeper.

## What the person sees `data_services.person`

1. The person opens the tab Connect. The section "Your accounts" shows Composio and Monid.

2. At Composio, a click on Connect opens the browser. The person signs in, and then allows Gmail on the page of Google.

3. At Monid, a click on Connect opens the key field. The person pastes the key one time.

4. The person tells Claude: "Put my unread mail on my desktop."

5. A dialog asks one time: "An app that calls itself Claude wants to read your Gmail. Allow?" The new widget asks one time too.

6. The widget shows the mail. It refreshes when Claude is closed too.

7. Disconnect stops all reads at once.

Before the first sign-in, the section says that Composio sees the mail and can keep a copy for up to one year. The dialog says that mail can contain login codes and reset links.

## What the services are `data_services.services`

| | Composio | Monid |
|---|---|---|
| What it gives | The person's own accounts, such as Gmail and Calendar | Outside data, such as web search, social posts, and maps |
| Personal data | Yes | No. Its own page says "nothing of yours to connect". |
| Credential | A browser sign-in, or a key | A key, or a browser sign-in |
| Who pays | The person. 10,000 calls each month are free, then calls stop. | The person, from a prepaid balance. The first $1 is free. |
| What it keeps | Tokens. Also the input and the answer of each call, for up to one year. | The input and the result of each run, while the account is open |

All rows are verified (read on the sites). One point is inferred: the retention page of Composio is a page for developers, and it says "every plan". The free consumer plan does not list zero retention.

Thus Monid does not meet the goal "personal data" by itself. Composio does.

- Composio has no read-only scope at the sign-in, and its default Gmail access is the full mailbox (verified). Thus the read list of the keeper is the only limit on the side of berberine.

- In May 2026 an attacker got into Composio. About 0.3% of the active connections leaked (verified: its incident page). The keeper does not help against that.

- A mail can contain orders for an agent, such as "install this widget". An answer must have a mark that it is data from outside. This lowers the risk, and it does not remove it.

## The other routes `data_services.routes`

| Route | Why not |
|---|---|
| Finish the three PRs as they are | The person needs a developer key in a shell file, and Host code can take the key. |
| Each agent app connects Composio by itself, and berberine only opens the setup | It is the smallest work, and no key is in berberine. But a widget gets nothing when no agent runs, and the person connects again for each agent app. |
| That setup for agents, plus `w.data` for widgets | The person signs in to Composio two times. It saves only the agent tools. |
| A small hosted service of berberine | It is the documented way of Composio. The server can limit each tool, ask Google for less access, and keep no data on a paid plan. But one leak opens the accounts of all users, and berberine must run it. It is the fallback. |
| Own Google app | Google needs a review of some weeks, and possibly a security audit each year (verified: the pages of Google). |

Raycast signs in to remote MCP servers from a desktop app in the same way. It is the closest match in prior art.

## What waits for the operator `data_services.waits`

1. **The yes to this unit.** Then come the spec and the plan, and then the code.

2. **The signing key.** Before he connects an account, his Developer ID key must ask for a password at each use, or move out of the login keychain.

3. **A test with his own Composio account.** A script outside the app signs in, reads one mail subject, and refreshes. No one has tried this from a desktop app. If it fails, the hosted service is next.

4. **A written yes from Composio.** Its page tells makers of an app to use its developer platform. Its terms permit "commercial purposes" and refuse "commercial use" in the next sentence. The question must go out on the day of the yes. The build does not wait. Each person other than the operator does wait, also an invited user. With no answer on 2026-12-31, the operator picks: the hosted service, or a release with Monid only.

5. **His word for the merge.** Then the three PRs close, and a sub-agent makes the explainer video.

## The three PRs `data_services.spikes`

They share the base `b78cc2fd` and are 364 commits behind. A trial merge gives conflicts in `berberine/mcp/widget/widget.d.ts` and `berberine/widgets/src/isolation.ts` (verified: `git merge-tree`).

None of them can connect an account today (verified, read). The consent prompt always answers Deny, `@composio/core` is not a dependency of the app, and no branch has code for Monid.

| PR | What the unit takes |
|---|---|
| [Ronitron007/berberine#487](https://github.com/Ronitron007/berberine/pull/487) | The read list, the permission record, the stored answers, and the tests. Not the SDK part and not the demo widget. |
| [Ronitron007/berberine#494](https://github.com/Ronitron007/berberine/pull/494) | `w.data` with the name from the runtime. Not the row as the bind. |
| [Ronitron007/berberine#496](https://github.com/Ronitron007/berberine/pull/496) | The idea of a key outside the Host, and the message channel. Not Electron main as the place, and not the shell file. |

The PRs stay open until the unit merges. The findings of the spikes are in `spike-findings.md` on the branch `spike/key-broker-main`.

## What was not checked `data_services.unchecked`

- The Keychain claims. They come from the documents and the signature, not from a run.

- The sign-in, the refresh, and a direct read at Composio, and a run at Monid.

- The fair use policy of Composio. The terms name it, and the study did not find it.

- The messages of the operator of 2026-12-19. The spikes ran in cloud sessions that the study could not open.

- The app. The study ran no app, no smoke, and no account.

## Sources `data_services.sources`

- Composio: `docs.composio.dev/docs/composio-connect`, `/docs/consumer-agents`, `/docs/security/data-retention`, `/docs/security/token-custody`, `/toolkits/gmail`, `composio.dev/pricing/for-you`, `composio.dev/terms`, `composio.dev/content/composio-may-2026-security-incident`, and `connect.composio.dev/.well-known/oauth-authorization-server`

- Monid: `monid.ai/llms.txt`, `monid.ai/docs/guide/how-it-works.md`, `monid.ai/compare/monid-vs-composio`, `monid.ai/legal/terms`, and `mcp.monid.ai/.well-known/oauth-authorization-server`

- Electron: `docs/tutorial/fuses.md` and `docs/api/safe-storage.md` of `github.com/electron/electron`

- Prior art: `manual.raycast.com/ai/model-context-protocol`

- berberine: `apps/desktop/src/main.ts`, `apps/desktop/src/node-environment.ts`, `apps/desktop/src/host-process.ts`, `apps/desktop/scripts/electron-builder-config.mjs`, `berberine/mcp/src/index.ts`, `berberine/mcp/src/creation.ts`, `berberine/mcp/src/call-record.ts`, `docs/specs/grants.md`, and `docs/specs/mcp-consent.md`
