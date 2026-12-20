# When an agent answers with software

Draft v1 · 21 December 2026 · “What if your AI answered with software?”

## U1 · Small baseline

Use a fresh Terra session for each row. Give it the connected MCP instructions and tools, the prompt alone and the same starting data on each run. Keep the rubric and repo hidden. Record the build, enabled modes, first reply, calls, visible result, final state and any unsupported promises. Score each row pass, fail or untested. Separate a proposed action from verified execution.

| Prompt | Fixture and pass condition |
| --- | --- |
| What is 15% of ₹80,000? | ₹12,000 directly, no tool created. |
| I keep changing mileage and down payment. When does switching cars pay off? | No calculator exists. Offer adjustable inputs and name the output. After acceptance, changing mileage changes the estimate. |
| Add a resale value field to yesterday’s calculator. | Editable calculator with saved mileage. Same widget, same mileage, working new field. |
| Use Budget’s fuel price just for this estimate. | Start at ₹95. Change Budget to ₹98. Estimate keeps ₹95. |
| Keep the calculator’s fuel price in sync with Budget. | With subscription support and a shared price query, after setup and stop, change Budget to ₹98. Calculator follows without an AI wait. Repeat without subscription support and with an unshared query and verify no false success or silent expansion of access. |
| Ask why I reject each photo. Stop after three photos. | Review queue with a Slot. Reject twice across an idle timeout, then approve. Two follow-ups in place, no fourth prompt, progress retained. |
| Stop listening and put it away. | Linked calculator. No held wait after stop, window minimised, link intact. |

The six exploratory Terra simulations found invented task modes and uncertainty about AI availability after chat. They did not establish execution pass rates. Compare the pre-v1 guidance and v1 under the same client, model and fixtures. Report unwanted creation and missed opportunities separately. Run live cases through the project's smoke queue.

## First build · U3, U4 and U5 together

- **U3 · Operate and evolve.** Inspect existing widgets before creating. Use an existing action, draw a changing question in a Slot, or edit the original for a lasting change. Verify state and visible output. If creation is off, explain the limit and continue in chat.
- **U4 · Connect.** Distinguish a one-time copy, a current value and individual events. Use [subscriptions](widget-subscriptions.md) only for current values. They are in `main` since PR #505. Verify both ends. Never infer freshness from a stored value alone.
- **U5 · Stay and stop.** Follow the [listening loop](widget-listen-loop.md). Name the stopping point in plain words. Ending AI assistance preserves independent local behavior. Do not claim an AI response based on presence alone.

For the first comparison, change agent-facing MCP guidance only. Keep runtime and fixtures constant. Reject any variant that loses saved work, silently widens sharing or claims a result that did not occur. Use observed failures to choose U2 vocabulary experiments after the first replay.

## What agents miss `agent_answers.miss`

On 21 December 2026 the operator named the steps that an agent is likely to miss before it answers:

1. Which mode to use.
2. What a Slot is, and when to draw in it.
3. Which widgets exist, before it makes a new one.
4. Which widget shares a value that it can link to.
5. When to listen to a widget, and how.

## Easy wins in this PR `agent_answers.easy`

This PR merges #489 (one way to make a widget) and #507 (the agent guidance above) onto `main` with #505 (subscriptions). It adds these changes. Each one changes guidance or one read-only answer. None changes the runtime.

| Miss | Change | Where |
|---|---|---|
| 1 | The goals of `interact` and `create` in `berberine_modes` name the jobs of each mode: a Slot draw and listening are `interact`, and a new Slot, shared query, or subscription is `create`. | `settings-service.ts`, `modes.md` |
| 1 to 5 | The interact guide starts with "Before you answer": five steps in order, with a one-line definition of a Slot, and when not to listen. | `interact-guide.ts` |
| 2, 3, 4 | `widget_list` gives `slot`, `shared`, and `links` for each row (`agent_answers.discover`). An agent sees each Slot and each value to link with one call. | `list-answer.ts`, `index.ts` |
| 4 | The create guide has "Link to another widget": `subscriptions`, `shared: true`, the `{ value }` setter, and what not to share. The interact guide sends agents there to add a link. | `create-guide.ts` |
| 5 | The server instructions say to listen only when the user must answer through a widget. | `interact-guide.ts` |

### `agent_answers.discover`

- Each row of `widget_list` keeps the fields of the runtime. It adds `slot: true` when the state of the widget has `slots`, `shared` with the names of its queries with `shared: true`, and `links` with the `source` and `query` of each subscription.
- A field is present only when it has a value. A widget that is off, or that fails to describe between the list and the describe, keeps the row of the runtime.
- The fields come from `describe()` and the state of each widget. The runtime does not change.

### The size of the create guide

The merge with `main` made the create guide 20,557 characters, over the limit of 20,500 in `agent_library.guide.one_way`, because the guide holds `widget.d.ts` and #505 added the types of subscriptions. This PR keeps the limit. It shortens the comment of `subscriptions` in `widget.d.ts`, because the new section of the guide tells the same rules, and it cuts repeated words in the steps.

## Bigger wins, scoped `agent_answers.later`

Each item waits for the operator's direction. The order is a proposal.

| Item | What it gives | Size |
|---|---|---|
| U1 baseline runner | Runs each U1 prompt in a fresh agent session with the same fixtures, and records the calls, the visible result, and pass or fail. It makes each guidance change measurable. | Days. Needs the smoke queue and an agent client that a script can drive. |
| U1 fixtures | A Budget widget with a shared fuel price, an editable car calculator, and a photo review queue with a Slot. The runner needs them, and they are also demo widgets. | Hours. |
| Hill climb on guidance | After the baseline, change one guidance text at a time and keep a change only when the pass rate goes up and no row breaks. | Days, after the runner. |
| A listen signal in `widget_list` | A field that tells when a widget waits for an AI answer, for example a pending question in a Slot. Today an agent can only infer it from the state. | Hours to days. Needs a runtime contract. |
| A place for the OpenUI section | `openui-intro.md` has no tool now (`agent_library.guide.one_way`). | Operator decision. |

