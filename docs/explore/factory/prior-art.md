# Published systems for each layer `factory.prior_art`

This file lists the published systems that put a gate in each layer of `factory.layers`. A session collected it on 2026-12-06 and 2026-12-08.

A session verified each star count and each push date. The command was `gh api repos/<owner>/<repo>` on 2026-12-08. Each gate description comes from a search summary, unless the row says that a session read the page.

## Systems for `spec_before_code` `factory.prior_art.spec`

| System | Stars | Gate |
|---|---|---|
| superpowers (`obra/superpowers`) | 334,663 | Skills for brainstorm, plan, subagent work, and review. |
| Spec Kit (`github/spec-kit`) | 154,447 | `spec.md`, `plan.md`, `tasks.md`. The commands `analyze` and `converge` compare code with the spec. |
| OpenSpec (`Fission-AI/OpenSpec`) | 76,657 | A change folder with requirement deltas. `verify` reports, and `archive` merges into one spec. |
| BMAD (`bmad-code-org/BMAD-METHOD`) | 56,344 | Roles from brief to stories. Review lenses. |
| Task Master (`eyaltoledano/claude-task-master`) | 28,606 | Tasks with dependencies from a PRD. |
| Compound Engineering (`EveryInc/compound-engineering-plugin`) | 26,361 | One plan file. Lessons go to `docs/solutions/` for the next plan. |
| GSD (`open-gsd/gsd-core`) | 12,113 | A plan-checker with 8 dimensions. The human answers each acceptance test. |
| Agent OS (`buildermethods/agent-os`) | 5,678 | Coding standards go into the spec. |
| pstack (`michael-denyer/pstack-claude`) | 5,360 | Playbooks and principles. `interrogate` needs a run for each finding. |
| Kiro | closed source | Requirements in EARS format. Property tests for each requirement. |
| Tessl | closed source | The spec is the long-lived artifact. An approval gate before the code. |
| 8090 Software Factory | closed source | A Validator module flags code that drifts from the spec. |
| Factory Missions | closed source | A validation contract before the features. Validators report and never fix. |

The old GSD repository `gsd-build/get-shit-done` has 64,070 stars. Its owner archived it on 2026-05-31.

## Systems for `fixed_rules` `factory.prior_art.rules`

| System | Stars | Gate |
|---|---|---|
| ESLint (`eslint/eslint`) | 27,709 | Lint rules. |
| Biome (`biomejs/biome`) | 26,410 | Lint rules and format. |
| oxc (`oxc-project/oxc`) | 23,853 | oxlint, the linter that berberine uses. |
| Semgrep (`semgrep/semgrep`) | 18,250 | Pattern rules for code and security. |
| ast-grep (`ast-grep/ast-grep`) | 17,036 | Structural search and custom rules. |
| typescript-eslint (`typescript-eslint/typescript-eslint`) | 16,485 | Type-aware rules. |
| dependency-cruiser (`sverweij/dependency-cruiser`) | 7,505 | Rules on which module can import which. |
| eslint-plugin-boundaries (`javierbrea/eslint-plugin-boundaries`) | 1,030 | Layer boundaries as lint rules. |

The method comes from the Codex team of OpenAI. A session read their page "Harness engineering" (verified):

- Custom linters and structural tests enforce a fixed layer order.

- The error text of a lint rule tells the agent how to fix the problem.

- "Taste invariants" are lint rules too. Examples are logs with structure, names, and file size limits.

- Background agents look for code that leaves the "golden principles". They open refactor PRs.

- Few gates stop a merge. Humans can review PRs, but they do not have to.

Thoughtworks gives the same advice. When an agent breaks a convention again and again, make the convention a lint rule or an architecture test.

## Systems for `slop_scan` `factory.prior_art.scan`

| System | Stars | Gate |
|---|---|---|
| knip (`webpro-nl/knip`) | 12,804 | Unused files, exports, and dependencies. |
| SonarQube (`SonarSource/sonarqube`) | 11,245 | The quality gate "Sonar way for agentic AI". An MCP server gives findings to the agent. |
| jscpd (`kucherenko/jscpd`) | 6,670 | Copied blocks. berberine has it. |
| aislop (`scanaislop/aislop`) | 815 | Slop patterns with fixed rules. See `factory.slop_scan.aislop`. |
| sloppylint (`rsionnach/sloppylint`) | 93 | Python only. |

## Systems for `hidden_tests` `factory.prior_art.hidden`

