# Keep listening, and take input through slots `listen_loop`

**Draft. 20 December 2026 (IST).** The operator asked for it on a voice call: agents that drive berberine must treat `widget_await` as a loop, a small helper agent should run that loop, and widgets must take the user's input through slots, not new chat composers.

The per-client hold length and the progress pings are in a separate spec of the same night. This spec does not repeat them.

## The problem `listen_loop.problem`

An agent built a widget with a chat box. It wired the user's messages into state for `widget_await`, called it, and then ended its turn. The widget showed "Waiting for agent" and nothing came. The user does not know that `widget_await` exists, and should not need to.

Two things went wrong. The agent stopped listening. And it built a second chat inside the widget, where the user already has a chat with the agent.

## The loop rule `listen_loop.rule`

Listening is a loop, not one call.

1. On `timeout`, call `widget_await` again at once, with `since` set to the cursor of the result.
2. Keep the loop until the task is done or the user says stop. Then tell the user.
3. While no call is held, nobody acts on what the user does in the widget. A widget that waits on the agent must have a held call behind it.

The rule is in four places that an agent reads: the server instructions, the description of `widget_await`, its `nextStep` on timeout, and the section "Keep listening" of the interact guide.

## The helper agent `listen_loop.helper`

Each round of the loop costs a turn of the agent's model. An idle round in a big model costs too much. The guide tells an agent whose client can run a sub-agent in the background to give the loop to a small, cheaper model. The helper calls `widget_await` until a change matches, then returns that change and the cursor. The main agent acts, then starts the helper again from that cursor.

This is advice only. The server does not know which model calls it, and needs no change for it.

## Slots, not chat composers `listen_loop.slots`

- The user talks to the agent in the agent's own chat. A widget holds no chat with the agent.
- A widget takes input with controls: fixed buttons, or a Slot where the agent draws controls at run time (`@berberine/shell/slot`). The agent gets each change through `widget_await`.
- The design guide has a section "Input from the user" with these two rules. The widget API guide and the create guide no longer give "a chat box" as an example of a ready part.
- The part `Composer` stays in the kit. Other widgets may use it for text that is not a chat with the agent. Whether to remove it is the operator's choice.

## Presence `listen_loop.presence`

Not built. The operator's rule: the host knows that an agent listens while it holds a `widget_await` call on a slug. After a round ends, if the same agent calls again within about 10 s, it still listens. Else the widget shows that the agent is away.

The MCP server can count held calls for each slug, in `widget_await` of `berberine/mcp/src/index.ts`. Today it keeps no count, and the page has no way to read one. Showing it needs a new path from the MCP plugin to the page, through the service `widgets`. That is more than a text change, so it waits for the operator.

## What changed `listen_loop.changes`

| File | Change |
|---|---|
| `berberine/mcp/src/interact-guide.ts` | The loop rule and the helper advice in the server instructions, the tool description, the timeout `nextStep`, and the new section "Keep listening" |
| `berberine/mcp/src/design-guide.ts` | The section "Input from the user" |
| `berberine/mcp/src/index.ts`, `berberine/mcp/src/library-guide.ts` | "a chat box" removed from the ready-parts example |
| `tools/widgets-mcp.mjs`, `berberine/mcp/tests/kit-tools.test.ts`, `docs/specs/kit-matching.md` | The same texts, where they are copied |
| `docs/specs/widget-turn-delivery.md` | Step 5 of `turn_delivery.consumer` points here |

No check ran. The operator asked for no tests on this night.

## Not in this spec `listen_loop.deferred`

| Item | What opens it again |
|---|---|
| Presence in the widget | The operator |
| A server limit that stops an agent from ending its turn | None: the server can not see a turn |
| Removing the part `Composer` | The operator |
