# connect.adapter: work in progress (not implemented yet)

This folder holds everything done so far for the `connect.adapter` part of `docs/specs/connect.md` (spec and plan merged in PR #186). **No adapter code has been written yet.** The work so far is planning and critique only.

## What happened (29 Nov 2026, IST)
- **Stage 1 plans:** three independent plans from three providers.
  - Codex gpt-6.2-sol (OpenAI) in `plans/plan-codex.md`.
  - Kimi K3 via mr (Moonshot) in `plans/plan-kimi.md`.
  - Grok 4.7 via mr (xAI) in `plans/plan-grok.md`.
  - The Opus and Sonnet planners were deferred by `mr guard` because the Claude 5-hour usage window was at 90-100%. Their briefs and logs are kept.
- **Merge:** the three plans were merged into `plans/plan-merged-r1.md` and then `plans/plan-merged.md`.
- **Critique round 1:** Codex and Kimi, in `reviews/c1-*.md`.
- **Critique round 2:** Codex and Grok, in `reviews/c2-*.md`.
- **Task file:** `task/connect-adapter.md` (r3), with r2 kept for diff.
- **Critique round 3 (Opus via mr):** queued behind the Claude usage window. It never ran.

## Not done
- The Opus critique, task r4, the implementation via `mr run` (`briefs/i1-implement.md`), cross-provider code review (Codex and Kimi), tests, and the host-side `lastRequestAt` change.

## Why it took long
The executor running this was interrupted twice. Claude usage limits also blocked the Opus and Sonnet stages, so the run waited on them instead of continuing.

## Excluded
Raw Codex stderr (`*.err`, about 2 MB of stream noise) and a duplicate raw plan. Nothing here contains secrets. A scan found only spec references to tokens.
