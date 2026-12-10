# Factory for agent-written code `factory`

This folder holds the research of 2026-12-06 to 2026-12-10 on one question. How does berberine make sure that coding agents add no careless code? This file gives the layers of a software factory, the state of berberine in each layer, and the suggestions. The other files give the evidence.

Nothing in this folder is a decision. Each suggestion is a proposal for the operator.

Labels on claims:

- "verified": a session ran or read it, and the text names the command or the file.

- "inferred": it follows from docs or code, but nobody ran it.

- "a guess": nobody checked it.

## Words in this folder `factory.words`

| Word | Meaning |
|---|---|
| Software factory | A system where agents write the code and gates check each change before the merge. |
| Gate | A check that can fail and that stops a change. |
| Layer | The place on the route from idea to merge where a gate sits. |
| Slop | Careless generated code. Examples are dead code, copied blocks, silent catches, and type escapes. |
| Product code | `berberine/` and the files `apps/desktop/src/berberine-*.ts`. |
| Check scripts | The files `tools/*.mjs`. |
| Acceptance row | One row of the `Acceptance` table of a spec. It gives a case and the result that must hold. |
| Implementer | The agent that writes the code of a unit. |
| Reviewer | The agent that reviews the PR of a unit. |

## Files in this folder `factory.files`

| File | Content |
|---|---|
| `factory.md` | This file. |
| `prior-art.md` | The published systems for each layer, with star counts and gates (`factory.prior_art`). |
| `slop-scan.md` | The scan of our code on 2026-12-08, and the scanner aislop (`factory.slop_scan`). |
| `spec-route.md` | Our route from spec to merge, against 15 published systems (`factory.spec_route`). |
| `lint-rules.md` | The census of lint rules in 30 repositories, and the verdict for our code (`factory.lint`). |
| `lint-census-rules.csv` | The census data for each rule. |
| `lint-census-repos.csv` | The census data for each repository. |

## The six layers `factory.layers`

Public software factories put their gates in six places. A session inferred this grouping from the sources in `factory.prior_art`.

| Layer | How it stops slop |
|---|---|
| `spec_before_code` | A human approves the spec. A check then compares the code with the spec. |
| `fixed_rules` | Linters and structural tests enforce the rules. Prompt text does not do that work. |
| `slop_scan` | A scanner with fixed rules finds dead code, copied blocks, and type escapes. |
| `hidden_tests` | The implementer can not read the tests. Thus it can not write code that only passes them. |
| `independent_reviewer` | A model that did not write the code reviews it. |
| `merge_policy` | A policy file or a merge queue decides what can merge. |

The sources agree on four points (inferred across the sources):

- The model that writes the code does not check it.

- A gate with fixed rules stops the merge. It does not only warn.

- The slow part is the check of the code, not the writing of the code.

- Most teams keep a human gate.

## berberine in each layer `factory.today`

A session read each row on `main` at `0df3b924ee` on 2026-12-10 (verified), unless the row says otherwise.

| Layer | Today |
|---|---|
| `spec_before_code` | A spec, a plan, and a task file for each unit. One plan unit is one PR. `docs/tasks/README.md` is the protocol. Two specs have an `Acceptance` table. |
| `fixed_rules` | oxlint with a config of 362 lines. Its overrides reach only `berberine/*/src/**`. `tools/widget-kit-imports.mjs` checks one import boundary. One hook exists, `head-node-reminder.sh`. |
| `slop_scan` | The script `duplication` runs `jscpd` on `packages` and `scripts` only. No scan covers our code. |
| `hidden_tests` | Four TLA+ models and their replays. Each check is in the repository, where the implementer reads it. |
| `independent_reviewer` | A new Opus reviewer for each unit. A Fable reviewer for the units `turn.*` and `grants.*` (operator rule). |
| `merge_policy` | A session derives the checks for a merge from the diff, by hand (operator rule). The only workflow is `desktop-release.yml`. |

berberine also has a second factory, inside the product. `widget_install` runs gates on each widget that an agent writes. This folder does not cover that factory.

## Suggestions `factory.suggestions`

### For `spec_before_code` `factory.suggestions.spec`

- Add a script that fails when a diff changes a file that the task file does not name. Today this rule is prose in `tasks.protocol.work_rules`.

- Add a script that fails when an acceptance row has no plan unit and no test. The plan-checker of GSD does this.

- Add a convergence pass after the last unit of a plan. The pass reads the whole spec against the code. It adds each unmet item as a new task. The `converge` command of Spec Kit does this.

`factory.spec_route` gives the full comparison and two more mechanisms.

### For `fixed_rules` `factory.suggestions.rules`

- Turn each repeated review finding into a lint rule or a structural test. Put the fix in the error text, so the agent reads it. The Codex team of OpenAI works this way.

- Turn on `import/no-duplicates`. Turn on `no-unused-vars` for the check scripts. Each rule has real hits in our code.

- Turn on five rules that have zero hits today: `no-async-promise-executor`, `no-duplicate-case`, `no-unsafe-finally`, `react/exhaustive-deps`, and `eqeqeq` with the option `{"null": "ignore"}`.

- Close two holes in the lint config. The check scripts get no lint, because `ignorePatterns` has `**/*.mjs`. The 11 files in `berberine/mcp/widget/` get no rules, because no override reaches them.

- Do not turn on `curly`, `no-console`, `typescript/consistent-type-imports`, `react/rules-of-hooks`, or `no-redeclare`. Their hits are style or false positives.

`factory.lint` gives the evidence for each rule.

### For `slop_scan` `factory.suggestions.scan`

- Add one script in `tools/` that runs the duplication scan, a dead-code scan, and the slop patterns on product code and check scripts.

- Run the script on each PR, inside the check of the task. Each `jscpd` run on our code took less than 1 second (verified). A run for each commit adds nothing (inferred).

- Start with the two real findings of the first scan. The check scripts have 10% duplicated lines. Six files have more than 1,000 lines.

- aislop is a candidate for the script. Nobody ran it. It is a download of 116 MB from one maintainer, so it needs the yes of the operator.

`factory.slop_scan` gives the scan results.

### For the last three layers `factory.suggestions.last_three`

Each of these is one idea. Nobody worked out how to add it.

- `hidden_tests`: the reviewer owns scenarios that the implementer never reads. StrongDM keeps its scenarios outside the code base for this reason.

- `independent_reviewer`: the reviewer is always a different model from the implementer. Turbo Flow asks for an approval from a different model family.

- `merge_policy`: a script maps the paths of a diff to the checks to run. Then each merge of the same diff gets the same checks.

## What is not done `factory.open`

- Nobody worked out how to add the last three layers.

- Nobody ran aislop on our code.

- Nobody ran three type-aware rules on product code: `restrict-template-expressions`, `unbound-method`, and `no-base-to-string`.

- The benchmarks of the review bots disagree, and their vendors ran them. The research found no independent benchmark.

- The first scan counted patterns with ripgrep. It did not count dead code or narrative comments.
