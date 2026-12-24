# Verification of the patterns `pattern_verification`

This file tells how to check [the architecture patterns](architecture-patterns.md), who runs a check, and when. It is of 24 December 2026. It is a proposal. No part of the pipeline is built.

## Result `pattern_verification.result`

- A rule in prose did not help a reviewer. In three trials, no old fault was found because of a rule.

- A red test helps. When an agent had to prove each claim with a failing test on the real code, it found 7 of 8 old faults, with no false alarm.

- A formal model (TLA+) checks a design and not the code. It is worth its cost when somebody designs a new order of messages, writes, or crashes.

## The trials `pattern_verification.trials`

Each trial used code from just before the repair of an old fault. The agents did not know the fault.

| Trial | Old faults | With the rules | Without the rules |
|---|---|---|---|
| Review in text, one run for each case | 8 | 1 found, 3 partly | 3 found, 2 partly |
| Review in text, two runs for each case | 8 | 8 of 16 runs | 5 of 16 runs, and none of the 3 more came from a rule |
| Red test on the real code | 8 | 7 found | 7 found |

In the third trial, each group also found 43 other true faults with harm. Many are in both groups. The judges counted no false alarm. A run took 4 to 10 minutes.

The limits of the third trial are these:

- The areas were picked, and thus the search was narrower than in a review.

- The faults were not the same ones as in the first two trials. Thus the trials do not compare text with tests directly.

- The rules were written after the faults were known. This helped the group with the rules, and it still found no more.

## A check for each pattern `pattern_verification.checks`

Each check is a small test on the real code, with a fake for the parts around it. Most were red on an old fault and green on its repair. For one check the repair is only a trial copy. Each run took at most 5 seconds.

| Pattern | Check | Red on | Green on |
|---|---|---|---|
| `one_owner_numbered_views` | Random orders of choices, frames, answers, and removes. The window must end at the stored record. | `54ea0b8f` | `78f8bb87` |
| `one_rule_one_home` | Load the host files in plain Node. | `b1166349` | `7a2a1366` |
| `one_rule_one_home` | Run the same random action in the install test and in the host, and compare. | `fae240fb` | `a09e0f9d` |
| `one_version_one_switch` | Stop an install after each write, and start again. | `11655070` | `b3af1ff7` |
| `one_door_to_widget_code` | Send hostile code through each path: sort in place, throw, empty values, functions. | `a09e0f9d` | a trial repair |
| `chat_outlives_the_host` | Start the server two times on one store. The app must still be known. | `2dbfb597` | `1cd8f8fa` |
| `chat_outlives_the_host` | Repeat a request after the second start. It must run one time. | `a09e0f9d` | none yet |
| `app_update_reaches_installed_widgets` | Change one app part at a time, and compare the name of the page build. | `8e94caec` | `7bff3c32` |

No check is ready to block a merge. Another agent planted faults that break the rules, and each check found half of them or fewer:

| Check | Planted faults found |
|---|---|
| Window orders | 2 of 12 |
| Load in plain Node, by reading imports | 3 of 8 |
| Install test against host | 5 of 11 |
| Name of a page build | 2 of 8 |
| Seed install | 4 of 9 |
| Stop after each write | 5 of 10 |
| Hostile widget code | 7 of 15 |
| Chat over a restart | 2 of 8 |

Three of these files print a fault and still pass, because they have no `expect`. The agent wrote a wider version of most checks. The wider install check found all 10 planted faults.

## What formal models are for `pattern_verification.models`

The skill `widget-state-models` has four TLA+ models. They found real design faults on 3 November 2026. Two facts limit them now:

- A model run reads the text of the model and not the TypeScript. When only the code changes, the run gives the same green result.

- Two models cannot see two of the live faults. `widget_install` has no page, and `action_contract` assumes one identity for each chat.

Use a model before the code, for a new order of events between two processes. Then make each rule of the model one test on the real code.

## The pipeline `pattern_verification.pipeline`

The aim is that bad code does not become the example for the next agent.

