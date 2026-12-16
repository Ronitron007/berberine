# Berberine: the two-way widget, and whether OpenUI fits

Dec 16, 2026 · @Rohan

OpenUI is not the thing that can make agents define and use actions: in Berberine the actions are declared on the host, and OpenUI only names them. The fix is to make the host action list the one required contract (with a description on every action and every field), move everything both sides should see into host state, and make OpenUI optional for simple widgets. Proposal and verdict are Claude's, not decisions. Code read: main at a269f59, installed widgets on spike/installed-widgets at 6726752. Nothing was run.

## What OpenUI is

OpenUI Lang is a small language that an LLM writes to draw a UI out of a fixed set of components; it has no idea of a second participant working on the same data. Berberine pins `@openuidev/lang-core` and `@openuidev/react-lang` at 1.0.1 (Oct 15, 2026); the current release is 1.3.0 (Dec 7, 2026). The language is defined by the system prompt that `lang-core` generates from a component library, so the rules below are read from that package's own code (1.3.0 and 1.0.1).

| Part | Written as | What it does, in plain words |
| --- | --- | --- |
| Statement | `name = Expression`, one per line; `root = ...` is the entry | Each line names one piece; pieces refer to each other by name; arguments are positional |
| Component | `Card([a, b])`, `Button("Add", action)` | A call to a component from the closed catalog; its props are a zod schema whose key order is the argument order |
| Page variable | `$tone = "neutral"` | A value held in the page only (simple string or number), bound to an input |
| Read | `s = Query("tool", {args}, {defaults}, refreshSeconds?)` | Calls a named tool on render, shows the defaults until the answer comes, re-runs when a `$variable` in its args changes |
| Write | `m = Mutation("tool", {args})` | Calls a named tool only when a button runs it; exposes `m.status`, `m.data`, `m.error` |
| Button behaviour | `Action([@Run(m), @Run(s), @Reset($x)])` | Steps run in order on click; a failed mutation stops the rest |
| Talk to the LLM | `@ToAssistant("text", context)` | Sends the click to the assistant as a chat message; a button with no action does this with its label |
| Edit | output only the changed statements | The runtime merges by statement name, so the LLM patches the UI instead of rewriting it |
| Library extras | `defineComponent`, `defineFunction`, `defineAction` | A host can add its own components, `@` functions and button steps |

The tools that Query and Mutation call are not defined in OpenUI. The host hands them in, shaped like MCP tools (name, description, input schema, output schema). So OpenUI's model is: the LLM writes the UI, the user clicks, a click either calls a host tool or sends a chat message back to the LLM. Three things it has no word for: another participant changing the same data while the page is open, who made a change, and state that both sides share (its `$variables` live in the page only).

## 2. How Berberine uses it today

Three parties touch a widget. The **host** is the widget's own code inside the app. The **page** is what Rohan sees. The **agent** works over the app's MCP server.

- **Host:** `ctx.widgets.register` gives the widget a state object and a list of actions. Each action has a name, a kind (query reads, mutation changes), an argument schema and a handler. Every state change pushes a live `data` message to the page and records a change with `by` (who made it).
- **Page:** an OpenUI program. `Query("get")` and `Mutation("add")` both POST to `/api/widgets/<slug>/call` and land in the same host handler. The seed widget is three lines: a card, a number, and a button that runs `add` then re-reads `get`.
- **Agent:** `widget_describe` returns the action names, kinds, argument schemas, state and source. `widget_call` runs the same handler. `widget_changes` and `widget_await` show what the user did, each change marked with `by`.

So the two-way contract already sits on the host: one state, one action list, live updates both ways. OpenUI only draws the page and names which action a button runs. Berberine also strips OpenUI's `@ToAssistant`, `@OpenUrl` and `Form` from the guide (`shell/scripts/guide.ts`), so a click reaches the agent only through state.

**How much runs through OpenUI.** Of the 11 installed widgets with a program, 8 are one `Query` plus one hand-written React component (tracker, board, canvas3d, council, health-compass, music, portrait, ask). 3 compose catalog parts (mulla-daily, smoke-queue, visualizer-3d). codex-chess has no program. The Dec 15 trace found that none of Tracker's 8 mutation call sites goes through an OpenUI `Mutation`: the React component calls the host directly.

