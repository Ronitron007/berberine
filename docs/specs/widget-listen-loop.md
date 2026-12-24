# Keep listening, and take input through slots `listen_loop`

**Draft. 20 December 2026 (IST).** The operator asked for it on a voice call: agents that drive berberine must treat `widget_await` as a loop, a small helper agent should run that loop, and output made on the fly goes in a Slot program. He then said the Composer stays, and that the Slot guide should hint at possibilities and invite experiments, not give direct examples.

The per-client hold length and the progress pings are in a separate spec of the same night. This spec does not repeat them.

## The problem `listen_loop.problem`

An agent built a widget with a chat box. It wired the user's messages into state for `widget_await`, called it, and then ended its turn. The widget showed "Waiting for agent" and nothing came. The user does not know that `widget_await` exists, and should not need to.

Two things went wrong. The agent stopped listening. And the widget's output was a chat log of text answers, where a program in a Slot could have shown the answer in whatever form fits.

## The loop rule `listen_loop.rule`

Listening is a loop, not one call.

1. On `timeout`, call `widget_await` again at once, with `since` set to the cursor of the result.
2. Keep the loop until the task is done or the user says stop. Then tell the user.
3. While no call is held, nobody acts on what the user does in the widget. A widget that waits on the agent must have a held call behind it.

The rule is in four places that an agent reads: the server instructions, the description of `widget_await`, its `nextStep` on timeout, and the section "Keep listening" of the interact guide.

## The helper agent `listen_loop.helper`

When the client can wake the main agent, a background sub-agent running a lower-cost model holds `widget_await` and renews timeouts silently. When `result.status === "changed"`, it wakes the main agent with `result.changes` and `result.cursor`. A process that only logs events cannot deliver messages. If the client lacks this handoff, the main agent keeps its turn open and waits directly.

The main agent reads the widget, answers each new message in the widget, and resumes the wait from the returned cursor. This includes input received while it was replying. On reset, get a fresh cursor before reading the widget again. The [header indicator](header-presence.md) shows a held wait or its grace period. It cannot confirm that the main agent received the change.

## Tell before listening `listen_loop.ask`

The operator: a user should never know what `widget_await` is. When a widget takes the user's input, the agent tells the user and starts listening.

1. When an agent installs, changes, or uses a widget that takes input from the user, such as typed text or a press, it tells the user in plain words, as to someone who knows nothing about listening, that it is starting to watch the widget for them, and to say if that is a problem.
2. Then it starts the loop as described in `listen_loop.helper`. It never names `widget_await` to the user.

## Hints where agents meet them `listen_loop.hints`

Two short hints in `berberine/mcp/src/interact-guide.ts`, not recipes:

- `LISTEN_HINT`: the rule of `listen_loop.ask`. Since 2026-12-23 it starts with the condition of `agent_fixes.listen`.
- `SLOT_HINT`: if the agent must answer through the widget with controls or elements that it does not have, it draws them in the Slot. A widget with no Slot may need one, added with the mode `create`.

They go in the `nextStep` of a successful `widget_install` and `widget_reload`. `widget_describe` gives `hint`: one line for a widget with a Slot ("draw there") or with none ("it may need one"), and `LISTEN_HINT`.

Decided on 20 December 2026: the ask is for one session. Any agent can still act on the widget at any time, but listening ends when the session ends, and the next session asks again if it needs to listen. The host does not store the yes.

## Slots: output made on the fly `listen_loop.slots`

- Input stays open. The user gives input any way the widget offers, typing in a `Composer` included. The `Composer` part stays in the kit.
- The one principle: when output has to be made on the fly, without installing the widget again, the agent puts a program in a Slot.
- What goes in the Slot is open. The guide hints at a range (a knob, a compare, a list or chart, an answer for the moment, message bubbles once the catalog has them) and invites the agent to try, look, and change. It gives no fixed recipe.
- The Slot section of the design guide was rewritten this way: the opening rules on grouping tasks and the table of "the user wants, draw" are gone, and the cap of one to four controls is gone (it was guide advice, not a host rule). The API and the draw, look and edit steps stay.

## Draw waits for the page `listen_loop.shown`

The operator, on the same call: no `look`. `draw` answers when the page has drawn, and says so when the window is minimised.

