# Plan for `agent_fixes` `agent_fixes.plan`

This plan implements `docs/specs/agent-fixes.md`. A fresh reviewer, not the implementer, reviews each unit.

Research: each fix uses code that exists here, so no unit adds a package. `docs/specs/agent-fixes.md` names that code.

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| `fixes.answers` | `agent_fixes.answers` | The specs of `mcp` and `widgets`, and `tools/widgets-mcp.mjs` over MCP, with one case for each heading | `ignored` is never set. `widget_await` waits on an unknown action. `LISTEN_HINT` has no condition. | `reach.list_and_turn_on`, because both change `berberine/mcp/src/index.ts` |
| `fixes.app` | `agent_fixes.app` | `apps/desktop/tests`, and `tools/connect-adapter.mjs` with a host restart | The adapter sends the notice for the first host. The fallback runs after a good capture. | None |