**History.** On 29 Nov a review recommended removing OpenUI because it is "strictly one-way" and gives the agent no view of the page (`docs/explore/reviews/future-of-ui-verdict.md`). On 1 Dec Rohan reversed that: OpenUI stays as the program layer, Vercel UI SDK supplies the controls under it, and UI SDK's `createAgent()` (a bridge that lets an agent read and operate the page itself) waits until it is stable (`widget.ui_sdk_under_openui` in `docs/specs/ui-sdk.md`). The spike behind that decision measured the bridge at 41 to 58 ms, with two open defects in beta.19 (`docs/explore/widget-system/ui-sdk-spike.md`).

## 3. What goes wrong in Tracker and the others

These come from reading the code. Nothing was run.

1. **Actions have no description.** `WidgetAction` has no description field (`widgets/src/index.ts:221`), so the agent sees only `setSearch {search}` and guesses what it is for. visualizer-3d keeps its own private description list (`src/index.ts:34`) to work around this.
2. **Shared things live where the agent can't see them.** Tracker's page keeps 22 `useState` values, including the status filter and the view, and stores comments in `localStorage` (`page/comments.tsx`). The agent can't see what filter Rohan picked or read his comments. OpenUI's `$variables` are page-only by design, so they have the same problem.
3. **Actions are shaped for buttons, not for jobs.** Tracker gives the agent `setSpecState`, `dropPr`, `dismiss` and `open`. To show Rohan something, the only tool is `setSearch`. There is no way to add a comment or point at an item. This is the "no agent action to update itself" that Rohan saw.
4. **One string carries a hidden protocol.** visualizer-3d has one action, `act`, whose single argument `op` (up to 500,000 characters) is parsed with a regex like `verdict:<n>:<text>`. The agent has to learn a private language.
5. **Two lists in practice.** `setOrder` exists only for the page and `setSearch` only for the agent.
6. **Ceremony with no payoff.** The 8 one-component widgets still carry the catalog id, `child.tsx`, `library.tsx` and the wrong-catalog gate just to show one React component.
7. **Patches for timing.** After `refresh`, Tracker re-reads on a 1.5 second timer instead of trusting the live `data` message.

**Notes widget.** Its source is not in the repo or on `spike/installed-widgets`, so I could not check why the agent struggles to add one line. My guess, unverified: there is no add-one-line action, only a setter for the whole text, which is points 1 and 3.

## 4. The structure: state, actions, view

This is Claude's proposal, not a decision. A widget has three parts.

- **State:** one object on the host. Anything the other side should see lives here: the items, the filter Rohan picked, the item the agent points at, comments. Only things nobody else cares about stay on the page, such as hover.
- **Actions:** the only way state changes. One list, the same for the user and the agent. Each action has a name, one sentence on what it does, typed arguments with a sentence each, and a kind.
- **View:** draws the state and calls actions, nothing else. One way per case. A widget built from catalog parts writes a short OpenUI program. A widget that needs its own drawing writes React through one kit hook, `useWidget()`, which gives `state` and `call`.

**Seeing each other live.** Every change already sends the new state to the page and a change record with `by` to the agent. Add one built-in, not one per widget: `focus`, the item each side is on. The page highlights the agent's focus, and the agent reads Rohan's. This replaces `setSearch`-style workarounds.

**Rules for the agent that builds a widget.** Each is checked on the registered object or the build's import list, not by text matching.

1. Every action and every argument has a description, or install refuses.
2. Anything the user can do, the agent can do with the same action, and the reverse.
3. Arguments are typed fields. A free string only holds real text, such as a note, never an encoded command.
4. Each list gets add, change and remove for one item, so adding one line is one call.
5. Pages don't import `localStorage` or call the host outside the kit hook.
6. The test run already calls each action once. It also checks that each change reaches the page.

**Rules for the agent that uses a widget.** `INTERACT_GUIDE` already says to describe first, call actions, and read changes with `by`. Add: set `focus` when pointing something out.

**What this removes.** visualizer's private description list, the `$variable` Select workaround in `guide.ts`, the page copies of state in Tracker, the catalog ceremony for React-page widgets, `setSearch` as a pointer, and the 1.5 second re-read.

### The parts, and how they look

The kit catalog `shadcn-widgets@1` has 24 parts. The look lives in the skins, not in each widget, so any page built from parts gets it with no work. This matches Rohan's Dec 15 comments: the UI SDK is the behaviour layer, the look is "skins", and there is no rule forcing one hero or one purpose.

