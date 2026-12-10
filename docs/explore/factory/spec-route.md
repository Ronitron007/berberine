# The route from spec to merge `factory.spec_route`

This file answers one question. Do pstack and superpowers still hold against the newer published systems for the route from spec to merge?

An Opus research agent wrote the comparison on 2026-12-08. The main session checked three of its claims: the star counts, the `converge` command of Spec Kit, and the files in `tools/`.

## Words `factory.spec_route.words`

| Word | Meaning |
|---|---|
| Route | The stages that turn an idea into merged code. |
| Stage | One of spec, plan, task split, implementation, check against the spec, review, and merge. |
| Carrier | The file that takes the spec to the implementer. |

## Verdict for each stage `factory.spec_route.verdict`

Our route holds in four of the seven stages.

| Stage | pstack | superpowers | Strongest mechanism in another system | Verdict |
|---|---|---|---|---|
| spec | `how`, `architect`, `interrogate` | brainstorming with a builder check | The validation contract of Factory Missions | holds |
| plan | `check-plan.mjs`, structure only | `writing-plans` | The plan-checker of GSD needs each requirement ID in a plan | gap |
| task split | Verifiable units, one worktree for each agent | Right-size tasks with `Consumes` and `Produces` | The tags `_Boundary:_` and `_Depends:_` of cc-sdd | holds |
| implementation | The Feature playbook, `arena` | A new implementer for each task | The waves of GSD with new context | holds |
| check against the spec | `prove-it-works` | The reviewer checks against the brief | `converge` of Spec Kit, `verify` of OpenSpec, property tests of Kiro | gap |
| review | `interrogate` needs a run for each finding | "Do not trust the report" | The review lenses of BMAD | holds |
| merge | One independent verdict for each PR | `finishing-a-development-branch` | OpenSpec merges each change into one current spec | gap |

## Mechanisms that our route lacks `factory.spec_route.missing`

pstack, superpowers, and the task protocol of berberine do not have these five mechanisms.

- A coverage script. It fails when an acceptance row has no plan unit and no test. The plan-checker of GSD does this. The `analyze` command of Spec Kit does it with an LLM. `tools/` has no such script (verified, read on `origin/main`).

- A convergence pass. After the last unit, it reads the whole spec against the code. It adds each unmet item as a new task and changes no other line. The `converge` command of Spec Kit does this (verified, read `templates/commands/converge.md`).

- Change files. Each change lists the added, changed, and removed requirements. The archive step merges them into one spec of the current behavior. OpenSpec does this (verified).

- Stale flags. When a spec changes, the plan units and the task files from that spec get a stale mark. 8090 says this in its blog (inferred, closed source).

- Property tests from requirements. Each requirement gets properties, and a failed test gives a small counterexample. Kiro does this (verified, its docs).

## The systems in the comparison `factory.spec_route.systems`

The star counts are in `factory.prior_art.spec`. This part gives the route of each system.

| System | Stages | Carrier | Check against the spec |
|---|---|---|---|
| Spec Kit | constitution, specify, clarify, plan, tasks, analyze, implement, converge | `spec.md`, `plan.md`, `tasks.md` | `analyze` reads only. `converge` adds a "Convergence" phase to `tasks.md`. |
| Kiro | requirements in EARS format, design, tasks | not verified | Properties for each requirement, as property tests. |
| OpenSpec | propose, apply, verify, archive | A change folder with `proposal.md`, `design.md`, `tasks.md`, and requirement deltas | `verify` reports only. `archive` asks the user. |
| BMAD | brief, PRD, UX, architecture, stories, build | not verified | Review lenses. The adversarial lens needs at least 10 findings. |
| Tessl | clarify, spec, approval, implement, verify | closed source | An approval gate (verified). |
| Task Master | PRD, tasks with dependencies, next task | The task list | None (inferred). |
| GSD | discuss, plan, execute in waves, acceptance tests, ship | `PLAN.md`, `CONTEXT.md`, `VALIDATION.md` | The plan-checker. A failed acceptance test becomes a new plan. |
| Compound Engineering | brainstorm, plan, work, review, compound | One plan file | The review stage. Lessons go to `docs/solutions/`. |
| 8090 | Refinery, Foundry, Planner, Assembler, Validator | Work orders | A knowledge graph links requirements, plans, and code, and flags drift. |
| Factory Missions | clarify, validation contract, features, workers, validators | The contract | Validators test as a user. They report and never fix. |

The research also looked at cc-sdd (3,799 stars), Spec Kitty (1,767), CCPM (8,490), Conductor (3,854), and Agent OS.

## What the agent did not verify `factory.spec_route.unverified`

- The approval gate and the file names of Kiro.

- The gate and the carrier of BMAD.

- How Tessl links a spec to its tests.

- The spec checks of Agent OS, Task Master, CCPM, and Conductor.

- The gate and the Validator of 8090.