| System | Stars | Gate |
|---|---|---|
| fast-check (`dubzzz/fast-check`) | 5,397 | Property tests. |
| Stryker (`stryker-mutator/stryker-js`) | 3,479 | Mutation tests show a test that checks nothing. |
| TLA+ (`tlaplus/tlaplus`) | 3,383 | Model checks. berberine has four models. |
| Attractor (`strongdm/attractor`) | 1,370 | The spec of the StrongDM agent. |
| dark-factory (`DUBSOpenHub/dark-factory`) | 29 | "Sealed-envelope" tests that the agent can not see. |

A session added fast-check, Stryker, and TLA+ to this layer. They are the popular tools that make a test hard to cheat (inferred).

The clearest example is StrongDM. A session read the write-up of Simon Willison (verified):

- A scenario is an end-to-end user story. StrongDM keeps scenarios outside the code base, as a holdout set.

- An LLM judges each scenario. The result is a "satisfaction" score, not "the tests are green".

- The scenarios run against clones of Okta, Jira, Slack, and Google Docs.

- The page does not say how StrongDM computes the score.

## Systems for `independent_reviewer` `factory.prior_art.reviewer`

| System | Stars | Gate |
|---|---|---|
| PR-Agent (`The-PR-Agent/pr-agent`) | 16,949 | Open-source PR review. |
| claude-code-action (`anthropics/claude-code-action`) | 10,239 | Claude review in a GitHub workflow. |
| reviewdog (`reviewdog/reviewdog`) | 9,794 | Linter output as PR comments. |
| zeroshot (`the-open-engine/zeroshot`) | 2,332 | Independent validators. The run goes on until the change verifies. |
| loki-mode (`asklokesh/loki-mode`) | 1,130 | Nine quality gates and a blind review by three reviewers. |
| Anneal (`mosonlab/anneal`) | 201 | Two independent reviewers before a merge. |
| CodeRabbit, Greptile, Cursor Bugbot, Qodo, Graphite | closed source | Review bots on each PR. |

The benchmarks of the review bots disagree. The own test of Greptile puts Greptile first. A test of AIMultiple puts CodeRabbit first. The research found no independent benchmark.

## Systems for `merge_policy` `factory.prior_art.merge`

| System | Stars | Gate |
|---|---|---|
| beads (`gastownhall/beads`) | 29,478 | The task store under Gas Town. |
| Symphony (`openai/symphony`) | 28,332 | The spec of an orchestrator. It states no gate. |
| Gas Town (`gastownhall/gastown`) | 19,028 | The Refinery is a merge queue with gates. |
| policy-bot (`palantir/policy-bot`) | 1,100 | Approval rules in a file. |
| Pullboard (`pullboard-dev/pullboard`) | 857 | A second agent verifies the exact commit before the merge. |
| claude-code-merge-queue (`funador/claude-code-merge-queue`) | 132 | A merge queue in arrival order. |
| Claude Ship | closed source | Code Review, PR Steward, and Claude Approvals with the file `.claude/approvals.yml`. |

One secondary source says that Steve Yegge left Gas Town in August 2026 (a guess).

## Platforms with the name "software factory" `factory.prior_art.platforms`

Factory.ai, Augment, Warp, 8090, the Mastra Factory template, and OpenAI Symphony use the name.

A session read the Factory.ai post "software factory" (verified). The post names the stages, but it names no gate.

The list `varun1505/awesome-software-factories` has about 300 entries.

## Numbers from companies `factory.prior_art.companies`

These numbers come from search summaries. Nobody verified them.

| Company | Number |
|---|---|
| Spotify | An LLM judge stops about 25% of agent sessions. |
| Stripe | More than 1,300 agent PRs in one week. Engineers review each one. |
| Augment | The revert rate in 14 days went down by 79%. |
| Shopify | One of each eight merged PRs comes from an agent. |
| OpenAI Codex team | 3.5 merged PRs for each engineer in one day. |

## Sources `factory.prior_art.sources`

- https://simonwillison.net/2026/Feb/7/software-factory/

- https://openai.com/index/harness-engineering/

- https://martinfowler.com/articles/harness-engineering.html

- https://www.thoughtworks.com/insights/blog/architecture/engineering-the-harness-a-practical-pattern-for-reliable-coding-agents

- https://github.com/varun1505/awesome-software-factories

- https://github.com/scanaislop/aislop

- https://docs.sonarsource.com/sonarqube-cloud/standards/ai-code-assurance/quality-gate-for-agentic-ai

- https://code.claude.com/docs/en/approvals-policy

- https://www.8090.ai/software-factory

- https://factory.ai/news/software-factory

- https://greptile.com/benchmarks

- https://aimultiple.com/ai-code-review-tools

- https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html

- https://addyosmani.com/blog/software-factories/