| Parts | What they do | User | Agent | How they should look |
| --- | --- | --- | --- | --- |
| Card, CardHeader, Row, Col, List, Separator | Hold other parts | Nothing | Nothing | One surface per window with no card-in-window seam; hairline lines; one spacing scale (review fixes 1, 3, 4) |
| TextContent, Stat, Badge, Progress, Alert, Table | Show state | Reads | Reads the same values in state | Stat as a large hero number; one type scale (fixes 2, 4) |
| BarChart, LineChart, Series | Draw lists from state | Reads | Reads the list | Colours readable on white and dark; small sparkline form (fixes 2, 6) |
| Empty | Shows nothing-yet | Reads | Reads | Proper empty, loading and error states (fix 5) |
| Button, Input, Checkbox, Select, Combobox, Slider | Each bound to one action | Clicks or types | Calls the same action; the value comes from state, so both see it | UI SDK behaviour (focus, keyboard) under skin tokens; a pending and a failed look taken from the action's status (fix 5) |
| Dialog, Popover | Overlays | Opens | Sees it only if open is in state | A dialog that blocks the user records open in state; dock, panel and menus on the same tokens (fix 8) |
| New: hero number, sparkline, ring | Glanceable views (Dec 14 plan) | Reads | Reads | Answer at a glance (fix 2) |

Two more look rules fit the two-way model. A short highlight marks a change that came from the other side (`by`), which is the purposeful motion of fix 7. The agent's `focus` gets one fixed style in every skin.

**The look itself.** Rohan set the design language on 2 Dec: frosted glass and soft depth (`docs/specs/design.md`). That spec takes its numbers from a HealForm write-up, which Rohan says is a separate thing and not the research for these parts. The Berberine look work from around 11 Dec is the skins spec (`docs/specs/skins.md`, PR #334): a white background (`#F4F5F6` since 15 Dec), black text, yellow only as a fill, a dark skin that follows macOS, and one skin source so people can make and share skins. I found no separate research document on the look from 9 to 13 Dec. Both specs are advice to agents, not gates. Fix 9, what "delightful" means for the brand, is still his call.

## 5. Verdict: is OpenUI the right tool?

This is Claude's judgement, not a decision.

OpenUI is a fair tool for drawing a page from a closed catalog: an agent writes a few lines, and later edits one statement by name. It is the wrong place to define actions or shared state. It knows one user and one page, its variables are page-only, and it has no idea of who made a change. Berberine already solves the two-way part on the host.

**Costs today.** 8 of 11 widgets use it only as a wrapper. Berberine strips the parts that talk to the agent. Berberine pins 1.0.1, while 1.3.0 shipped on 7 Dec, and four layers have to upgrade together (ibl.ai, 16 Oct). The spec is a prompt generated from the library, so it changes with each release.

**What I suggest.** Keep OpenUI, as Rohan decided on 1 Dec, but only as the view language for catalog widgets. Make the host state and action list the one required contract, with the rules in section 4. Don't route actions through OpenUI. The 29 Nov option of removing OpenUI fully saves the ceremony but loses the short programs and edit-by-name, and isn't worth a migration now. If the agent later needs to see the page itself, such as a half-typed draft, the existing option is UI SDK `createAgent()` once its two defects close. With the rule "if the other side should see it, it's state", most of that need goes away.

## 6. Sources

- `@openuidev/lang-core` 1.0.1 (15 Oct 2026) and 1.3.0 (7 Dec 2026), `@openuidev/react-lang` 1.0.1, from npm. I read the prompt generator code, which is the spec in practice. The online spec page did not load.
- thesysdev/openui README on GitHub.
- ibl.ai blog on OpenUI 1.0, 16 Oct 2026, a vendor post.
- Berberine `main` at a269f59: `widgets/src/index.ts`, `widget-kit/src/channel.ts`, `widget-sample`, `mcp/src/interact-guide.ts`, `mcp/src/library-guide.ts`, `shell/scripts/guide.ts`, `shell/src/library.tsx`.
- Installed widgets on `spike/installed-widgets` at 6726752.
- Repo docs: `future-of-ui-verdict.md` (29 Nov), `ui-sdk-spike.md` (29 Nov and 1 Dec), `specs/ui-sdk.md`, `specs/design.md` (2 Dec), `specs/skins.md` (12 Dec), `reviews/2026-12-14-look-and-feel.md`.
- The HealForm write-up is named in `specs/design.md`. I did not open it, since it is in another repo.
