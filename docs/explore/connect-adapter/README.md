# connect.adapter: planning notes

This folder holds the planning briefs, provider plans, and critiques for the unit `connect.adapter` of `docs/specs/connect.md`.

The task file lives at `docs/tasks/connect-adapter.md`. That path is the authority for this unit. The old copy in `task/connect-adapter.md` is a pointer. `task/connect-adapter-r2.md` is the earlier draft, kept for diff.

The implementation is on this branch, in draft [PR #188](https://github.com/Ronitron007/deepWidgets/pull/188).

## What happened (29 Nov 2026, IST)

- **Stage 1 plans:** three independent plans from three providers.
  - Codex gpt-6.2-sol (OpenAI) in `plans/plan-codex.md`.
  - Kimi K3 via mr (Moonshot) in `plans/plan-kimi.md`.
  - Grok 4.7 via mr (xAI) in `plans/plan-grok.md`.
  - The Opus and Sonnet planners were deferred by `mr guard` because the Claude 5-hour usage window was at 90-100%. Their briefs and logs are kept.
- **Merge:** the three plans were merged into `plans/plan-merged-r1.md` and then `plans/plan-merged.md`.
- **Critique round 1:** Codex and Kimi, in `reviews/c1-*.md`.
- **Critique round 2:** Codex and Grok, in `reviews/c2-*.md`.
- **Task file:** moved to `docs/tasks/connect-adapter.md`, in the usual task format, and updated to use `@modelcontextprotocol/client` 2.2.0's Streamable HTTP transport.

## Excluded

Raw Codex stderr (`*.err`, about 2 MB of stream noise) and a duplicate raw plan. Nothing here contains secrets. A scan found only spec references to tokens.