| Stage | When | What runs | Who judges |
|---|---|---|---|
| `push` | Each push that changes our own code, at most 60 s | Script checks for known faults, and "source changed, but no test changed" | The exit code |
| `attack` | Before the merge of a PR with 50 or more source lines, at most 30 minutes | An agent that did not write the code tries to break it, and commits a red test for each claim | vitest |
| `main_is_red` | The next push after a bad merge | The push script names the merge that broke main, and gives the revert command | The exit code |
| `release` | The start of a release build | The push script, and a list of large merges with no attack | The exit code |

`attack` replaces the text review of today. A claim with no red test blocks nothing.

### Why before the merge `pattern_verification.pipeline.why`

The first idea was to check in groups, some hours or days after the merge. These numbers speak against it (8 to 23 December 2026):

- 232 merges went to main, and 90 changed the source of berberine. Of these 90, 74 had 50 or more source lines. They hold 99% of the changed lines. This is 4.6 PRs each day.

- After a merge to our own code, the median number of later merges to it is 2 in 8 hours, 7 in 24 hours, and 22 in 72 hours. The next agents build on the bad code in that time.

- A revert gets hard fast. The bad merge `b1166349` could be reverted cleanly for about 10 hours.

- A check after the merge needs a timer, a search for the guilty merge, a revert, and a person who reacts. A check before the merge needs none of these.

The part of the idea that holds: a slow check at each commit or at each small PR is not worth its cost.

### How a check enters `pattern_verification.pipeline.enter`

1. It comes in the same PR as the repair of the fault.

2. It is red on main without the repair, and green with it. The script proves this.

3. It gives no false red on the last 20 merges to our own code.

4. The full set stays under 60 seconds.

5. Its red text says where, what it saw, why, how to repair it, and how to run it again.

A check that gives two false reds in 20 merges leaves the same day. A PR that weakens a check needs the yes of the operator.

### What it would have caught `pattern_verification.pipeline.backtest`

| Old faults | Result |
|---|---|
| 1 of 16 | Measured. The script stops the branch 8 hours before the merge. |
| 9 of 16 | Estimated. `attack` can find them. For four of them the chance is about one in two. |
| 6 of 16 | Not caught. They need a real host, a count of reads, or a product decision. |

Thus expect about half of the new design faults, and not all.

### Cost `pattern_verification.pipeline.cost`

- `push` takes about 1 second now.

- One attack in the trial used about 33,000 output tokens, 215,000 tokens written to the cache, and 3 million tokens read from it. At 4.6 attacks each day, this is about 150,000 output tokens each day.

- A PR can wait up to 30 minutes more before its merge.

### Weak points `pattern_verification.pipeline.weak`

- An agent can write an attack line without a real attack. Only a look back at the results shows this.

- `--no-verify`, another computer, or a merge in the browser goes around the push script. The next push finds only what a script can see.

- The limit of 50 lines was chosen after the sizes of the old faults were known.

- The checks use the installed packages and fakes. The real app, the focus, the looks, and the speed stay with the smoke runs.

## Order to build `pattern_verification.build`

1. Repair the setting of the Git hooks. Today it points to the main checkout, so each worktree uses the hooks of the branch that is open there.

2. Write `tools/design-check.mjs` with two checks: the load in plain Node, and "source changed, but no test changed".

3. Write one page for the attack, and change the review rule in `docs/tasks/README.md`.

4. Repair the live faults of the patterns. Each repair brings its check.

5. Add the release step.

6. Look back after 40 attacks. If they found fewer than 5 true faults with harm, stop them.

## Sources `pattern_verification.sources`

An agent opened the sources again and read 37 claims. 23 held, and 14 were weaker than first written. These are the ones that this file uses:

- Agents copy the code that is near them, and a written priority rule changes this: [arXiv 2610.38244](https://arxiv.org/html/2610.38244). It is a preprint, with two small coding patterns.

- Google tests in groups after the merge, and prefers a rollback: [Software Engineering at Google, chapter 23](https://abseil.io/resources/swe-book/html/ch23.html).

- MongoDB stopped a check of server traces against a model after about 10 weeks. Tests made from a small model worked: [MongoDB engineering blog](https://www.mongodb.com/company/blog/engineering/conformance-checking-at-mongodb-testing-our-code-matches-our-tla-specs).
