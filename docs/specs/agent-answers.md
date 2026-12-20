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
- **U4 · Connect.** Distinguish a one-time copy, a current value and individual events. Use [subscriptions](https://github.com/Ronitron007/berberine/pull/505) when available and only for current values. Verify both ends. Never infer freshness from a stored value alone.
- **U5 · Stay and stop.** Follow the [listening loop](widget-listen-loop.md). Name the stopping point in plain words. Ending AI assistance preserves independent local behavior. Do not claim an AI response based on presence alone.

For the first comparison, change agent-facing MCP guidance only. Keep runtime and fixtures constant. Reject any variant that loses saved work, silently widens sharing or claims a result that did not occur. Use observed failures to choose U2 vocabulary experiments after the first replay.