- `widget_call` of `draw` or `edit` on a slot widget does not answer when the host check passes. It waits until the page sends `seen` for the new rev, then answers `shown: true` with the errors that the page found.
- A minimised window answers at once: `shown: false, why: "minimised"`. A host with no Electron main has no window: `why: "no window"`.
- The wait ends after 5 s (`SHOWN_WAIT_MS`) with `shown: false, why: "not shown yet"`.
- How the host knows the window is visible: the window record of the slug (`minimised`), and `process.connected` for an Electron main. This is the record that the dock and `window_get` read. It is the simplest signal the host already has. It does not see a window on another desktop, or one behind other windows; those still answer within the wait.
- The wait is in `widget_call` of `berberine/mcp/src/index.ts`, not in the action. A mutation stores its state only when its handler ends, so `draw` can not wait for `seen`, which is another mutation, inside its own handler. It applies to an action named `draw` or `edit` whose answer has a numeric `rev`, on a widget whose state has that slot.
- `look` is removed. `get` gives the slot state, its `seen`, the values, and the readings. A refusal of a stale `edit` now says to call `get`.
- `seen` stays the report of the page. The page still sends it 60 ms after it draws a rev (`berberine/shell/src/slot/frame.tsx`).

## Presence `listen_loop.presence`

Not built. The operator's rule: the host knows that an agent listens while it holds a `widget_await` call on a slug. After a round ends, if the same agent calls again within about 10 s, it still listens. Else the widget shows that the agent is away.

The MCP server can count held calls for each slug, in `widget_await` of `berberine/mcp/src/index.ts`. Today it keeps no count, and the page has no way to read one. Showing it needs a new path from the MCP plugin to the page, through the service `widgets`. That is more than a text change, so it waits for the operator.

## What changed `listen_loop.changes`

| File | Change |
|---|---|
| `berberine/mcp/src/interact-guide.ts` | The loop rule and the helper advice in the server instructions, the tool description, the timeout `nextStep`, and the new section "Keep listening" |
| `berberine/mcp/src/design-guide.ts` | The section "Input from the user", and the Slot section rewritten as a principle plus hints |
| `tools/widgets-mcp.mjs` | The exact server instructions, where the check copies them |
| `berberine/mcp/src/kit-tools.ts` | The `nextStep` of install and reload gives both hints (`listen_loop.hints`) |
| `berberine/mcp/src/shown.ts` | New: the draw wait, moved out of `index.ts` so a test can drive it |
| `berberine/mcp/src/index.ts` | `widget_call` of `draw` and `edit` calls `shownAnswer`; `widget_describe` gives `hint`; the widget API guide says so |
| `berberine/widgets/src/composable/actions.ts`, `values.ts`, `index.ts` | `look` removed; the slot guide and the refusals of `edit` name `get` |
| `berberine/widgets/tests/slot-runtime.spec.ts`, `slot-validate.spec.ts` | The cases of `look` read `get` instead; new case: `look` is an unknown action |
| `berberine/mcp/tests/shown.test.ts`, `listen-hints.test.ts` | New tests for the draw wait and the hints |
| `berberine/mcp/tests/kit-tools.test.ts` | New case: install and reload give both hints; the Slot heading and the removed table follow the guide |
| `berberine/shell/src/slot/frame.tsx`, `guard.tsx` | Comments only |
| `docs/specs/widget-turn-delivery.md` | Step 5 of `turn_delivery.consumer` points here |

What ran, on a cloud machine with the repository's packages installed from its lockfile (without install scripts, the vendor packages read from source): the 11 test files of `berberine/mcp`, 157 tests, all pass, including the new ones. `slot-validate.spec.ts` passes. `slot-runtime.spec.ts` was not run: the operator asked to stop the test runs before it finished. No type check, no smoke run, no app run.

## Not in this spec `listen_loop.deferred`

| Item | What opens it again |
|---|---|
| Presence in the widget | The operator |
| A server limit that stops an agent from ending its turn | None: the server can not see a turn |
| Message bubbles in the Slot catalog | The operator |
| Storing the user's yes to listen across sessions (`listen_loop.ask`). The operator decided against it for now: the ask is per session, any agent can still act on the widget, and listening ends with the session. | The operator |
| A real visibility signal from Electron main (another desktop, covered window) | A draw that waits the full 5 s on a window the user can see |
